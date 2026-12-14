"""Read-only comparison facts shared by the local summary and the optional tutor."""
import json
from threading import BoundedSemaphore
from typing import Annotated, Literal
from uuid import UUID

import httpx
from fastapi import HTTPException
from pydantic import Field, StringConstraints, ValidationError, model_validator

from contracts import Contract

Question = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=450)]
ERRORS = {
    "rateLimited": "límite de entrada", "queueRejected": "cola llena",
    "timedOut": "tiempo agotado", "componentFailed": "fallo de componente",
    "circuitOpen": "circuito abierto",
}
SETTINGS = ("kind", "capacity", "queueLimit", "serviceMs", "queuePolicy", "balancePolicy",
            "replicas", "cachePolicy", "cacheCapacity", "requestPriority", "requestsPerSecond",
            "pattern", "intervalSeconds", "apiMode")
SOCKET = "/run/resiliolab/assistant.sock"
slot = BoundedSemaphore(1)


class Ask(Contract):
    experimentIds: list[UUID] = Field(min_length=2, max_length=10)
    referenceId: UUID
    period: Literal["full", "common"]
    question: Question
    previous: list[Question] = Field(default_factory=list, max_length=2)

    @model_validator(mode="after")
    def selected(self):
        if len(set(self.experimentIds)) != len(self.experimentIds) or self.referenceId not in self.experimentIds:
            raise ValueError("Selecciona experimentos distintos e incluye la referencia")
        return self


class Source(Contract):
    title: str
    text: str


class Answer(Contract):
    mode: Literal["local", "rag"]
    facts: list[str]
    explanation: str
    sources: list[Source] = Field(default_factory=list)


class Generated(Contract):
    explanation: str = Field(min_length=1, max_length=3000)
    sources: list[Source] = Field(min_length=1, max_length=3)


def timeline(run):
    samples = {s["simulationTime"]: s["metrics"] for s in run["metrics"]}
    end = max(max(samples, default=0), max((e["simulationTime"] for e in run["events"]), default=0))
    samples[end] = run["summary"]
    return samples


def measure(run, samples, until, aliases):
    counts = samples[until]
    generated, done = counts["generated"], counts["completed"]
    losses = {label: counts[k] for k, label in ERRORS.items() if counts.get(k)}
    peak = max((t for t in samples if t <= until), key=lambda t: samples[t].get("queueLength", 0))
    queues = samples[peak].get("nodes", {})
    waiting = {aliases[k]: n["queued"] for k, n in queues.items() if n.get("queued") and k in aliases}
    events = []
    for event in run["events"]:
        if event["simulationTime"] > until or event["type"] not in ("state", "COMMAND_APPLIED"):
            continue
        data = event["payload"].get("parameters") or {}
        action = data.get("crisis") or data.get("defense")
        if action:
            events.append([round(event["simulationTime"], 3), action, data.get("enabled"),
                           aliases.get(data.get("nodeId"), "global")])
    return dict(seconds=round(until, 4), generated=generated, completed=done, losses=losses,
                pending=generated - done - sum(losses.values()),
                percent=round(100 * done / generated, 3) if generated else None,
                lastSecondP95ms=counts.get("p95Ms"), maxQueue=samples[peak].get("queueLength", 0),
                peakSecond=peak, queuesAtPeak=waiting, interventions=events[:8],
                omittedEvents=max(0, len(events) - 8))


def share(part, total):
    return 100 * part / total if total else None


def number(value):
    return f"{value:g}".replace(".", ",")


def verdicts(label, row, ref_label, ref):
    """Spanish sentences that already state whether each metric improves or worsens."""
    # (name, value of this run, reference value, unit, True if higher is better)
    metrics = [
        ("el porcentaje de solicitudes completadas", share(row["completed"], row["generated"]),
         share(ref["completed"], ref["generated"]), " puntos porcentuales", True),
        ("el porcentaje de fallos y rechazos", share(sum(row["losses"].values()), row["generated"]),
         share(sum(ref["losses"].values()), ref["generated"]), " puntos porcentuales", False),
        ("la cola máxima observada", row["maxQueue"], ref["maxQueue"], " solicitudes", False),
        ("el p95 del último segundo", row["lastSecondP95ms"], ref["lastSecondP95ms"], " ms", False),
    ]
    lines = []
    for name, value, base, unit, higher_is_better in metrics:
        if value is None or base is None:
            continue
        diff = round(value - base, 2)
        if diff == 0:
            lines.append(f"{label} iguala a {ref_label} en {name}: sin cambio.")
            continue
        better = (diff > 0) == higher_is_better
        lines.append(f"{label} tiene {number(abs(diff))}{unit} {'más' if diff > 0 else 'menos'} que {ref_label} "
                     f"en {name}: {'mejora' if better else 'empeora'}.")
    return lines


def context(runs, request):
    series = [timeline(run) for run in runs]
    cutoff = None
    if request.period == "common":
        cutoff = max(set.intersection(*(set(s) for s in series)), default=0)
        if cutoff <= 0:
            raise HTTPException(422, "No hay muestras comunes posteriores al inicio")
    ref = request.experimentIds.index(request.referenceId)
    aliases = {}
    graphs = []
    routes = []
    for run in runs:
        graph = run["initialSnapshot"]["topology"]
        for node in graph["nodes"]:
            aliases.setdefault(node["id"], f"N{len(aliases) + 1}")
        graphs.append({aliases[n["id"]]: n for n in graph["nodes"]})
        routes.append([[aliases[e["source"]], aliases[e["target"]], e["kind"]] for e in graph.get("edges", [])])
    data, facts = {}, []
    for i, (run, samples) in enumerate(zip(runs, series, strict=True)):
        label = f"E{i+1}"
        row = measure(run, samples, cutoff if cutoff is not None else max(samples), aliases)
        changes = []
        for key in sorted(graphs[i].keys() | graphs[ref].keys()):
            left, right = graphs[ref].get(key), graphs[i].get(key)
            if not left or not right:
                changes.append([key, "añadido" if right else "ausente", (right or left)["kind"]])
                continue
            for field in SETTINGS:
                if left.get(field) != right.get(field):
                    changes.append([key, field, left.get(field), right.get(field)])
            if left.get("requestKeys") != right.get("requestKeys"):
                changes.append([key, "distintas claves"])
        if routes[i] != routes[ref]:
            changes.append(["conexiones o su orden"])
        row.update(seed=run["seed"], changes=changes[:10], omittedChanges=max(0, len(changes)-10),
                   realWeather=any(n.get("apiMode") == "OPEN_METEO" for n in graphs[i].values()))
        data[label] = row
        ratio = f"{row['percent']:g} %".replace(".", ",") if row["percent"] is not None else "sin tráfico"
        detail = ", ".join(f"{n} por {reason}" for reason, n in row["losses"].items())
        facts.append(f"{label}{' · referencia' if i == ref else ''} · {row['seconds']:.2f} s · "
                     f"{row['completed']} de {row['generated']} completadas ({ratio}) · "
                     f"{row['pending']} en curso" + (f" · {detail}" if detail else ""))
    reference = data[f"E{ref+1}"]
    for i, row in enumerate(data.values()):
        if reference["generated"] and row["generated"]:
            row["deltaPoints"] = round(100 * (row["completed"] / row["generated"]
                                               - reference["completed"] / reference["generated"]), 2)
            delta = row["deltaPoints"]
            if i != ref:
                if delta:
                    direction = "más" if delta > 0 else "menos"
                    verdict = "mejora" if delta > 0 else "empeora"
                    facts[i] += f" · {abs(delta):g} puntos porcentuales {direction} que la referencia ({verdict})".replace(".", ",")
                else:
                    facts[i] += " · mismo porcentaje redondeado que la referencia"
        row["verdicts"] = [] if i == ref else verdicts(f"E{i+1}", row, f"E{ref+1}", reference)
        if row["maxQueue"]:
            facts[i] += f" · cola máxima observada de {row['maxQueue']} a los {row['peakSecond']:.2f} s"
    return facts, dict(reference=f"E{ref+1}", period=request.period, runs=data,
                       nodes={k: v["kind"] for k, v in graphs[ref].items()}, referenceRoutes=routes[ref])


def explain(runs, request):
    facts, evidence = context(runs, request)
    fallback = "Ollama no está disponible. Compara los fallos y las solicitudes en curso antes de atribuir la diferencia a una configuración."
    if not slot.acquire(blocking=False):
        return Answer(mode="local", facts=facts, explanation="El tutor está ocupado. Vuelve a preguntar en unos segundos.")
    try:
        body = dict(question=request.question, previous=request.previous, evidence=evidence)
        if len(json.dumps(body, ensure_ascii=False)) > 12500:
            return Answer(mode="local", facts=facts, explanation="Demasiados datos para el modelo local. Prueba con menos ejecuciones.")
        with httpx.Client(transport=httpx.HTTPTransport(uds=SOCKET), timeout=100) as client:
            response = client.post("http://assistant/explain", json=body)
            response.raise_for_status()
            result = Generated.model_validate(response.json())
        return Answer(mode="rag", facts=facts, **result.model_dump())
    except (httpx.HTTPError, ValidationError, ValueError):
        return Answer(mode="local", facts=facts, explanation=fallback)
    finally:
        slot.release()
