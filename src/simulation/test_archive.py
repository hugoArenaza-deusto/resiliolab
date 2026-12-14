"""Integration checks using a disposable account in the Compose acceptance project."""

import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import text

import archive
from database import database
from experiments import compare, replay


@unittest.skipUnless(os.environ.get("RESILIOLAB_TEST_DATABASE") == "1", "requiere la BD de aceptación")
class ArchiveTest(unittest.TestCase):
    def setUp(self):
        self.owner = str(uuid4())
        with database().begin() as db:
            db.execute(
                text("INSERT INTO lab.account(id,email,password_hash) VALUES(:id,:email,'disabled')"),
                {"id": self.owner, "email": self.owner + "@example.test"},
            )
        self.addCleanup(self.remove_account)

    def remove_account(self):
        with database().begin() as db:
            db.execute(text("DELETE FROM lab.account WHERE id=:id"), {"id": self.owner})

    def reserve(self, runtime):
        return archive.reserve(self.owner, runtime, None, {}, 42, 1, [])

    def test_parallel_quota_and_duplicate(self):
        repeated = str(uuid4())
        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(len(set(pool.map(self.reserve, [repeated] * 4))), 1)

            def attempt(_):
                try:
                    return self.reserve(str(uuid4()))
                except HTTPException as exc:
                    self.assertEqual(exc.status_code, 409)
                    return None

            self.assertEqual(sum(bool(eid) for eid in pool.map(attempt, range(13))), 9)

    def test_fair_comparison_and_observation_roundtrip(self):
        from des import Model
        from fixture import weather_example

        observed = {
            "provider": "open-meteo",
            "observedAt": "2026-01-01T00:00:00Z",
            "httpStatus": 200,
            "responseTimeMs": 44,
            "source": "OBSERVED",
            "location": {"lat": 43.26, "lon": -2.93},
            "cached": False,
            "stale": False,
            "weatherData": {"temperatureC": 12, "relativeHumidityPercent": 65, "precipitationMm": 0},
        }
        ids = []
        for policy in ("LRU", "FIFO"):
            topology = weather_example().topology.model_dump()
            topology["nodes"][0].update(requestKeys=["A", "B", "A", "C", "A"])
            topology["nodes"].append(
                dict(
                    topology["nodes"][2],
                    id="cache",
                    kind="cache",
                    cachePolicy=policy,
                    cacheCapacity=2,
                    serviceMs=1,
                )
            )
            topology["edges"][-1].update(target="cache", kind="lookup")
            topology["edges"].append(
                {"source": "cache", "target": "database", "kind": "dependency", "id": "db"}
            )
            model = Model(topology, 42)
            eid = archive.reserve(self.owner, str(uuid4()), None, {"topology": topology}, 42, 2, [observed])
            frames = []
            for sec in range(1, 11):
                model.env.run(until=sec)
                if sec in (2, 5):
                    model.intervene({"crisis": "TRAFFIC_SPIKE", "enabled": sec == 2})
                frames.append(
                    {
                        "type": "metric_update",
                        "sequence": sec,
                        "simulationTime": sec,
                        "payload": {"metrics": model.metrics()},
                    }
                )
            archive.flush(eid, frames[:2])
            archive.flush(eid, frames, {"status": "COMPLETED", "metrics": model.metrics()})
            ids.append(eid)
        user = {"id": self.owner}
        a, b = compare(*ids, user)
        self.assertEqual(
            [s["metrics"]["generated"] for s in a["metrics"]],
            [s["metrics"]["generated"] for s in b["metrics"]],
        )
        self.assertGreater(a["summary"]["nodes"]["cache"]["hits"], b["summary"]["nodes"]["cache"]["hits"])
        self.assertEqual(replay(ids[0], user)["observations"], [observed])
