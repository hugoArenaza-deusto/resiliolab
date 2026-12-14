import hashlib
import os
import secrets
from functools import lru_cache
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.security import APIKeyCookie
from pydantic import Field, SecretStr, field_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from contracts import Contract
from database import database
from responses import Account, Session

router = APIRouter(prefix="/api/auth")
SECURE = os.environ.get("COOKIE_SECURE", "false").lower() == "true"
COOKIE = "__Host-resiliolab_session" if SECURE else "resiliolab_session"


session_cookie = APIKeyCookie(name=COOKIE, auto_error=False)


class Credentials(Contract):
    email: str = Field(min_length=3, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    password: SecretStr

    @field_validator("password")
    @classmethod
    def length(cls, value):
        if not 8 <= len(value.get_secret_value()) <= 128:
            raise ValueError("La contraseña debe tener entre 8 y 128 caracteres")
        return value


@lru_cache
def hasher():
    from argon2 import PasswordHasher, Type

    return PasswordHasher(type=Type.ID)


@lru_cache
def dummy_hash():
    return hasher().hash(secrets.token_hex(32))


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def session_info(request: Request, touch=True):
    token = request.cookies.get(COOKIE)
    if not token or len(token) > 128:
        raise HTTPException(401, "Sesión requerida")
    key = {"token": digest(token)}
    with database().begin() as db:
        row = (
            db.execute(
                text("""
            SELECT a.id, a.email, s.expires_at,
                   LEAST(s.expires_at, s.last_seen_at + interval '30 minutes') AS idle_until
            FROM lab.user_session s JOIN lab.account a ON a.id = s.user_id
            WHERE s.token_hash=:token AND s.revoked_at IS NULL AND s.expires_at>now()
              AND s.last_seen_at > now() - interval '30 minutes'
            FOR UPDATE OF s
        """),
                key,
            )
            .mappings()
            .first()
        )
        if not row:
            raise HTTPException(401, "Sesión caducada o revocada")
        expires = row["idle_until"]
        if touch:
            expires = db.execute(
                text("""
                UPDATE lab.user_session SET last_seen_at=now() WHERE token_hash=:token
                RETURNING LEAST(expires_at, now()+interval '30 minutes')
            """),
                key,
            ).scalar_one()
        return {"id": str(row["id"]), "email": row["email"], "expiresAt": expires.isoformat()}


def current_user(request: Request, _token=Depends(session_cookie)):
    return session_info(request)


def begin_session(db, response, user_id, email):
    token = secrets.token_urlsafe(32)
    db.execute(
        text("""
        INSERT INTO lab.user_session(token_hash,user_id,expires_at)
        VALUES (:token,:user,now()+interval '8 hours')
    """),
        {"token": digest(token), "user": user_id},
    )
    response.set_cookie(
        COOKIE, token, max_age=8 * 3600, path="/", httponly=True, secure=SECURE, samesite="strict"
    )
    return {"id": str(user_id), "email": email}


@router.post("/register", status_code=201, response_model=Account)
def register(data: Credentials, response: Response):
    uid, email = str(uuid4()), data.email.casefold()
    encoded = hasher().hash(data.password.get_secret_value())
    try:
        with database().begin() as db:
            db.execute(
                text("INSERT INTO lab.account(id,email,password_hash) VALUES(:id,:email,:hash)"),
                {"id": uid, "email": email, "hash": encoded},
            )
            return begin_session(db, response, uid, email)
    except IntegrityError as exc:
        raise HTTPException(409, "Correo ya registrado") from exc


@router.post("/login", response_model=Account)
def login(data: Credentials, response: Response):
    from argon2.exceptions import VerifyMismatchError

    with database().begin() as db:
        row = (
            db.execute(text("SELECT * FROM lab.account WHERE email=:email"), {"email": data.email.casefold()})
            .mappings()
            .first()
        )
        try:
            hasher().verify(row["password_hash"] if row else dummy_hash(), data.password.get_secret_value())
        except VerifyMismatchError:
            raise HTTPException(401, "Credenciales incorrectas") from None
        if not row:
            raise HTTPException(401, "Credenciales incorrectas")
        return begin_session(db, response, row["id"], row["email"])


@router.get("/me", response_model=Session)
def me(user=Depends(current_user)):
    return user


@router.post("/logout", status_code=204)
def logout(request: Request):
    token = request.cookies.get(COOKIE, "")
    with database().begin() as db:
        db.execute(
            text("UPDATE lab.user_session SET revoked_at=now() WHERE token_hash=:token"),
            {"token": digest(token)},
        )
    response = Response(status_code=204)
    response.delete_cookie(COOKIE, path="/", httponly=True, secure=SECURE, samesite="strict")
    return response
