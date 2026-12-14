import unittest
from unittest.mock import patch

import httpx
from fastapi import HTTPException
from assistant import GUIDE, Query, explain, observations


class TutorTest(unittest.TestCase):
    def test_index_and_follow_up(self):
        calls = []

        def provider(client, path, body):
            calls.append(body)
            if path == "/api/embed":
                vector = [1., 0.]
                return {"embeddings": [vector, vector][:len(body["input"])] +
                        [[0., 1.] for _ in body["input"][2:]]}
            return {"message": {"content": "Repite con la misma carga."}}

        question = Query(question="¿Qué ocurrió?", previous=["¿Cuál es la referencia?"], evidence={"runs": {}})
        with patch("assistant.ollama", provider):
            result = explain(question)
            self.assertEqual(len(result["sources"]), 3)
            self.assertEqual(result["sources"][0]["title"], GUIDE[0]["title"])
            self.assertIn(question.previous[0], calls[1]["messages"][1]["content"])
            explain(question)
            self.assertEqual(len(calls[2]["input"]), 1)

    def test_unavailable(self):
        with patch("assistant.ollama", side_effect=httpx.ConnectError("offline")):
            with self.assertRaises(HTTPException) as error:
                explain(Query(question="¿Qué ocurrió?", previous=[], evidence={"runs": {}}))
            self.assertEqual(error.exception.status_code, 503)

    def test_backend_verdicts_reach_the_model(self):
        row = dict(seed=42, seconds=10, completed=67, generated=100, pending=0, losses={"fallo de componente": 33},
                   maxQueue=9, peakSecond=4, queuesAtPeak={}, lastSecondP95ms=120, realWeather=False,
                   interventions=[], changes=[], omittedEvents=0, omittedChanges=0)
        evidence = {"reference": "E1", "runs": {
            "E1": dict(row, completed=90, deltaPoints=0, verdicts=[]),
            "E2": dict(row, deltaPoints=-23, verdicts=["E2 tiene 23 puntos porcentuales menos que E1 en el "
                                                       "porcentaje de solicitudes completadas: empeora."])}}
        text = "\n".join(observations(evidence))
        self.assertIn("E2 (menor proporción de completadas que la referencia: empeora)", text)
        self.assertIn("comparación: E2 tiene 23 puntos porcentuales menos", text)
        self.assertNotIn("mejora", text)
