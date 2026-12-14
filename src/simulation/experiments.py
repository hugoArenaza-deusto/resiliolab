"""Private library and read-only projections of persisted history."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import text
from accounts import current_user
from analysis import Answer, Ask, explain
from database import database
from responses import ComparisonItem, Experiment, ExperimentDetail, RecordedEvent, RecordedMetric, Replay

router = APIRouter(prefix="/api/experiments")
COLUMNS = """id, scenario_id AS "scenarioId", runtime_simulation_id AS "simulationId",
             initial_snapshot->>'name' AS name, random_seed AS seed, recording_status AS status,
             cut_sequence AS "cutSequence", finish_reason AS "finishReason", saved_at AS "savedAt" """


def detail(db, owner, eid, finalized=False):
    row = db.execute(text(f"""SELECT {COLUMNS}, initial_snapshot AS "initialSnapshot",
        (SELECT summary FROM lab.experiment_result WHERE experiment_id=e.id) AS summary
        FROM lab.experiment e WHERE owner_id=:owner AND id=:id"""),
        dict(owner=owner, id=eid)).mappings().first()
    if row is None:
        raise HTTPException(404, "Experimento desconocido")
    if finalized and row["status"] != "FINALIZED":
        raise HTTPException(409, "El experimento debe estar finalizado")
    return dict(row)


def history(db, eid, kind):
    query = {
        "events": 'SELECT sequence, sim_time AS "simulationTime", event_type AS type, payload FROM lab.experiment_event',
        "metrics": 'SELECT sequence, sim_time AS "simulationTime", metrics FROM lab.metric_snapshot',
        "observations": 'SELECT data FROM lab.external_observation'
    }[kind]
    order = "observed_at, id" if kind == "observations" else "sequence"
    rows = db.execute(text(f"{query} WHERE experiment_id=:id ORDER BY {order}"), dict(id=eid)).mappings()
    return [row["data"] if kind == "observations" else dict(row) for row in rows]


@router.get("", response_model=list[Experiment])
def library(user=Depends(current_user)):
    with database().connect() as db:
        return list(db.execute(text(f"SELECT {COLUMNS} FROM lab.experiment WHERE owner_id=:owner "
                                    "ORDER BY saved_at DESC"), dict(owner=user["id"])).mappings())


@router.get("/compare", response_model=list[ComparisonItem])
def compare(a: UUID, b: UUID, user=Depends(current_user)):
    if a == b:
        raise HTTPException(422, "Selecciona dos experimentos distintos")
    with database().connect() as db:
        return [dict(detail(db, user["id"], eid, finalized=True),
                     metrics=history(db, eid, "metrics"), events=history(db, eid, "events")) for eid in (a, b)]


@router.post("/explain", response_model=Answer)
def explain_comparison(body: Ask, user=Depends(current_user)):
    with database().connect() as db:
        rows = [detail(db, user["id"], eid, finalized=True) for eid in body.experimentIds]
        runs = [dict(row, metrics=history(db, row["id"], "metrics"), events=history(db, row["id"], "events"))
                for row in rows]
    return explain(runs, body)


@router.get("/{eid}", response_model=ExperimentDetail)
def read(eid: UUID, user=Depends(current_user)):
    with database().connect() as db:
        return detail(db, user["id"], eid)


@router.get("/{eid}/metrics", response_model=list[RecordedMetric])
def metrics(eid: UUID, user=Depends(current_user)):
    with database().connect() as db:
        detail(db, user["id"], eid)
        return history(db, eid, "metrics")


@router.get("/{eid}/events", response_model=list[RecordedEvent])
def events(eid: UUID, user=Depends(current_user)):
    with database().connect() as db:
        detail(db, user["id"], eid)
        return history(db, eid, "events")


@router.get("/{eid}/replay", response_model=Replay)
def replay(eid: UUID, user=Depends(current_user)):
    with database().connect() as db:
        row = detail(db, user["id"], eid, finalized=True)
        return dict(row, metrics=history(db, eid, "metrics"), events=history(db, eid, "events"),
                    observations=history(db, eid, "observations"))


@router.delete("/{eid}", status_code=204)
def delete(eid: UUID, user=Depends(current_user)):
    with database().begin() as db:
        row = detail(db, user["id"], eid)
        if row["status"] in ("ARCHIVING", "RECORDING", "SAVE_FAILED"):
            raise HTTPException(409, "Espera al cierre de la grabación")
        db.execute(text("DELETE FROM lab.experiment WHERE owner_id=:owner AND id=:id"), dict(owner=user["id"], id=eid))
    return Response(status_code=204)
