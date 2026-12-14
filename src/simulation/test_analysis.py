import json
import unittest
from unittest.mock import patch
from uuid import uuid4

import httpx
from fastapi import HTTPException
from pydantic import ValidationError

from analysis import Ask, context, explain


def run(completed, end):
    def metrics(done):
        return dict(generated=100, completed=done, componentFailed=100-done, queueLength=2,
                    nodes={"private-id": {"queued": 2}}, p95Ms=80)
    return dict(seed=42, initialSnapshot={"topology": {"nodes": [
        dict(id="private-id", label="private-label", kind="service", requestKeys=["secret-key"])]}},
        metrics=[dict(simulationTime=1, metrics=metrics(completed))],
        events=[dict(type="state", simulationTime=end, payload={})],
        summary=metrics(90))


class AnalysisTest(unittest.TestCase):
    def setUp(self):
        self.ids = [uuid4(), uuid4()]
        self.ask = Ask(experimentIds=self.ids, referenceId=self.ids[0], period="common", question="¿Qué cambió?")
        self.runs = [run(80, 1.5), run(85, 2)]

    def test_cutoff_and_privacy(self):
        facts, data = context(self.runs, self.ask)
        self.assertIn("80 de 100", facts[0])
        self.assertEqual(data["runs"]["E2"]["deltaPoints"], 5)
        self.assertNotRegex(json.dumps(data), "secret-key|private-id|private-label")
        self.ask.referenceId = self.ids[1]
        self.assertEqual(context(self.runs, self.ask)[1]["runs"]["E1"]["deltaPoints"], -5)
        self.ask.period = "full"
        self.assertIn("90 de 100", context(self.runs, self.ask)[0][0])

    def test_missing_common_sample_and_zero(self):
        self.runs[1]["metrics"] = []
        with self.assertRaises(HTTPException):
            context(self.runs, self.ask)
        self.ask.period = "full"
        self.runs[1]["summary"] = {"generated": 0, "completed": 0}
        facts, data = context(self.runs, self.ask)
        self.assertIn("sin tráfico", facts[1])
        self.assertNotIn("deltaPoints", data["runs"]["E2"])

    def test_invalid_selection(self):
        for change in (dict(experimentIds=self.ids[:1]), dict(experimentIds=self.ids*2),
                       dict(referenceId=uuid4()), dict(question="  "), dict(previous=["a"]*3)):
            with self.assertRaises(ValidationError):
                Ask.model_validate(self.ask.model_dump() | change)

    def test_provider(self):
        with patch("analysis.httpx.Client.post", side_effect=httpx.ReadTimeout("timeout")):
            self.assertEqual(explain(self.runs, self.ask).mode, "local")
        for payload, mode in [({}, "local"), (dict(explanation="Ejemplo", sources=[dict(title="Cola", text="a")]), "rag")]:
            with patch("analysis.httpx.Client.post", return_value=httpx.Response(
                    200, json=payload, request=httpx.Request("POST", "http://assistant/explain"))):
                self.assertEqual(explain(self.runs, self.ask).mode, mode)


class DirectionTest(unittest.TestCase):
    """The backend, not the model, decides whether a difference is better or worse."""

    def runs(self):
        def make(completed, failed, queue, p95):
            counts = dict(generated=100, completed=completed, componentFailed=failed, queueLength=queue,
                          nodes={}, p95Ms=p95)
            return dict(seed=42, initialSnapshot={"topology": {"nodes": [dict(id="s", kind="service")]}},
                        metrics=[dict(simulationTime=1, metrics=counts)], events=[], summary=counts)
        # E2 completes fewer requests and fails more, but its last-second p95 is lower.
        return [make(90, 10, 2, 200), make(67, 33, 9, 120)]

    def ask(self, reference):
        ids = [uuid4(), uuid4()]
        return Ask(experimentIds=ids, referenceId=ids[reference], period="full", question="¿Qué cambió?")

    def test_worse_run_is_labelled_worse(self):
        facts, data = context(self.runs(), self.ask(0))
        verdicts = data["runs"]["E2"]["verdicts"]
        self.assertIn("E2 tiene 23 puntos porcentuales menos que E1 en el porcentaje de solicitudes "
                      "completadas: empeora.", verdicts)
        self.assertIn("E2 tiene 23 puntos porcentuales más que E1 en el porcentaje de fallos y rechazos: "
                      "empeora.", verdicts)
        self.assertIn("E2 tiene 7 solicitudes más que E1 en la cola máxima observada: empeora.", verdicts)
        self.assertIn("E2 tiene 80 ms menos que E1 en el p95 del último segundo: mejora.", verdicts)
        self.assertIn("(empeora)", facts[1])
        self.assertEqual(data["runs"]["E1"]["verdicts"], [])

    def test_swapping_the_reference_flips_the_verdicts(self):
        facts, data = context(self.runs(), self.ask(1))
        verdicts = data["runs"]["E1"]["verdicts"]
        self.assertTrue(verdicts[0].endswith("completadas: mejora."))
        self.assertTrue(verdicts[1].endswith("rechazos: mejora."))
        self.assertTrue(verdicts[3].endswith("último segundo: empeora."))
        self.assertIn("(mejora)", facts[0])
