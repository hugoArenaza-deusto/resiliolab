"""One private SimPy environment per process, paced independently of virtual time."""

import time
from concurrent.futures import ThreadPoolExecutor
from queue import Empty


def run_worker(topology, seed, duration, commands, updates, spike_window=None, packet_path=None):
    from packets import PacketWriter

    packets = PacketWriter(packet_path) if packet_path else None
    real = any(node.get("apiMode") == "OPEN_METEO" for node in topology.get("nodes", []))
    try:
        with ThreadPoolExecutor(max_workers=1) as executor:
            run_model(
                topology, seed, duration, commands, updates, spike_window, packets, executor if real else None
            )
    finally:
        if packets:
            packets.close()


def run_model(topology, seed, duration, commands, updates, spike_window, packets, executor):
    from des import Model

    next_call = 0

    def fetch_weather(city):
        from weather import live_observation

        nonlocal next_call
        now = time.monotonic()
        if now < next_call:
            return None
        next_call = now + 5
        return executor.submit(live_observation, city)

    model = Model(topology, seed, packets, fetch_weather if executor else None)
    status, speed = "RUNNING", 1

    def emit(kind, extra=None):
        if packets:
            packets.flush()
        if executor and model.observations:
            extra = {**(extra or {}), "observations": model.observations}
            model.observations = []
        updates.put(
            (
                kind,
                model.env.now,
                {"status": status, "speed": speed, "metrics": model.metrics(), **(extra or {})},
            )
        )

    def advance(target):
        if target > model.env.now:
            model.env.run(until=target)

    last_sample = -1

    def sample():
        nonlocal last_sample
        last_sample = model.env.now
        emit("metric_update", {"sample": True})

    def sample_clock():
        while True:
            sample()
            yield model.env.timeout(1)

    def finish_clock():
        # SimPy run(until=t) leaves ordinary events at t pending.
        advance(duration)
        while model.env.peek() <= duration:
            model.env.step()
        if last_sample != duration:
            sample()

    def scheduled_spike():
        for when, enabled in ((spike_window["start"], True), (spike_window["end"], False)):
            yield model.env.timeout(when - model.env.now)
            parameters = {"crisis": "TRAFFIC_SPIKE", "enabled": enabled}
            model.intervene(parameters)
            emit("state", {"command": "INJECT_CRISIS", "parameters": parameters, "scheduled": True})

    if spike_window:
        model.env.process(scheduled_spike())
    model.env.process(sample_clock())
    emit("state")
    while status in ("RUNNING", "PAUSED"):
        before = time.monotonic()
        try:
            command = commands.get(timeout=0.04 if executor else 0.12)
        except Empty:
            command = None
        if status == "RUNNING":
            advance(min(duration, model.env.now + (time.monotonic() - before) * speed))
        if model.env.now >= duration:
            finish_clock()
            status = "COMPLETED"
        if command:
            action, data = command["type"], command["payload"]
            accepted = True
            if status == "COMPLETED":
                accepted = False
            elif action == "STOP":
                status = "STOPPED"
            elif action == "PAUSE" and status == "RUNNING":
                status = "PAUSED"
            elif action in ("START", "RESUME") and status == "PAUSED":
                status = "RUNNING"
            elif action == "STEP" and not executor and status == "PAUSED":
                if model.env.peek() >= duration:
                    finish_clock()
                    status = "COMPLETED"
                else:
                    model.env.step()
            elif action == "SPEED" and not executor:
                speed = data["speed"]
            elif action in ("INJECT_CRISIS", "APPLY_DEFENSE"):
                accepted = model.intervene(data)
            else:
                accepted = False
            emit(
                "COMMAND_APPLIED" if accepted else "COMMAND_REJECTED",
                {"commandId": command["commandId"], "command": action, "parameters": data},
            )
        elif status != "PAUSED":
            emit("metric_update" if status == "RUNNING" else "state")
