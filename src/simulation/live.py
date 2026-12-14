import asyncio
import json
import archive
import os
from contextlib import asynccontextmanager, suppress
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from starlette.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from contracts import Command, CreateSimulation, Simulation
from manager import Manager
from weather import observe_weather
from packets import read_packet
from responses import Packet, Receipt, Saved, Snapshot

manager = Manager()


@asynccontextmanager
async def lifespan(_app):
    if "DATABASE_URL" in os.environ:
        await asyncio.to_thread(archive.recover)
    task = asyncio.create_task(manager.pump())
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
        manager.close()


def live_router(current_user, owned_scenario):
    router = APIRouter()

    @router.post("/api/simulations", status_code=202, response_model=Simulation)
    async def create(body: CreateSimulation, user=Depends(current_user)):
        scenario = await run_in_threadpool(owned_scenario, user["id"], body.scenarioId)
        config = scenario["config"]
        observations = []
        if body.observeWeather:
            obs = await observe_weather()
            observations.append(obs.model_dump(mode="json"))
            for node in scenario["topology"]["nodes"]:
                if node["kind"] == "external":
                    node["serviceMs"] = max(1, min(5000, round(obs.responseTimeMs)))
        return manager.create(user["id"], scenario["topology"],
                              body.seed if body.seed is not None else config["seed"],
                              body.maxSimulationSeconds or config["maxSimulationSeconds"],
                              str(body.scenarioId), scenario["name"], observations, config.get("spikeWindow"))

    @router.get("/api/simulations/{run_id}", response_model=Snapshot)
    @router.get("/api/simulations/{run_id}/snapshot", response_model=Snapshot)
    async def read(run_id: UUID, user=Depends(current_user)):
        return manager.own(user["id"], run_id).snapshot()

    @router.get("/api/simulations/{run_id}/packets/{number}", response_model=Packet, response_model_exclude_none=True)
    async def packet(run_id: UUID, number: int, user=Depends(current_user)):
        run = manager.own(user["id"], run_id)
        count = run.payload.get("metrics", {}).get("packetCount", 0)
        if not 1 <= number <= count:
            raise HTTPException(404, "Paquete desconocido")
        return await run_in_threadpool(read_packet, manager.packet_path(run), number)

    @router.post("/api/simulations/{run_id}/commands", status_code=202, response_model=Receipt)
    async def control(run_id: UUID, body: Command, user=Depends(current_user)):
        return manager.issue(manager.own(user["id"], run_id), body)

    @router.post("/api/simulations/{run_id}/save", status_code=202, response_model=Saved)
    async def save(run_id: UUID, user=Depends(current_user)):
        return await manager.save(manager.own(user["id"], run_id))

    @router.get("/internal/telemetry/stream", include_in_schema=False)
    async def stream(request: Request):
        async def events():
            channel = asyncio.Queue(maxsize=256)
            manager.subscribers.add(channel)
            try:
                yield ": connected\n\n"
                while not await request.is_disconnected():
                    try:
                        message = await asyncio.wait_for(channel.get(), timeout=10)
                    except asyncio.TimeoutError:
                        yield ": keepalive\n\n"
                        continue
                    yield f"data: {json.dumps(message)}\n\n"
            finally:
                manager.subscribers.discard(channel)
        return StreamingResponse(events(), media_type="text/event-stream",
                                 headers={"Cache-Control": "no-store"})
    return router
