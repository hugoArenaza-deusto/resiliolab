from queue import Empty, Queue
from unittest.mock import Mock, patch
import tempfile
import unittest
from pathlib import Path

from des import Model
from packets import PacketWriter, read_packet


class PacketInspectionTest(unittest.TestCase):
    def test_payload_hops_rejections_and_older_ids(self):
        nodes = [{"id": "g", "kind": "generator", "requestKeys": ["bilbao", "vitoria"],
                  "requestPriority": 3, "requestsPerSecond": 100},
                 {"id": "service", "kind": "service", "capacity": 1, "queueLimit": 2, "serviceMs": 100}]
        graph = {"nodes": nodes, "edges": [{"source": "g", "target": "service"}]}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "run"
            writer = PacketWriter(path)
            self.addCleanup(writer.close)
            model = Model(graph, 42, writer)
            model.intervene({"defense": "RATE_LIMIT", "enabled": True})
            model.env.run(until=.02)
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
                self.assertEqual(p["payload"], {"key": ["bilbao", "vitoria"][(p["id"]-1) % 2], "priority": 3})
                self.assertEqual(p["source"], "g")
                self.assertLessEqual(p["started"], p["updated"])
            self.assertTrue(any(p["node"] == "g" and p["state"] == "rateLimited" for p in rows))

    def test_observed_exchange_is_first_packet_and_uses_graph(self):
        from worker import run_worker
        from fixture import weather_example
        graph = weather_example().topology.model_dump()
        graph["nodes"][-1]["kind"] = "external"
        observation = {"cached": True, "exchange": {"method": "GET", "url": "https://api.open-meteo.com/v1/forecast",
                                                     "body": None, "response": {"current": {"temperature_2m": 18}}}}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "run"
            frames = Queue()
            with patch("worker.time.monotonic", side_effect=[0, 1, 1, 101]):
                run_worker(graph, 42, 1, Mock(get=Mock(side_effect=Empty)), frames,
                           packet_path=path, observation=observation)
            history = list(frames.queue)
            self.assertTrue(any(t == .01 and p["speed"] == .01 for _, t, p in history))
            packet = read_packet(path, 1)
            self.assertEqual(packet["payload"]["observation"], observation)
            self.assertEqual(packet["hops"], [node["id"] for node in graph["nodes"]])
            self.assertEqual(packet["state"], "completed")
            self.assertNotIn("observation", read_packet(path, 2)["payload"])
