import unittest
from uuid import uuid4

import httpx

from accounts import current_user
from fixture import weather_example
from main import app, origin


class ApiValidationTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        async def authenticated():
            return {"id": str(uuid4())}

        app.dependency_overrides[current_user] = authenticated
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url=origin,
            headers={"origin": origin, "x-resiliolab": "spa"},
        )

    async def asyncTearDown(self):
        app.dependency_overrides.pop(current_user, None)
        await self.client.aclose()

    async def test_invalid_topologies_return_422(self):
        for problem in ("cycle", "forbidden", "missing", "nodes", "edges"):
            with self.subTest(problem=problem):
                scenario = weather_example().model_dump()
                graph = scenario["topology"]
                edge = {"id": "extra", "source": "service", "target": "service", "kind": "dependency"}
                if problem == "cycle":
                    graph["edges"].append(edge)
                if problem == "forbidden":
                    edge.update(source="database", target="gateway")
                    graph["edges"].append(edge)
                if problem == "missing":
                    graph["edges"][0]["target"] = "unknown"
                if problem == "nodes":
                    graph["nodes"] *= 6
                if problem == "edges":
                    graph["edges"] *= 14
                response = await self.client.post("/api/scenarios", json=scenario)
                self.assertEqual(response.status_code, 422)

    async def test_csrf_at_python_boundary(self):
        for headers in ({"origin": "https://other.invalid"}, {"x-resiliolab": ""}):
            response = await self.client.post("/api/scenarios", json={}, headers=headers)
            self.assertEqual(response.status_code, 403)

    def test_cookie_flags_and_session_storage_for_http_and_https(self):
        from unittest.mock import Mock, patch

        from fastapi import Response

        import accounts

        for secure in (False, True):
            name = "__Host-resiliolab_session" if secure else "resiliolab_session"
            response, db = Response(), Mock()
            with patch.object(accounts, "SECURE", secure), patch.object(accounts, "COOKIE", name):
                accounts.begin_session(db, response, "test-owner", "example@example.test")
            header = response.headers["set-cookie"]
            self.assertIn("HttpOnly", header)
            self.assertIn("samesite=strict", header.lower())
            self.assertIn("Path=/", header)
            self.assertEqual("; Secure" in header, secure)
            token = header.split(";", 1)[0].split("=", 1)[1]
            self.assertEqual(db.execute.call_args.args[1]["token"], accounts.digest(token))
