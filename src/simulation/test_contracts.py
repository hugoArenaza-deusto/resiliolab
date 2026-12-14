import unittest
from uuid import uuid4

from pydantic import ValidationError
from contracts import Command, Scenario


def example():
    kinds = ["generator", "gateway", "service", "database"]
    nodes = [dict(id=k, kind=k, label=k.title(), position={"x": i * 200, "y": 60})
             for i, k in enumerate(kinds)]
    edges = [dict(id=str(i), source=a, target=b, kind="dependency" if b == "database" else "route")
             for i, (a, b) in enumerate(zip(kinds, kinds[1:]))]
    return dict(name="Weather under stress", topology=dict(nodes=nodes, edges=edges))


class ContractsTest(unittest.TestCase):
    def test_scenario_roundtrip(self):
        graph = Scenario.model_validate(example())
        self.assertEqual(Scenario.model_validate_json(graph.model_dump_json()), graph)

    def test_invalid_speed(self):
        with self.assertRaises(ValidationError):
            Command(commandId=uuid4(), type="SPEED", payload={"speed": True})

    def test_slow_speeds(self):
        for speed in (.01, .1, .5):
            cmd = Command(commandId=uuid4(), type="SPEED", payload={"speed": speed})
            self.assertEqual(cmd.payload["speed"], speed)
        for speed in (False, 0, -.1, "0.01", .03):
            with self.assertRaises(ValidationError):
                Command(commandId=uuid4(), type="SPEED", payload={"speed": speed})

    def test_invalid_edges(self):
        for source, target in [("service", "service"), ("gateway", "database"), ("absent", "service")]:
            scenario = example()
            scenario["topology"]["edges"].append(dict(id="extra", source=source, target=target, kind="dependency"))
            with self.assertRaises(ValidationError):
                Scenario.model_validate(scenario)

    def test_size_limit(self):
        scenario = example()
        scenario["topology"]["nodes"] *= 6
        with self.assertRaises(ValidationError):
            Scenario.model_validate(scenario)
