const locations = new Map([
  ['bilbao', [43.26, -2.93]],
  ['madrid', [40.42, -3.7]],
  ['vitoria', [42.85, -2.67]]
]);

async function measure(city, request, now, timeout) {
  const [lat, lon] = locations.get(city);
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: 'temperature_2m,relative_humidity_2m,precipitation'
  }).toString();
  const start = now();
  const response = await request(url.href, {
    signal: AbortSignal.timeout(timeout),
    redirect: 'error'
  });
  if (!response.ok)
    throw Object.assign(new Error('Proveedor no disponible'), { httpStatus: response.status });
  const body = await response.json();
  const { current } = body;
  if (
    !current ||
    ![current.temperature_2m, current.relative_humidity_2m, current.precipitation].every(Number.isFinite)
  ) {
    throw new Error('Mediciones incompletas');
  }
  const received = now();
  return {
    provider: 'open-meteo',
    exchange: { method: 'GET', url: url.href, body: null, response: body },
    source: 'OBSERVED',
    location: { lat, lon },
    observedAt: new Date(received).toISOString(),
    httpStatus: response.status,
    responseTimeMs: Math.max(0, received - start),
    weatherData: {
      temperatureC: current.temperature_2m,
      relativeHumidityPercent: current.relative_humidity_2m,
      precipitationMm: current.precipitation
    },
    cached: false,
    stale: false
  };
}

// Shared across workers. Only the simulated cache may reuse a live result.
export function createLiveObserver(request = fetch, now = Date.now) {
  let nextCall = 0;
  return async city => {
    if (!locations.has(city)) return { status: 400, data: { error: 'location' } };
    if (now() < nextCall) return { status: 429, data: { error: 'limited' } };
    nextCall = now() + 5000;
    try {
      return { status: 200, data: await measure(city, request, now, 2500) };
    } catch (error) {
      nextCall = now() + 60000;
      return {
        status: 502,
        data: { error: error.name === 'TimeoutError' ? 'timeout' : 'provider', httpStatus: error.httpStatus }
      };
    }
  };
}

export function createObserver(request = fetch, now = Date.now) {
  let cached,
    inflight,
    nextAttempt = 0;
  async function refresh() {
    const start = now();
    nextAttempt = start + 60_000;
    cached = await measure('bilbao', request, now, 3500);
    return cached;
  }
  return async () => {
    const age = cached ? now() - Date.parse(cached.observedAt) : Infinity;
    if (age < 300_000)
      return {
        ...cached,
        cached: true,
        stale: false
      };
    if (inflight) return inflight;
    if (now() < nextAttempt) {
      if (cached)
        return {
          ...cached,
          cached: true,
          stale: true
        };
      throw new Error('Proveedor en espera');
    }
    inflight = refresh()
      .catch(error => {
        if (cached)
          return {
            ...cached,
            cached: true,
            stale: true
          };
        throw error;
      })
      .finally(() => {
        inflight = undefined;
      });
    return inflight;
  };
}
