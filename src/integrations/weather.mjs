const FORECAST = new URL('https://api.open-meteo.com/v1/forecast');
FORECAST.search = new URLSearchParams({
  latitude: '43.26',
  longitude: '-2.93',
  current: 'temperature_2m,relative_humidity_2m,precipitation'
}).toString();
export function createObserver(request = fetch, now = Date.now) {
  let cached,
    inflight,
    nextAttempt = 0;
  async function refresh() {
    const start = now();
    nextAttempt = start + 60_000;
    const response = await request(FORECAST.href, {
      signal: AbortSignal.timeout(3500),
      redirect: 'error'
    });
    if (!response.ok) throw new Error('Proveedor no disponible');
    const body = await response.json();
    const {current} = body;
    if (!current || ![current.temperature_2m, current.relative_humidity_2m, current.precipitation].every(Number.isFinite)) {
      throw new Error('Mediciones incompletas');
    }
    const received = now();
    cached = {
      provider: 'open-meteo',
      exchange: {method: 'GET', url: FORECAST.href, body: null, response: body},
      source: 'OBSERVED',
      location: {
        lat: 43.26,
        lon: -2.93
      },
      observedAt: new Date(received).toISOString(),
      httpStatus: response.status,
      responseTimeMs: Math.max(0, received - start),
      weatherData: {
        temperatureC: current.temperature_2m,
        relativeHumidityPercent: current.relative_humidity_2m,
        precipitationMm: current.precipitation
      }
    };
    return {
      ...cached,
      cached: false,
      stale: false
    };
  }
  return async () => {
    const age = cached ? now() - Date.parse(cached.observedAt) : Infinity;
    if (age < 300_000) return {
      ...cached,
      cached: true,
      stale: false
    };
    if (inflight) return inflight;
    if (now() < nextAttempt) {
      if (cached) return {
        ...cached,
        cached: true,
        stale: true
      };
      throw new Error('Proveedor en espera');
    }
    inflight = refresh().catch(error => {
      if (cached) return {
        ...cached,
        cached: true,
        stale: true
      };
      throw error;
    }).finally(() => {
      inflight = undefined;
    });
    return inflight;
  };
}
