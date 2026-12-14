"""Transactional storage for experiment snapshots, observations and replay frames."""

import json
from uuid import UUID, uuid4, uuid5

from fastapi import HTTPException
from sqlalchemy import text

from database import database


def reserve(owner, runtime_id, scenario_id, snapshot, seed, cut, observations):
    params = {
        "id": str(uuid4()),
        "owner": owner,
        "runtime": runtime_id,
        "scenario": scenario_id,
        "snapshot": json.dumps(snapshot),
        "seed": seed,
        "cut": cut,
    }
    with database().begin() as db:
        db.execute(text("SELECT id FROM lab.account WHERE id=:owner FOR UPDATE"), params)
        existing = db.execute(
            text("SELECT id FROM lab.experiment WHERE runtime_simulation_id=:runtime AND owner_id=:owner"),
            params,
        ).scalar()
        if existing:
            return str(existing)
        count = db.execute(
            text("SELECT count(*) FROM lab.experiment WHERE owner_id=:owner"), params
        ).scalar_one()
        if count >= 10:
            raise HTTPException(409, "Cuota de diez experimentos alcanzada")
        db.execute(
            text("""
            INSERT INTO lab.experiment (id, owner_id, runtime_simulation_id, scenario_id,
                initial_snapshot, random_seed, cut_sequence, recording_status)
            VALUES (:id,:owner,:runtime,(SELECT id FROM lab.scenario WHERE id=:scenario AND
                owner_id=:owner FOR KEY SHARE),CAST(:snapshot AS jsonb),:seed,:cut,'ARCHIVING')
        """),
            params,
        )
        for observation in observations:
            db.execute(
                text("""
                INSERT INTO lab.external_observation
                (id,experiment_id,provider,observed_at,http_status,latency_ms,data)
                VALUES (:oid,:id,:provider,:observedAt,:httpStatus,:responseTimeMs,CAST(:data AS jsonb))
            """),
                dict(observation, oid=str(uuid4()), id=params["id"], data=json.dumps(observation)),
            )
    return params["id"]


def flush(experiment, frames, terminal=None):
    with database().begin() as db:
        events, samples = [], []
        for frame in frames:
            params = {"id": experiment, "seq": frame["sequence"], "time": frame["simulationTime"]}
            payload = frame["payload"]
            if frame["type"] == "metric_update":
                samples.append(dict(params, data=json.dumps(payload["metrics"])))
            else:
                if payload.get("command") == "OPEN_METEO" and "observation" in payload:
                    observation = payload["observation"]
                    db.execute(
                        text("""
                        INSERT INTO lab.external_observation
                        (id,experiment_id,provider,observed_at,http_status,latency_ms,data)
                        VALUES (:oid,:id,:provider,:observedAt,:httpStatus,:responseTimeMs,CAST(:data AS jsonb))
                        ON CONFLICT DO NOTHING
                    """),
                        dict(
                            observation,
                            oid=str(uuid5(UUID(str(experiment)), str(frame["sequence"]))),
                            id=experiment,
                            data=json.dumps(observation),
                        ),
                    )
                events.append(dict(params, kind=frame["type"], data=json.dumps(payload)))
        if events:
            db.execute(
                text("""
                INSERT INTO lab.experiment_event(experiment_id, sequence, sim_time, event_type, payload)
                VALUES (:id,:seq,:time,:kind,CAST(:data AS jsonb)) ON CONFLICT DO NOTHING
            """),
                events,
            )
        if samples:
            db.execute(
                text("""
                INSERT INTO lab.metric_snapshot(experiment_id, sequence, sim_time, metrics)
                VALUES (:id,:seq,:time,CAST(:data AS jsonb)) ON CONFLICT DO NOTHING
            """),
                samples,
            )
        status, reason = "RECORDING", None
        if terminal:
            status = "INTERRUPTED" if terminal["status"] == "FAILED" else "FINALIZED"
            reason = terminal.get("reason", terminal["status"])
            if status == "FINALIZED":
                db.execute(
                    text("""
                    INSERT INTO lab.experiment_result(experiment_id,summary)
                    VALUES (:id,CAST(:summary AS jsonb)) ON CONFLICT DO NOTHING
                """),
                    {"id": experiment, "summary": json.dumps(terminal.get("metrics", {}))},
                )
        db.execute(
            text(
                "UPDATE lab.experiment SET recording_status=:status,finish_reason=:reason "
                "WHERE id=:id AND recording_status IN ('ARCHIVING','RECORDING','SAVE_FAILED')"
            ),
            {"status": status, "reason": reason, "id": experiment},
        )


def mark_failed(experiment):
    with database().begin() as db:
        db.execute(
            text(
                "UPDATE lab.experiment SET recording_status='SAVE_FAILED' WHERE id=:id "
                "AND recording_status IN ('ARCHIVING','RECORDING')"
            ),
            {"id": experiment},
        )


def recover():
    with database().begin() as db:
        db.execute(
            text(
                "UPDATE lab.experiment SET recording_status='INTERRUPTED',finish_reason='RESTART' "
                "WHERE recording_status IN ('ARCHIVING','RECORDING','SAVE_FAILED')"
            )
        )
