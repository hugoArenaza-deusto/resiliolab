import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { randomUUID } from 'node:crypto';
const base = 'http://localhost:8080',
  email = 'a@example.test',
  password = process.env.E2E_PASSWORD;
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox']
});
async function client() {
  const ctx = await browser.newContext({
    baseURL: base
  });
  const request = async (method, path, data, code = 200, extra = {}) => {
    const res = await ctx.request.fetch('/api' + path, {
      method,
      data,
      headers: {
        Origin: base,
        'X-ResilioLab': 'spa',
        ...extra
      }
    });
    assert.equal(res.status(), code, method + ' ' + path + ' ' + (await res.text()));
    return code === 204 ? undefined : res.json();
  };
  return {
    ctx,
    request
  };
}
async function ready(request) {
  for (let i = 0; i < 60; i++) {
    try {
      await request('GET', '/health');
      return;
    } catch (error) {
      if (i === 59) throw error;
      await delay(500);
    }
  }
}
async function subscribe(page, id) {
  return page.evaluate(id => new Promise((resolve, reject) => {
    const ws = new WebSocket('ws://' + location.host + '/ws');
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error('timeout WS'));
    }, 6000);
    ws.onopen = () => ws.send(JSON.stringify({
      type: 'subscribe',
      simulationId: id
    }));
    ws.onmessage = e => {
      const frame = JSON.parse(e.data);
      if (frame.type === 'error' || frame.type === 'metric_update') {
        clearTimeout(timer);
        ws.close();
        resolve({
          type: frame.type,
          id: frame.simulationId
        });
      }
    };
    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error('error WS'));
    };
  }), id);
}
try {
  const a = await client();
  await ready(a.request);
  if (process.argv[2] === 'reopened') {
    await a.request('POST', '/auth/login', {
      email,
      password
    });
    const items = await a.request('GET', '/scenarios');
    const original = items.find(s => s.name === 'Original'),
      clone = items.find(s => s.name === 'Copia privada');
    assert.ok(original && clone);
    assert.equal(clone.sourceScenarioId, original.id);
    assert.deepEqual(clone.topology, original.topology);
    await a.request('DELETE', '/scenarios/' + original.id, undefined, 204);
    assert.equal((await a.request('GET', '/scenarios/' + clone.id)).sourceScenarioId, null);
    const savedItems = await a.request('GET', '/experiments');
    const saved = savedItems.find(i => i.name === 'Copia privada');
    const replay = await a.request('GET', '/experiments/' + saved.id + '/replay');
    assert.ok(replay.summary.generated >= replay.metrics.at(-1).metrics.generated);
    assert.ok(replay.metrics.length >= 3);
    assert.ok(replay.events.some(e => e.payload.command === 'PAUSE'));
    assert.equal(replay.initialSnapshot.name, 'Copia privada');
    const originalSaved = savedItems.find(i => i.name === 'Original');
    const originalReplay = await a.request('GET', '/experiments/' + originalSaved.id + '/replay');
    assert.equal(originalReplay.scenarioId, null);
    assert.deepEqual(originalReplay.initialSnapshot.topology, original.topology);
    const page = await a.ctx.newPage();
    await page.goto(base);
    await page.getByRole('button', {name:'Mis experimentos'}).click();
    await page.getByRole('button', {name:'Reproducir'}).first().click();
    await page.getByRole('slider').fill('1');
    await page.getByText('Tiempo simulado · 1 s').waitFor();
    await page.getByLabel('Experimento A').selectOption(originalSaved.id);
    await page.getByLabel('Experimento B').selectOption(saved.id);
    await page.getByRole('button', {name:'Comparar', exact:true}).click();
    await page.getByRole('heading', {name:'Resultados A/B'}).waitFor();
    console.log('T20 · eventos, métricas y resultado persistidos tras reinicio');
    console.log('T03 · original y clon persisten tras reiniciar PostgreSQL y FastAPI');
  } else {
    const p = await a.ctx.newPage();
    await p.addInitScript(() => {
      const NativeWebSocket = window.WebSocket;
      window.WebSocket = class extends NativeWebSocket {
        constructor(...args) {
          super(...args);
          window.lastLabSocket = this;
        }
      };
    });
    await p.goto(base);
    await p.getByRole('button', {
      name: 'Crear una cuenta'
    }).click();
    await p.getByLabel('Correo electrónico').fill(email);
    await p.getByLabel('Contraseña').fill(password);
    await p.getByRole('button', {
      name: 'Registrarme'
    }).click();
    await p.getByRole('button', {
      name: 'Nuevo escenario'
    }).click();
    await p.getByLabel('Nombre', {
      exact: true
    }).fill('Original');
    await p.locator('.react-flow__node').first().waitFor();
    await p.getByLabel('Componente', {exact:true}).selectOption('external');
    await p.getByRole('button', {name:'Añadir nodo'}).click();
    await p.getByLabel('Origen', {exact:true}).selectOption({label:'Weather'});
    await p.getByLabel('Destino', {exact:true}).selectOption({label:'API externa'});
    await p.getByRole('button', {name:'Conectar',exact:true}).click();
    await p.getByRole('button', {
      name: 'Guardar escenario'
    }).click();
    await p.getByRole('heading', {
      name: 'Original'
    }).waitFor();
    const [original] = await a.request('GET', '/scenarios');
    assert.ok(original.topology.edges.some(edge =>
      edge.source === 'service' && original.topology.nodes.some(node =>
        node.id === edge.target && node.kind === 'external')));
    const observation = await a.ctx.request.post('/api/integrations/weather/observe', {
      headers: {Origin: base, 'X-ResilioLab':'spa'}
    });
    if (observation.status() === 503) {
      console.log('T15 pendiente · proveedor no disponible, la demo continúa');
    } else {
      assert.equal(observation.status(), 200);
      const measured = await observation.json();
      assert.equal(measured.source, 'OBSERVED');
      assert.equal(measured.provider, 'open-meteo');
      assert.ok(Number.isFinite(measured.weatherData.temperatureC));
      console.log('T15 · Open-Meteo observado en', measured.observedAt);
    }
    const clone = await a.request('POST', '/scenarios/' + original.id + '/duplicate', undefined, 201);
    await a.request('PATCH', '/scenarios/' + clone.id, {
      name: 'Copia privada'
    });
    const b = await client();
    await b.request('POST', '/auth/register', {
      email: 'b@example.test',
      password
    }, 201);
    assert.deepEqual(await b.request('GET', '/scenarios'), []);
    await b.request('GET', '/scenarios/' + original.id, undefined, 404);
    await b.request('PATCH', '/scenarios/' + original.id, {
      name: 'Privado'
    }, 404);
    await a.request('POST', '/scenarios', {}, 403, {
      Origin: 'http://otro.invalid'
    });
    const invalid = structuredClone(original.topology);
    invalid.edges[0].target = 'inexistente';
    await a.request('PATCH', '/scenarios/' + original.id, {
      topology: invalid
    }, 422);
    await p.getByRole('button', {
      name: 'Simular'
    }).first().click();
    await p.getByRole('button', {
      name: 'Inyectar pico ×4'
    }).click();
    await p.getByRole('button', {
      name: 'Retirar pico'
    }).waitFor();
    await p.getByRole('button', {
      name: 'Limitar a 8 req/s'
    }).click();
    await p.getByRole('button', {
      name: 'Retirar límite'
    }).waitFor();
    await p.getByRole('button', {
      name: 'Pausar'
    }).click();
    await p.getByRole('button', {
      name: 'Un evento'
    }).click();
    await p.getByRole('button', {
      name: 'Reanudar'
    }).click();
    const recovery = p.waitForResponse(r => r.url().endsWith('/snapshot') && r.ok());
    await p.evaluate(() => window.lastLabSocket.close());
    const recovered = await (await recovery).json();
    assert.ok(recovered.sequence > 0);
    const nextFrame = await p.evaluate(() => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Falta la primera métrica tras reconexión')), 6000);
      const socket = window.lastLabSocket;
      function observe(e) {
        const frame = JSON.parse(e.data);
        if (frame.type === 'metric_update') {
          socket.removeEventListener('message', observe);
          clearTimeout(timer);
          resolve(frame);
        }
      }
      socket.addEventListener('message', observe);
    }));
    assert.equal(nextFrame.simulationId, recovered.simulationId);
    assert.ok(nextFrame.sequence > recovered.sequence);
    console.log('T13 · reconexión de WebSocket, snapshot REST y nueva secuencia del mismo run');
    const run = (await a.request('POST', '/simulations', {
      scenarioId: clone.id
    }, 202)).simulationId;
    await b.request('GET', '/simulations/' + run + '/snapshot', undefined, 404);
    const bp = await b.ctx.newPage();
    await bp.goto(base);
    assert.deepEqual(await subscribe(bp, run), {
      type: 'error',
      id: run
    });
    assert.deepEqual(await subscribe(p, run), {
      type: 'metric_update',
      id: run
    });
    const order = {
      commandId: randomUUID(),
      type: 'PAUSE'
    };
    await a.request('POST', '/simulations/' + run + '/commands', order, 202);
    await a.request('POST', '/simulations/' + run + '/commands', order, 202);
    await delay(400);
    const snapshot = await a.request('GET', '/simulations/' + run + '/snapshot');
    assert.equal(snapshot.status, 'PAUSED');
    assert.equal(snapshot.events.filter(f => f.payload.commandId === order.commandId).length, 1);
    const save = () => a.request('POST', '/simulations/' + run + '/save', undefined, 202);
    const [one, two] = await Promise.all([save(), save()]);
    assert.equal(one.experimentId, two.experimentId);
    const path = '/experiments/' + one.experimentId;
    assert.deepEqual(await b.request('GET', '/experiments'), []);
    for (const suffix of ['', '/events', '/metrics', '/replay']) {
      await b.request('GET', path + suffix, undefined, 404);
    }
    await b.request('DELETE', path, undefined, 404);
    await b.request('GET', '/experiments/compare?a=' + one.experimentId + '&b=' + randomUUID(), undefined, 404);
    await a.request('GET', path + '/replay', undefined, 409);
    await a.request('POST', '/simulations/' + run + '/commands', {commandId:randomUUID(), type:'RESUME'}, 202);
    await delay(2400);
    await a.request('POST', '/simulations/' + run + '/commands', {commandId:randomUUID(), type:'STOP'}, 202);
    for (let i = 0; i < 50; i++) {
      if ((await a.request('GET', path)).status === 'FINALIZED') break;
      await delay(100);
    }
    const replay = await a.request('GET', path + '/replay');
    assert.equal(replay.metrics[0].simulationTime, 0);
    assert.ok(replay.metrics.at(-1).sequence > replay.cutSequence);
    assert.ok(replay.events.some(e => e.sequence <= replay.cutSequence));
    assert.ok(replay.events.some(e => e.payload.command === 'STOP'));
    assert.deepEqual(await a.request('GET', path + '/events'), replay.events);
    assert.deepEqual(await a.request('GET', path + '/metrics'), replay.metrics);
    for (const [i, m] of replay.metrics.entries()) assert.equal(m.simulationTime, i);
    const current = await a.request('GET', '/simulations/' + run + '/snapshot');
    assert.equal(current.status, 'STOPPED');
    assert.ok(current.sequence >= snapshot.sequence);
    const foreignOrigin = await a.ctx.request.get('/ws', {headers:{
      Origin:'https://invalid.example', Connection:'Upgrade', Upgrade:'websocket',
      'Sec-WebSocket-Version':'13', 'Sec-WebSocket-Key':'VGhlIHNhbXBsZSBub25jZQ=='
    }});
    assert.equal(foreignOrigin.status(), 403);
    await p.getByRole('button', {name:'Guardar experimento'}).click();
    await p.getByText(/Grabación solicitada/).waitFor();
    await p.getByRole('button', {name:'Finalizar',exact:true}).click();
    for (let i = 0; i < 50; i++) {
      const experiments = await a.request('GET', '/experiments');
      if (experiments.length === 2 && experiments.every(e => e.status === 'FINALIZED')) break;
      await delay(100);
    }
    const finalized = await a.request('GET', '/experiments');
    assert.equal(finalized.filter(e => e.status === 'FINALIZED').length, 2);
    const cookies = await a.ctx.cookies();
    const cookie = cookies.find(c => c.name === 'resiliolab_session');
    assert.ok(cookie.httpOnly && cookie.sameSite === 'Strict');
    await a.request('POST', '/auth/logout', undefined, 204);
    await a.request('GET', '/auth/me', undefined, 401, {
      Cookie: cookie.name + '=' + cookie.value
    });
    console.log('M2/M3 · navegador, comandos, idempotencia, dos cuentas, REST/WS y revocación');
  }
} finally {
  await browser.close();
}
