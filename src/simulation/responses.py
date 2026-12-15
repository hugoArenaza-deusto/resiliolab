from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from contracts import Contract, Scenario, Simulation, Telemetry


class ScenarioRecord(Scenario):
    id: UUID
    sourceScenarioId: UUID | None
    updatedAt: datetime


class Account(Contract):
    id: UUID
    email: str


class Session(Account):
    expiresAt: datetime


class Health(Contract):
    status: Literal["ok"]
    database: Literal["ok"]


class Snapshot(Simulation):
    payload: dict
    events: list[Telemetry]


class PacketPayload(Contract):
    key: str
    priority: int
    weather: list[dict] | None = None


class Transfer(Contract):
    source: str
    target: str
    result: Literal["delivered", "timedOut", "linkFailed"]


class Packet(Contract):
    id: int
    payload: PacketPayload
    source: str
    node: str
    started: float
    updated: float
    state: str
    hops: list[str]
    transfers: list[Transfer]


class Receipt(Contract):
    commandId: UUID
    status: Literal["PENDING", "APPLIED", "REJECTED"]


class WeatherData(Contract):
    temperatureC: float
    relativeHumidityPercent: float = Field(ge=0, le=100)
    precipitationMm: float = Field(ge=0)


class Location(BaseModel):
    lat: float
    lon: float


class Observation(Contract):
    provider: Literal["open-meteo"]
    source: Literal["OBSERVED"]
    location: Location
    observedAt: datetime
    httpStatus: int
    responseTimeMs: float = Field(ge=0)
    weatherData: WeatherData
    exchange: dict | None = None
    cached: bool
    stale: bool


class Saved(Contract):
    experimentId: UUID


class Experiment(Contract):
    id: UUID
    scenarioId: UUID | None
    simulationId: UUID
    name: str
    seed: int
    status: Literal["ARCHIVING", "RECORDING", "FINALIZED", "INTERRUPTED", "SAVE_FAILED"]
    cutSequence: int
    finishReason: str | None
    savedAt: datetime


class ExperimentDetail(Experiment):
    initialSnapshot: dict
    summary: dict | None


class RecordedEvent(Contract):
    sequence: int
    simulationTime: float
    type: str
    payload: dict


class RecordedMetric(Contract):
    sequence: int
    simulationTime: float
    metrics: dict


class ComparisonItem(ExperimentDetail):
    metrics: list[RecordedMetric]
    events: list[RecordedEvent]


class Replay(ComparisonItem):
    observations: list[Observation]
