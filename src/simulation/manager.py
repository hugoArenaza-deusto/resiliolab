import asyncio
import logging
import multiprocessing
import time
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path
from queue import Empty, Full
from tempfile import TemporaryDirectory
from uuid import uuid4

from fastapi import HTTPException

import archive
from worker import run_worker

TERMINAL = {"COMPLETED", "STOPPED", "FAILED"}


@dataclass
class Run:
    owner: str
    topology: dict
    seed: int
    duration: int
    id: str = field(default_factory=lambda: str(uuid4()))
    status: str = "QUEUED"
    seq: int = 0
    sim_time: float = 0
    payload: dict = field(default_factory=dict)
    seen: dict = field(default_factory=dict)
    events: deque = field(default_factory=lambda: deque(maxlen=64))
    process: object = None
    commands: object = None
    updates: object = None
    last_activity: float = field(default_factory=time.monotonic)
    finished: float = 0
    spike_window: dict | None = None
    scenario_id: str | None = None
    scenario_name: str = ""
    history: list = field(default_factory=list)
    experiment: str | None = None
    flushed: int = 0
    final_written: bool = False
    save_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    writer: asyncio.Task | None = None
    retry_at: float = 0

    def descriptor(self):
        return {
            "simulationId": self.id,
            "ownerId": self.owner,
            "status": self.status,
            "simulationTime": self.sim_time,
            "sequence": self.seq,
            "streamPath": "/ws",
        }

    def snapshot(self):
        return {**self.descriptor(), "payload": self.payload, "events": list(self.events)}


class Manager:
    """Accessed only on the single FastAPI asyncio loop."""

    def __init__(self):
        self.packet_dir = None
        self.context = multiprocessing.get_context("spawn")
        self.runs = {}
        self.subscribers = set()

    def packet_path(self, run):
        if self.packet_dir is None:
            self.packet_dir = TemporaryDirectory(prefix="resiliolab-packets-")
        return Path(self.packet_dir.name) / run.id

    def create(self, owner, graph, seed, duration, scenario_id=None, scenario_name="", spike_window=None):
        if len(self.runs) >= 32:
            raise HTTPException(503, "Límite de ejecuciones en memoria")
        if sum(r.status not in TERMINAL for r in self.runs.values()) >= 6:
            raise HTTPException(503, "Workers y cola de admisión ocupados")
        run = Run(
            owner,
            graph,
            seed,
            duration,
            scenario_id=scenario_id,
            scenario_name=scenario_name,
            spike_window=spike_window,
        )
        self.runs[run.id] = run
        self.start_waiting()
        return run.descriptor()

    def start_waiting(self):
        slots = 2 - sum(r.process is not None for r in self.runs.values())
        for run in self.runs.values():
            if slots <= 0:
                break
            if run.status == "QUEUED" and run.process is None:
                run.commands = self.context.Queue(32)
                run.updates = self.context.Queue(64)
                run.process = self.context.Process(
                    target=run_worker,
                    daemon=True,
                    args=(
                        run.topology,
                        run.seed,
                        run.duration,
                        run.commands,
                        run.updates,
                        run.spike_window,
                        self.packet_path(run),
                    ),
                )
                run.process.start()
                slots -= 1

    def own(self, owner, run_id):
        run = self.runs.get(str(run_id))
        if run is None or owner != run.owner:
            raise HTTPException(404, "Simulación desconocida")
        run.last_activity = time.monotonic()
        return run

    def issue(self, run, command):
        data = command.model_dump(mode="json")
        key = data["commandId"]
        if key in run.seen:
            prior, result = run.seen[key]
            if prior != data:
                raise HTTPException(409, "commandId ya utilizado con otra orden")
            return result
        if run.status in TERMINAL or not run.process:
            raise HTTPException(409, "La simulación no admite comandos en este estado")
        if data["type"] in ("SPEED", "STEP") and any(
            n.get("apiMode") == "OPEN_METEO" for n in run.topology.get("nodes", [])
        ):
            raise HTTPException(409, "Las simulaciones con Open-Meteo funcionan a 1×")
        if len(run.seen) >= 4096:
            raise HTTPException(429, "Límite de comandos de la ejecución")
        try:
            run.commands.put_nowait(data)
        except Full:
            raise HTTPException(429, "Cola de comandos llena") from None
        result = {"commandId": key, "status": "PENDING"}
        run.seen[key] = data, result
        return result

    def publish(self, run, kind, sim_time, payload):
        # Record real exchanges as durable events, including those after Save.
        for observation in payload.pop("observations", []):
            self.publish(
                run,
                "state",
                sim_time,
                {
                    "status": payload["status"],
                    "speed": payload["speed"],
                    "metrics": payload["metrics"],
                    "observation": observation,
                    "command": "OPEN_METEO",
                },
            )
        run.status, run.sim_time, run.payload = payload["status"], sim_time, payload
        run.seq += 1
        message = {
            "simulationId": run.id,
            "sequence": run.seq,
            "simulationTime": sim_time,
            "type": kind,
            "payload": payload,
        }
        if kind != "metric_update" or payload.get("sample"):
            if kind == "metric_update":
                run.history.append(message)
            else:
                run.history.append(
                    {**message, "payload": {k: v for k, v in payload.items() if k != "metrics"}}
                )
        if kind != "metric_update":
            run.events.append(message)
        if kind in ("COMMAND_APPLIED", "COMMAND_REJECTED"):
            run.seen[payload["commandId"]][1]["status"] = kind.removeprefix("COMMAND_")
        for queue in self.subscribers:
            if queue.full():
                queue.get_nowait()
            queue.put_nowait(message)

    async def save(self, run):
        async with run.save_lock:
            if not run.experiment:
                if run.status not in ("RUNNING", "PAUSED", "COMPLETED", "STOPPED"):
                    raise HTTPException(409, "La simulación debe haber comenzado y no haber fallado")
                snapshot = {
                    "name": run.scenario_name,
                    "topology": run.topology,
                    "config": {
                        "seed": run.seed,
                        "maxSimulationSeconds": run.duration,
                        "spikeWindow": run.spike_window,
                    },
                }
                run.experiment = await asyncio.to_thread(
                    archive.reserve, run.owner, run.id, run.scenario_id, snapshot, run.seed, run.seq, []
                )
        return {"experimentId": run.experiment}

    async def write_batch(self, run):
        end = len(run.history)
        terminal = run.payload if run.status in TERMINAL else None
        try:
            await asyncio.to_thread(archive.flush, run.experiment, run.history[run.flushed : end], terminal)
            run.flushed = end
            run.final_written = terminal is not None
            run.retry_at = time.monotonic() + 0.5
        except Exception:
            logging.exception("No se pudo guardar el lote del experimento %s", run.experiment)
            run.retry_at = time.monotonic() + 3
            try:
                await asyncio.to_thread(archive.mark_failed, run.experiment)
            except Exception:
                logging.exception("Almacenamiento de experimentos sin conexión")

    def finish(self, run):
        for data, result in run.seen.values():
            if result["status"] == "PENDING":
                self.publish(
                    run,
                    "COMMAND_REJECTED",
                    run.sim_time,
                    {
                        **run.payload,
                        "commandId": data["commandId"],
                        "command": data["type"],
                        "reason": "SIMULATION_FINISHED",
                    },
                )
        self.release(run)

    def release(self, run):
        run.process.join(timeout=0.2)
        if run.process.is_alive():
            run.process.terminate()
            run.process.join(timeout=1)
        for channel in (run.commands, run.updates):
            channel.cancel_join_thread()
            channel.close()
        run.process.close()
        run.process = None
        run.finished = time.monotonic()

    async def pump(self):
        while True:
            for run in list(self.runs.values()):
                if run.process:
                    # An exited worker has flushed its queue. Drain it before classifying a failure.
                    exited = not run.process.is_alive()
                    while True:
                        try:
                            message = run.updates.get_nowait()
                        except Empty:
                            break
                        self.publish(run, *message)
                    if run.status in TERMINAL or exited:
                        if run.status not in TERMINAL:
                            self.publish(run, "state", run.sim_time, {"status": "FAILED"})
                        self.finish(run)
                    elif time.monotonic() - run.last_activity > 90:
                        self.publish(
                            run,
                            "state",
                            run.sim_time,
                            {**run.payload, "status": "STOPPED", "reason": "CLIENT_DISCONNECTED"},
                        )
                        self.finish(run)
                if (
                    run.experiment
                    and not run.final_written
                    and time.monotonic() >= run.retry_at
                    and (run.writer is None or run.writer.done())
                    and (run.flushed < len(run.history) or run.status in TERMINAL)
                ):
                    run.writer = asyncio.create_task(self.write_batch(run))
                if (
                    run.finished
                    and time.monotonic() - max(run.finished, run.last_activity) > 60
                    and not run.save_lock.locked()
                    and (not run.experiment or run.final_written)
                ):
                    path = self.packet_path(run)
                    for suffix in ("", "-wal", "-shm"):
                        Path(str(path) + suffix).unlink(missing_ok=True)
                    del self.runs[run.id]
            self.start_waiting()
            await asyncio.sleep(0.04)

    def close(self):
        for run in self.runs.values():
            if run.process:
                self.release(run)
        if self.packet_dir:
            self.packet_dir.cleanup()
            self.packet_dir = None
