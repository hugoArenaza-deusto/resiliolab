import asyncio
import time
import unittest
from queue import Queue
from unittest.mock import patch
from uuid import uuid4

import httpx
from fastapi import HTTPException

from accounts import current_user
from contracts import Command, Simulation
from live import manager
from main import app, origin
from manager import Manager, Run


class ManagerTest(unittest.TestCase):
    def test_admission_matches_202_contract(self):
        m = Manager()
        with patch.object(m, "start_waiting"):
            data = m.create(str(uuid4()), {}, 42, 60)
        receipt = Simulation.model_validate(data)
        self.assertEqual(receipt.status, "QUEUED")
        self.assertEqual(receipt.streamPath, "/ws")

    def test_idempotent_commands_and_confirmation(self):
        m = Manager()
        run = Run("a", {}, 7, 5, process=object(), commands=Queue(1), status="RUNNING")
        cmd = Command(commandId=uuid4(), type="PAUSE")
        self.assertEqual(m.issue(run, cmd)["status"], "PENDING")
        m.issue(run, cmd)
        self.assertEqual(run.commands.qsize(), 1)
        with self.assertRaises(HTTPException) as conflict:
            m.issue(run, Command(commandId=cmd.commandId, type="STOP"))
        self.assertEqual(conflict.exception.status_code, 409)
        m.publish(run, "COMMAND_APPLIED", 0.51, {"status": "PAUSED", "commandId": str(cmd.commandId)})
        self.assertEqual(m.issue(run, cmd)["status"], "APPLIED")
        self.assertEqual(run.seq, 1)

    def test_sequence_and_snapshot_after_slow_subscriber(self):
        m, queue = Manager(), asyncio.Queue(maxsize=1)
        m.subscribers.add(queue)
        a, b = Run("guest", {}, 1, 5), Run("other", {}, 2, 5)
        for run in (a, b, a):
            m.publish(run, "state", 0.25, {"status": "PAUSED"})
        self.assertEqual(queue.get_nowait()["simulationId"], a.id)
        self.assertEqual([f["sequence"] for f in a.snapshot()["events"]], [1, 2])
        self.assertEqual(b.seq, 1)


class LiveApiTest(unittest.IsolatedAsyncioTestCase):
    async def test_owned_snapshot_and_foreign_command(self):
        owner = str(uuid4())

        async def user():
            return {"id": owner}

        app.dependency_overrides[current_user] = user
        run = Run(owner, {}, 42, 5)
        manager.runs[run.id] = run
        try:
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app),
                base_url=origin,
                headers={"Origin": origin, "X-ResilioLab": "spa"},
            ) as c:
                url = "/api/simulations/" + run.id
                self.assertEqual((await c.get(url + "/snapshot")).json()["ownerId"], owner)
                from packets import PacketWriter

                run.payload = {"metrics": {"packetCount": 1}}
                writer = PacketWriter(manager.packet_path(run))
                writer.start(1, {"key": "bilbao", "priority": 2}, "g", 0)
                writer.flush()
                writer.close()
                self.assertEqual(
                    (await c.get(url + "/packets/1")).json()["payload"], {"key": "bilbao", "priority": 2}
                )
                self.assertEqual((await c.get(url + "/packets/2")).status_code, 404)
                owner = str(uuid4())
                self.assertEqual((await c.get(url + "/packets/1")).status_code, 404)
                self.assertEqual((await c.get(url + "/snapshot")).status_code, 404)
                res = await c.post(url + "/commands", json={"commandId": str(uuid4()), "type": "STOP"})
                self.assertEqual(res.status_code, 404)
        finally:
            del manager.runs[run.id]
            app.dependency_overrides.pop(current_user)


class RecordingTest(unittest.IsolatedAsyncioTestCase):
    async def test_finished_run_expires_only_after_viewer_leaves(self):
        manager = Manager()
        self.addCleanup(manager.close)
        old = time.monotonic() - 70
        run = Run("owner", {}, 42, 5, status="COMPLETED", finished=old, last_activity=old)
        manager.runs[run.id] = run
        manager.own("owner", run.id).snapshot()
        # Run one cleanup cycle at a time without sleeping for a minute.
        with patch("asyncio.sleep", side_effect=asyncio.CancelledError):
            with self.assertRaises(asyncio.CancelledError):
                await manager.pump()
            self.assertIn(run.id, manager.runs)
            run.last_activity = old
            with self.assertRaises(asyncio.CancelledError):
                await manager.pump()
            self.assertNotIn(run.id, manager.runs)

    async def test_save_cut_and_terminal_batch_while_reservation_in_flight(self):
        m = Manager()
        run = Run("owner", {}, 42, 5, status="RUNNING")
        m.publish(run, "state", 0, {"status": "RUNNING"})
        m.publish(run, "metric_update", 0, {"status": "RUNNING", "sample": True, "metrics": {"generated": 0}})
        entered, release = asyncio.Event(), asyncio.Event()
        cuts = []

        def reserve(*args):
            cuts.append(args[-2])
            return "saved"

        batches = []

        def flush(eid, frames, terminal):
            batches.append((eid, [f["sequence"] for f in frames], terminal))

        async def dispatch(func, *args):
            if func is reserve:
                entered.set()
                await release.wait()
            return func(*args)

        with (
            patch("archive.reserve", reserve),
            patch("archive.flush", flush),
            patch("asyncio.to_thread", dispatch),
        ):
            first = asyncio.create_task(m.save(run))
            await asyncio.wait_for(entered.wait(), 2)
            second = asyncio.create_task(m.save(run))
            m.publish(run, "metric_update", 0.5, {"status": "RUNNING", "metrics": {"generated": 2}})
            m.publish(
                run, "metric_update", 1, {"status": "RUNNING", "sample": True, "metrics": {"generated": 3}}
            )
            release.set()
            self.assertEqual(await first, await second)
            await m.write_batch(run)
            m.publish(run, "state", 1.5, {"status": "STOPPED", "metrics": {"generated": 4}})
            await m.write_batch(run)
            self.assertTrue(run.final_written)
            self.assertEqual(cuts, [2])
            self.assertEqual(batches[0], ("saved", [1, 2, 4], None))
            self.assertEqual(batches[1], ("saved", [5], {"status": "STOPPED", "metrics": {"generated": 4}}))


class BoundsTest(unittest.TestCase):
    def test_rejects_full_command_buffer_and_caps_retained_runs(self):
        m = Manager()
        run = Run("a", {}, 7, 5, process=object(), commands=Queue(1), status="RUNNING")
        m.issue(run, Command(commandId=uuid4(), type="PAUSE"))
        with self.assertRaises(HTTPException) as full:
            m.issue(run, Command(commandId=uuid4(), type="STEP"))
        self.assertEqual(full.exception.status_code, 429)
        self.assertEqual(len(run.seen), 1)
        for _ in range(32):
            old = Run("a", {}, 7, 5, status="COMPLETED")
            m.runs[old.id] = old
        with self.assertRaises(HTTPException) as limit:
            m.create("a", {}, 7, 5)
        self.assertEqual(limit.exception.status_code, 503)
