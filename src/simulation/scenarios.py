import json
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import text

from accounts import current_user
from contracts import Configuration, Contract, Name, Scenario, Topology
from database import database
from fixture import weather_example
from responses import ScenarioRecord

router = APIRouter(prefix="/api/scenarios")
COLUMNS = 'id, name, topology, config, source_scenario_id AS "sourceScenarioId", updated_at AS "updatedAt"'


class Patch(Contract):
    name: Name | None = None
    topology: Topology | None = None
    config: Configuration | None = None


def lookup(db, owner, scenario_id, lock=False):
    row = (
        db.execute(
            text(
                f"SELECT {COLUMNS} FROM lab.scenario WHERE owner_id=:owner AND id=:id"
                + (" FOR UPDATE" if lock else "")
            ),
            {"owner": owner, "id": scenario_id},
        )
        .mappings()
        .first()
    )
    if not row:
        raise HTTPException(404, "Escenario desconocido")
    return dict(row)


def owned_scenario(owner, scenario_id):
    with database().connect() as db:
        return lookup(db, owner, scenario_id)


def insert(db, owner, scenario, source=None):
    sid = str(uuid4())
    db.execute(
        text("""
        INSERT INTO lab.scenario (id,owner_id,source_scenario_id,name,topology,config)
        VALUES (:id,:owner,:source,:name,CAST(:topology AS jsonb),CAST(:config AS jsonb))
    """),
        {
            "id": sid,
            "owner": owner,
            "source": source,
            "name": scenario.name,
            "topology": scenario.topology.model_dump_json(),
            "config": scenario.config.model_dump_json(),
        },
    )
    return lookup(db, owner, sid)


@router.get("", response_model=list[ScenarioRecord])
def list_scenarios(user=Depends(current_user)):
    with database().connect() as db:
        return list(
            db.execute(
                text(
                    f"SELECT {COLUMNS} FROM lab.scenario WHERE owner_id=:owner ORDER BY updated_at DESC, id"
                ),
                {"owner": user["id"]},
            ).mappings()
        )


@router.get("/template", response_model=Scenario)
def template(_user=Depends(current_user)):
    return weather_example()


@router.post("", status_code=201, response_model=ScenarioRecord)
def create(data: Scenario, user=Depends(current_user)):
    with database().begin() as db:
        return insert(db, user["id"], data)


@router.get("/{scenario_id}", response_model=ScenarioRecord)
def get(scenario_id: UUID, user=Depends(current_user)):
    return owned_scenario(user["id"], scenario_id)


@router.patch("/{scenario_id}", response_model=ScenarioRecord)
def patch(scenario_id: UUID, update: Patch, user=Depends(current_user)):
    changes = update.model_dump(exclude_unset=True)
    if not changes or any(v is None for v in changes.values()):
        raise HTTPException(422, "Se requieren campos válidos")
    with database().begin() as db:
        row = lookup(db, user["id"], scenario_id, lock=True)
        row.update(changes)
        db.execute(
            text("""
            UPDATE lab.scenario SET name=:name, topology=CAST(:topology AS jsonb),
            config=CAST(:config AS jsonb), updated_at=now() WHERE id=:id AND owner_id=:owner
        """),
            {
                "id": scenario_id,
                "owner": user["id"],
                "name": row["name"],
                "topology": json.dumps(row["topology"]),
                "config": json.dumps(row["config"]),
            },
        )
        return lookup(db, user["id"], scenario_id)


@router.post("/{scenario_id}/duplicate", status_code=201, response_model=ScenarioRecord)
def duplicate(scenario_id: UUID, user=Depends(current_user)):
    with database().begin() as db:
        row = lookup(db, user["id"], scenario_id, lock=True)
        return insert(
            db,
            user["id"],
            Scenario(name=row["name"][:92] + " (copia)", topology=row["topology"], config=row["config"]),
            source=scenario_id,
        )


@router.delete("/{scenario_id}", status_code=204)
def remove(scenario_id: UUID, user=Depends(current_user)):
    with database().begin() as db:
        result = db.execute(
            text("DELETE FROM lab.scenario WHERE id=:id AND owner_id=:owner"),
            {"id": scenario_id, "owner": user["id"]},
        )
        if not result.rowcount:
            raise HTTPException(404, "Escenario desconocido")
    return Response(status_code=204)
