import tempfile
import unittest
from concurrent.futures import Future
from pathlib import Path
from unittest.mock import Mock

from des import Model
from packets import PacketWriter, read_packet


class PacketInspectionTest(unittest.TestCase):
    def test_payload_hops_rejections_and_older_ids(self):
        nodes = [
            {
                "id": "g",
                "kind": "generator",
                "requestKeys": ["bilbao", "vitoria"],
                "requestPriority": 3,
                "requestsPerSecond": 100,
            },
            {"id": "service", "kind": "service", "capacity": 1, "queueLimit": 2, "serviceMs": 100},
        ]
        graph = {"nodes": nodes, "edges": [{"source": "g", "target": "service"}]}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "run"
            writer = PacketWriter(path)
            self.addCleanup(writer.close)
            model = Model(graph, 42, writer)
            model.intervene({"defense": "RATE_LIMIT", "enabled": True})
            model.env.run(until=0.02)
            writer.flush()
            first = read_packet(path, 1)
            self.assertEqual((first["node"], first["state"]), ("service", "inFlight"))
            model.env.run(until=3)
            writer.flush()
            count = model.metrics()["packetCount"]
            self.assertGreater(count, 200)
            rows = [read_packet(path, i) for i in range(1, count + 1)]
            self.assertEqual(rows[0]["state"], "completed")
            for p in rows:
                self.assertEqual(
                    p["payload"], {"key": ["bilbao", "vitoria"][(p["id"] - 1) % 2], "priority": 3}
                )
                self.assertEqual(p["source"], "g")
                self.assertLessEqual(p["started"], p["updated"])
            self.assertTrue(any(p["node"] == "g" and p["state"] == "rateLimited" for p in rows))

    def test_periodic_real_node_only_fetches_on_miss(self):
        from fixture import weather_example

        graph = weather_example().topology.model_dump()
        graph["nodes"][0].update(pattern="PERIODIC", intervalSeconds=2)
        graph["nodes"][-1].update(kind="cache")
        graph["nodes"].append(
            {
                "id": "provider",
                "kind": "external",
                "city": "bilbao",
                "apiMode": "OPEN_METEO",
                "capacity": 1,
                "queueLimit": 5,
                "serviceMs": 5000,
            }
        )
        graph["edges"].append({"source": "database", "target": "provider"})
        pending = Future()
        fetch = Mock(return_value=pending)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "run"
            writer = PacketWriter(path)
            self.addCleanup(writer.close)
            model = Model(graph, 42, writer, fetch)
            model.env.run(until=0.05)
            fetch.assert_not_called()
            model.env.run(until=0.2)
            fetch.assert_called_once_with("bilbao")
            self.assertEqual(model.metrics()["completed"], 0)
            pending.set_result({"exchange": {"response": {"current": {"temperature_2m": 18}}}})
            model.env.run(until=3)
            writer.flush()
            first, second = [read_packet(path, i) for i in (1, 2)]
            self.assertEqual([first["started"], second["started"]], [0, 2])
            self.assertEqual(first["node"], "provider")
            self.assertEqual(second["node"], "database")
            self.assertTrue(second["payload"]["weather"][0]["cached"])
            self.assertEqual(model.metrics()["completed"], 2)
            self.assertEqual(fetch.call_count, 1)
            model.intervene({"defense": "CACHING", "enabled": False, "nodeId": "database"})
            model.env.run(until=5)
            self.assertEqual(fetch.call_count, 2)

    def test_failure_does_not_visit_next_dependency(self):
        from fixture import weather_example

        graph = weather_example().topology.model_dump()
        graph["nodes"][0].update(pattern="PERIODIC", intervalSeconds=10)
        graph["nodes"].append(
            {
                "id": "api",
                "kind": "external",
                "city": "madrid",
                "apiMode": "OPEN_METEO",
                "capacity": 1,
                "queueLimit": 5,
            }
        )
        graph["edges"].insert(0, {"source": "service", "target": "api"})
        failed = Future()
        failed.set_result({"error": "provider", "httpStatus": 503})
        model = Model(graph, 1, fetch_weather=Mock(return_value=failed))
        model.env.run(until=1)
        self.assertEqual(model.metrics()["componentFailed"], 1)
        self.assertEqual(model.metrics()["nodes"]["database"]["visits"], 0)
