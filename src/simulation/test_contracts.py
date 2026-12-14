import unittest
from uuid import uuid4

from pydantic import ValidationError

from contracts import Command, Scenario


def example():
    kinds = ["generator", "gateway", "service", "database"]
    nodes = [
        {"id": k, "kind": k, "label": k.title(), "position": {"x": i * 200, "y": 60}}
        for i, k in enumerate(kinds)
    ]
    edges = [
        {"id": str(i), "source": a, "target": b, "kind": "dependency" if b == "database" else "route"}
        for i, (a, b) in enumerate(zip(kinds, kinds[1:], strict=False))
    ]
    return {"name": "Weather under stress", "topology": {"nodes": nodes, "edges": edges}}


class ContractsTest(unittest.TestCase):
    def test_scenario_roundtrip(self):
        graph = Scenario.model_validate(example())
        self.assertEqual(Scenario.model_validate_json(graph.model_dump_json()), graph)

    def test_invalid_speed(self):
        with self.assertRaises(ValidationError):
            Command(commandId=uuid4(), type="SPEED", payload={"speed": True})

    def test_slow_speeds(self):
        for speed in (0.01, 0.1, 0.5):
            cmd = Command(commandId=uuid4(), type="SPEED", payload={"speed": speed})
            self.assertEqual(cmd.payload["speed"], speed)
        for speed in (False, 0, -0.1, "0.01", 0.03):
            with self.assertRaises(ValidationError):
                Command(commandId=uuid4(), type="SPEED", payload={"speed": speed})

    def test_invalid_edges(self):
        for source, target in [("service", "service"), ("gateway", "database"), ("absent", "service")]:
            scenario = example()
            scenario["topology"]["edges"].append(
                {"id": "extra", "source": source, "target": target, "kind": "dependency"}
            )
            with self.assertRaises(ValidationError):
                Scenario.model_validate(scenario)

    def test_size_limit(self):
        scenario = example()
        scenario["topology"]["nodes"] *= 6
        with self.assertRaises(ValidationError):
            Scenario.model_validate(scenario)
