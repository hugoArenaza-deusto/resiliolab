import httpx
from fastapi import HTTPException
from responses import Observation


async def observe_weather():
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            response = await client.get("http://integrations:8081/observation")
            response.raise_for_status()
            return Observation.model_validate(response.json())
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(503, "Open-Meteo no está disponible") from exc
