import os

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import text

from accounts import current_user, session_info
from accounts import router as auth
from database import database
from experiments import router as experiments
from live import lifespan, live_router
from responses import Health, Observation
from scenarios import owned_scenario
from scenarios import router as scenarios
from weather import observe_weather

app = FastAPI(
    title="ResilioLab",
    version="0.4.0",
    openapi_url="/api/openapi.json",
    docs_url=None,
    redoc_url=None,
    lifespan=lifespan,
)
origin = os.environ.get("PUBLIC_ORIGIN", "http://localhost:8080")


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, exc: RequestValidationError):
    errors = [{"loc": e["loc"], "msg": e["msg"]} for e in exc.errors()]
    return JSONResponse({"detail": errors}, status_code=422)


@app.middleware("http")
async def protect_writes(request: Request, call_next):
    if request.method not in ("GET", "HEAD", "OPTIONS") and (
        request.headers.get("origin") != origin or request.headers.get("x-resiliolab") != "spa"
    ):
        return JSONResponse({"detail": "Origen o cabecera CSRF incorrectos"}, status_code=403)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/health", response_model=Health)
def health():
    with database().connect() as db:
        db.execute(text("SELECT 1"))
    return {"status": "ok", "database": "ok"}


@app.get("/internal/session", include_in_schema=False)
def validate_session(request: Request):
    return session_info(request, touch=False)


@app.post("/api/integrations/weather/observe", response_model=Observation)
async def observe(_user=Depends(current_user)):
    return await observe_weather()


app.include_router(experiments)
app.include_router(auth)
app.include_router(scenarios)
app.include_router(live_router(current_user, owned_scenario))
