"""One private SimPy environment per process, paced independently of virtual time."""
import time
from queue import Empty



def run_worker(topology, seed, duration, commands, updates, spike_window=None, packet_path=None, observation=None):
    from packets import PacketWriter
    packets = PacketWriter(packet_path) if packet_path else None
    try:
        run_model(topology, seed, duration, commands, updates, spike_window, packets, observation)
    finally:
        if packets:
            packets.close()


def run_model(topology, seed, duration, commands, updates, spike_window, packets, observation):
    from des import Model
    model = Model(topology, seed, packets)
    if observation:
        source = next(n["id"] for n in topology["nodes"] if n["kind"] == "generator")
        model.counts["generated"] += 1
        model.env.process(model.request(source, "open-meteo", observation))
    status, speed = "RUNNING", .01 if observation else 1

    def emit(kind, extra=None):
        if packets:
            packets.flush()
        updates.put((kind, model.env.now, {
            "status": status, "speed": speed, "metrics": model.metrics(), **(extra or {})
        }))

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
            command = commands.get(timeout=.12)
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
            elif action == "STEP" and status == "PAUSED":
                if model.env.peek() >= duration:
                    finish_clock()
                    status = "COMPLETED"
                else:
                    model.env.step()
            elif action == "SPEED":
                speed = data["speed"]
            elif action in ("INJECT_CRISIS", "APPLY_DEFENSE"):
                accepted = model.intervene(data)
            else:
                accepted = False
            emit("COMMAND_APPLIED" if accepted else "COMMAND_REJECTED",
                 {"commandId": command["commandId"], "command": action, "parameters": data})
        elif status != "PAUSED":
            emit("metric_update" if status == "RUNNING" else "state")
