import json
import sys
from pathlib import Path

from contracts import Command, Scenario, Simulation, Telemetry

target = Path(sys.argv[1])
target.mkdir(parents=True, exist_ok=True)
for model in (Command, Scenario, Simulation, Telemetry):
    (target / f"{model.__name__}.json").write_text(json.dumps(model.model_json_schema(), indent=2) + "\n")
