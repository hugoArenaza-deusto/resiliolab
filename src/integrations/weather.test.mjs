import test from 'node:test';
import assert from 'node:assert/strict';
import { createObserver, createLiveObserver } from './weather.mjs';
function sample() {
  return Response.json({
    current: {
      temperature_2m: 18,
      relative_humidity_2m: 70,
      precipitation: 0
    }
  });
}
test('deduplica, normaliza y conserva procedencia y hora si cae el proveedor', async () => {
  let clock = 0,
    calls = 0;
  const observe = createObserver(
    async (url, opts) => {
      calls++;
      assert.equal(new URL(url).origin, 'https://api.open-meteo.com');
      assert.equal(opts.redirect, 'error');
      assert.ok(opts.signal);
      clock += 24;
      if (calls > 1) throw new Error('timeout');
      return sample();
    },
    () => clock
  );
  const [a, b] = await Promise.all([observe(), observe()]);
  assert.deepEqual(a, b);
  assert.equal(a.exchange.method, 'GET');
  assert.equal(a.exchange.body, null);
  assert.equal(new URL(a.exchange.url).searchParams.get('latitude'), '43.26');
  assert.deepEqual(a.exchange.response, await sample().json());
  assert.equal(a.responseTimeMs, 24);
  assert.equal(a.source, 'OBSERVED');
  assert.equal(a.weatherData.temperatureC, 18);
  assert.equal((await observe()).cached, true);
  assert.equal(calls, 1);
  clock += 300001;
  const stale = await observe();
  assert.ok(stale.stale);
  assert.equal(stale.observedAt, a.observedAt);
  await observe();
  assert.equal(calls, 2);
});
test('un resultado incompleto activa la espera y no produce métricas', async () => {
  let calls = 0;
  const observe = createObserver(
    async () => {
      calls++;
      return Response.json({
        current: {}
      });
    },
    () => 100
  );
  await assert.rejects(observe());
  await assert.rejects(observe());
  assert.equal(calls, 1);
});
test('las consultas reales validan la ubicación, limitan salidas y renuevan los datos', async () => {
  let clock = 0;
  const calls = [];
  const live = createLiveObserver(
    async url => {
      calls.push(url);
      return sample();
    },
    () => clock
  );
  assert.equal((await live('other')).status, 400);
  assert.equal((await live('madrid')).data.location.lat, 40.42);
  assert.equal((await live('bilbao')).status, 429);
  clock += 5001;
  assert.equal((await live('madrid')).data.cached, false);
  assert.equal(calls.length, 2);
});
