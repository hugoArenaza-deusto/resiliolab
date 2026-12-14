import multiprocessing
import unittest
from uuid import uuid4

from fixture import weather_example
from worker import run_worker


class WorkerTest(unittest.TestCase):
    def test_pause_step_resume_and_stop(self):
        ctx = multiprocessing.get_context("spawn")
        commands, updates = ctx.Queue(32), ctx.Queue(64)
        process = ctx.Process(
            target=run_worker, args=(weather_example().topology.model_dump(), 42, 30, commands, updates)
        )
        process.start()

        def issue(action, payload=None):
            cid = str(uuid4())
            commands.put({"type": action, "payload": payload or {}, "commandId": cid})
            while True:
                kind, now, data = updates.get(timeout=5)
                if data.get("commandId") == cid:
                    self.assertEqual(kind, "COMMAND_APPLIED")
                    return now, data

        try:
            self.assertEqual(updates.get(timeout=5)[2]["status"], "RUNNING")
            when, paused = issue("PAUSE")
            self.assertEqual(paused["status"], "PAUSED")
            same, speed = issue("SPEED", {"speed": 4})
            self.assertEqual((same, speed["speed"]), (when, 4))
            later, data = issue("STEP")
            self.assertGreaterEqual(later, when)
            self.assertEqual(data["status"], "PAUSED")
            self.assertEqual(issue("RESUME")[1]["status"], "RUNNING")
            self.assertEqual(issue("STOP")[1]["status"], "STOPPED")
            process.join(5)
            self.assertEqual(process.exitcode, 0)
        finally:
            if process.is_alive():
                process.terminate()
                process.join()
            commands.close()
            updates.close()


class ConcurrentWorkersTest(unittest.IsolatedAsyncioTestCase):
    async def test_isolated_interventions_and_worker_limit(self):
        import asyncio
        from contextlib import suppress

        from fastapi import HTTPException

        from contracts import Command
        from manager import Manager

        manager = Manager()
        graph = weather_example().topology.model_dump()
        graph["nodes"][-1].update(kind="external")
        first, second = [manager.create(owner, graph, 18, 60)["simulationId"] for owner in ("a", "b")]
        task = asyncio.create_task(manager.pump())

        async def until(predicate):
            async with asyncio.timeout(8):
                while not predicate():
                    await asyncio.sleep(0.02)

        try:
            run = manager.own("a", first)
            other = manager.own("b", second)
            await until(lambda: run.status == other.status == "RUNNING")
            with self.assertRaises(HTTPException) as denied:
                manager.own("b", first)
            self.assertEqual(denied.exception.status_code, 404)
            queued = [manager.create("a", graph, 1, 3) for _ in range(4)]
            self.assertTrue(all(r["status"] == "QUEUED" for r in queued))
            self.assertEqual(sum(r.process is not None for r in manager.runs.values()), 2)
            with self.assertRaises(HTTPException) as full:
                manager.create("a", graph, 1, 3)
            self.assertEqual(full.exception.status_code, 503)
            for name, target in [
                ("TRAFFIC_SPIKE", None),
                ("COMPONENT_FAILURE", "database"),
                ("DEPENDENCY_DEGRADATION", "database"),
                ("ABUSIVE_TRAFFIC", None),
            ]:
                payload = {"crisis": name, "enabled": True}
                if target:
                    payload["nodeId"] = target
                command = Command(commandId=uuid4(), type="INJECT_CRISIS", payload=payload)
                receipt = manager.issue(run, command)
                await until(lambda: receipt["status"] == "APPLIED")
                event = next(e for e in run.events if e["payload"].get("commandId") == str(command.commandId))
                self.assertEqual(event["simulationId"], first)
                self.assertGreaterEqual(event["simulationTime"], 0)
                self.assertEqual(event["payload"]["parameters"], payload)
            await until(lambda: run.payload["metrics"]["abusiveGenerated"] > 0)
            self.assertTrue(run.payload["metrics"]["nodes"]["database"]["down"])
            self.assertFalse(other.payload["metrics"]["nodes"]["database"]["down"])
            self.assertEqual(other.payload["metrics"]["abusiveGenerated"], 0)
            self.assertTrue(all(e["simulationId"] == second for e in other.events))
        finally:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task
            manager.close()
