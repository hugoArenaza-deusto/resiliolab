"""Public data contracts. All DES durations use simulated seconds."""

from enum import Enum
from graphlib import CycleError, TopologicalSorter
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


Identifier = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,64}$")]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Kind = Literal["generator", "gateway", "service", "database", "cache", "external"]
State = Literal["QUEUED", "RUNNING", "PAUSED", "STOPPED", "COMPLETED", "FAILED"]


class Position(Contract):
    x: float = Field(ge=-10000, le=10000)
    y: float = Field(ge=-10000, le=10000)


class Node(Contract):
    id: Identifier
    kind: Kind
    label: Name
    position: Position
    capacity: int = Field(default=1, ge=1, le=32)
    queueLimit: int = Field(default=12, ge=0, le=128)
    serviceMs: int = Field(default=80, ge=1, le=5000)
    queuePolicy: Literal["FIFO", "PRIORITY"] = "FIFO"
    balancePolicy: Literal["ROUND_ROBIN", "LEAST_CONNECTIONS", "WEIGHTED", "BY_KEY"] = "ROUND_ROBIN"
    replicas: int = Field(default=1, ge=1, le=16)
    requestPriority: int = Field(default=1, ge=0, le=9)
    cachePolicy: Literal["LRU", "FIFO"] = "LRU"
    cacheCapacity: int = Field(default=8, ge=1, le=1024)
    requestKeys: list[Identifier] = Field(default_factory=lambda: ["weather"], min_length=1, max_length=128)
    pattern: Literal["RANDOM", "PERIODIC"] = "RANDOM"
    intervalSeconds: float = Field(default=60, ge=1, le=600)
    apiMode: Literal["SIMULATED", "OPEN_METEO"] = "SIMULATED"
    city: Literal["bilbao", "madrid", "vitoria"] = "bilbao"
    requestsPerSecond: float = Field(default=8, ge=0.1, le=100)


class Edge(Contract):
    id: Identifier
    source: Identifier
    target: Identifier
    kind: Literal["route", "dependency", "lookup"]
    latencyMs: int = Field(default=0, ge=0, le=5000)
    failurePct: float = Field(default=0, ge=0, le=100)
    weight: int = Field(default=1, ge=1, le=100)
    routeKey: Identifier | None = None


class Topology(Contract):
    nodes: list[Node] = Field(min_length=2, max_length=20)
    edges: list[Edge] = Field(min_length=1, max_length=40)

    @model_validator(mode="after")
    def validate_graph(self):
        if any(n.apiMode == "OPEN_METEO" and n.kind != "external" for n in self.nodes):
            raise ValueError("Open-Meteo requiere un nodo API externa")
        if any(n.pattern == "PERIODIC" and n.kind != "generator" for n in self.nodes):
            raise ValueError("Solo un generador admite un intervalo")
        kinds = {n.id: n.kind for n in self.nodes}
        if len(kinds) != len(self.nodes) or len({e.id for e in self.edges}) != len(self.edges):
            raise ValueError("IDs de nodos y conexiones deben ser únicos")
        if len({(e.source, e.target) for e in self.edges}) != len(self.edges):
            raise ValueError("Conexión duplicada")
        allowed = {
            "generator": {"gateway": "route", "service": "route", "external": "route"},
            "gateway": {"service": "route", "gateway": "route", "cache": "route", "external": "route"},
            "service": {
                "database": "dependency",
                "external": "dependency",
                "service": "dependency",
                "cache": "lookup",
            },
            "cache": {"database": "dependency", "external": "dependency", "service": "dependency"},
        }
        order = TopologicalSorter()
        outgoing = set()
        incoming = set()
        for edge in self.edges:
            expected = allowed.get(kinds.get(edge.source), {}).get(kinds.get(edge.target))
            if expected != edge.kind:
                raise ValueError("Conexión incompatible o extremo inexistente")
            if kinds[edge.source] != "gateway" and (edge.weight != 1 or edge.routeKey is not None):
                raise ValueError("Solo las salidas de un gateway admiten pesos y claves")
            order.add(edge.target, edge.source)
            outgoing.add(edge.source)
            incoming.add(edge.target)
        try:
            tuple(order.static_order())
        except CycleError as exc:
            raise ValueError("El grafo contiene un ciclo") from exc
        if "generator" not in kinds.values() or not {"service", "external"}.intersection(kinds.values()):
            raise ValueError("Se requiere un generador y un microservicio o API externa")
        for node in self.nodes:
            if node.balancePolicy in ("WEIGHTED", "BY_KEY") and node.kind != "gateway":
                raise ValueError("Solo un gateway admite reparto por peso o por clave")
            if node.balancePolicy == "BY_KEY":
                keys = [edge.routeKey for edge in self.edges if edge.source == node.id]
                if keys.count(None) != 1 or len(keys) != len(set(keys)):
                    raise ValueError(
                        "Cada gateway por clave necesita claves únicas y una sola salida sin clave"
                    )
            if node.kind != "generator" and node.id not in incoming:
                raise ValueError("Todos los componentes deben ser alcanzables")
            if node.kind in ("generator", "gateway") and node.id not in outgoing:
                raise ValueError("Falta una ruta de salida")
        return self


class SpikeWindow(Contract):
    start: int = Field(ge=0, le=599)
    end: int = Field(ge=1, le=600)

    @model_validator(mode="after")
    def positive_duration(self):
        if self.start >= self.end:
            raise ValueError("El pico debe terminar después de su inicio")
        return self


class Configuration(Contract):
    spikeWindow: SpikeWindow | None = None
    seed: int = Field(default=2026, ge=0, le=2**31 - 1)
    maxSimulationSeconds: int = Field(default=120, ge=1, le=600)


class Scenario(Contract):
    name: Name
    topology: Topology
    config: Configuration = Field(default_factory=Configuration)


class CreateSimulation(Contract):
    scenarioId: UUID
    seed: int | None = Field(default=None, ge=0, le=2**31 - 1)
    maxSimulationSeconds: int | None = Field(default=None, ge=1, le=600)


class Simulation(Contract):
    simulationId: UUID
    ownerId: UUID
    status: State
    simulationTime: float = Field(ge=0)
    sequence: int = Field(ge=0)
    streamPath: Literal["/ws"] = "/ws"


class CommandType(str, Enum):
    START = "START"
    PAUSE = "PAUSE"
    RESUME = "RESUME"
    STEP = "STEP"
    SPEED = "SPEED"
    STOP = "STOP"
    INJECT_CRISIS = "INJECT_CRISIS"
    APPLY_DEFENSE = "APPLY_DEFENSE"


class Command(Contract):
    commandId: UUID
    type: CommandType
    payload: dict = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_payload(self):
        data = self.payload
        if self.type == CommandType.SPEED:
            if (
                set(data) != {"speed"}
                or type(data["speed"]) not in (int, float)
                or data["speed"] not in (0.01, 0.1, 0.5, 1, 2, 4)
            ):
                raise ValueError("Velocidad admitida: 0.01, 0.1, 0.5, 1, 2 o 4")
        elif self.type in (CommandType.INJECT_CRISIS, CommandType.APPLY_DEFENSE):
            crisis = self.type == CommandType.INJECT_CRISIS
            key = "crisis" if crisis else "defense"
            names = (
                {"TRAFFIC_SPIKE", "ABUSIVE_TRAFFIC", "COMPONENT_FAILURE", "DEPENDENCY_DEGRADATION"}
                if crisis
                else {"RATE_LIMIT", "SCALING", "CIRCUIT_BREAKER", "CACHING"}
            )
            intervention = data.get(key)
            if not isinstance(intervention, str) or intervention not in names:
                raise ValueError("Intervención desconocida")
            fields = {key, "enabled"}
            if intervention not in {"TRAFFIC_SPIKE", "ABUSIVE_TRAFFIC", "RATE_LIMIT"}:
                fields.add("nodeId")
                if not isinstance(data.get("nodeId"), str) or not 1 <= len(data["nodeId"]) <= 64:
                    raise ValueError("Se requiere componente objetivo")
            if set(data) != fields or type(data["enabled"]) is not bool:
                raise ValueError("Intervención no válida")
        elif data:
            raise ValueError("Este comando no acepta parámetros")
        return self


class Telemetry(Contract):
    simulationId: UUID
    sequence: int = Field(ge=0)
    type: Literal["metric_update", "state", "COMMAND_APPLIED", "COMMAND_REJECTED"]
    simulationTime: float = Field(ge=0)
    payload: dict
