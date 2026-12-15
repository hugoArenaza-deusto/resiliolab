import tempfile
import unittest
from pathlib import Path

from pydantic import ValidationError

from contracts import Topology
from des import Model
from packets import PacketWriter, read_packet


def graph(policy="ROUND_ROBIN"):
    nodes = [
        {"id": name, "label": name, "position": {"x": i, "y": 0}, "kind": kind, "serviceMs": 1}
        for i, (name, kind) in enumerate(
            [("g", "generator"), ("gw", "gateway"), ("a", "service"), ("b", "service")]
        )
    ]
    nodes[0].update(pattern="PERIODIC", intervalSeconds=1, requestKeys=["cart", "other"])
    nodes[1].update(balancePolicy=policy)
    edges = [
        {"id": t, "source": s, "target": t, "kind": "route"}
        for s, t in [("g", "gw"), ("gw", "a"), ("gw", "b")]
    ]
    return {"nodes": nodes, "edges": edges}


class LinkTests(unittest.TestCase):
    def run_graph(self, data, until=10):
        model = Model(Topology.model_validate(data).model_dump(), 42)
        model.env.run(until=until)
        return model.metrics()

    def test_key_and_fallback(self):
        data = graph("BY_KEY")
        data["edges"][1]["routeKey"] = "cart"
        m = self.run_graph(data, 5)
        self.assertEqual([m["links"][t]["attempts"] for t in ("a", "b")], [3, 2])
        for key in ["cart", "other"]:
            data["edges"][2]["routeKey"] = key
            with self.assertRaises(ValidationError):
                Topology.model_validate(data)
        data["edges"][1]["routeKey"] = data["edges"][2]["routeKey"] = None
        with self.assertRaises(ValidationError):
            Topology.model_validate(data)

    def test_weighted_seed_and_limits(self):
        data = graph("WEIGHTED")
        data["edges"][1]["weight"] = 3
        m = self.run_graph(data, 1000)
        self.assertEqual(m["links"], self.run_graph(data, 1000)["links"])
        self.assertTrue(700 < m["links"]["a"]["attempts"] < 800)
        for option in [{"weight": 0}, {"failurePct": 101}, {"latencyMs": -1}]:
            data = graph()
            data["edges"][1].update(option)
            with self.assertRaises(ValidationError):
                Topology.model_validate(data)

    def test_delay_deadline_and_failure(self):
        data = graph()
        data["edges"][0]["latencyMs"] = 100
        self.assertAlmostEqual(self.run_graph(data, 0.9)["avgMs"], 102)
        data["edges"][0]["latencyMs"] = 3000
        m = self.run_graph(data, 3.2)
        self.assertEqual(m["timedOut"], 1)
        self.assertEqual(m["links"]["gw"]["timeouts"], 1)
        self.assertEqual(m["nodes"]["gw"]["visits"], 0)
        data["edges"][0].update(latencyMs=2, failurePct=100)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "packets"
            writer = PacketWriter(path)
            model = Model(Topology.model_validate(data).model_dump(), 42, writer)
            model.env.run(until=1)
            writer.flush()
            writer.close()
            packet = read_packet(path, 1)
            self.assertEqual(packet["hops"], ["g"])
            self.assertEqual(packet["transfers"], [{"source": "g", "target": "gw", "result": "linkFailed"}])
            self.assertEqual(model.metrics()["links"]["gw"]["failed"], 1)
            self.assertEqual(model.metrics()["linkFailed"], 1)

    def test_mixed_routes_and_cycle(self):
        data = graph()
        for kind in ("gateway", "external", "cache"):
            data["nodes"].append({"id": kind, "kind": kind, "label": kind, "position": {"x": 1, "y": 1}})
        for s, t in [
            ("g", "external"),
            ("gw", "gateway"),
            ("gateway", "cache"),
            ("gateway", "external"),
            ("cache", "a"),
        ]:
            data["edges"].append(
                {"id": s + t, "source": s, "target": t, "kind": "dependency" if s == "cache" else "route"}
            )
        m = self.run_graph(data, 30)
        self.assertGreater(m["links"]["cachea"]["attempts"], 0)
        self.assertEqual(m["completed"], 30)
        data["edges"].append({"id": "loop", "source": "gateway", "target": "gw", "kind": "route"})
        with self.assertRaises(ValidationError):
            Topology.model_validate(data)
