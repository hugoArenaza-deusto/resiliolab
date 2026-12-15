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
async function validateArchitectures(client) {
  await client.request('POST', '/auth/register', {email: 'guide@example.test', password}, 201);
  const page = await client.ctx.newPage();
  await page.goto(base);
  const cases = [
    ['Fútbol · Marcadores en directo', m => {
      assert.ok(m.nodes.cache.hits > 0 && m.nodes.results.visits < m.completed);
    }],
    ['Comercio · Tienda y almacén', m => {
      assert.ok(m.nodes.shop.visits > 0 && m.nodes.panel.visits > 0);
      assert.ok(m.nodes.stock.visits > m.nodes.shop.visits && m.nodes.db.visits > 0);
    }],
    ['Streaming · Estreno de una serie', m => {
      assert.equal(m.nodes.play.replicaAssignments.length, 2);
      assert.ok(m.nodes.play.replicaAssignments.every(n => n > 0));
      assert.ok(m.queueRejected > 0);
    }],
    ['Reparto · Pedido de comida', m => {
      assert.ok(m.nodes.restaurant.visits >= m.nodes.payment.visits && m.nodes.ledger.visits > 0);
    }],
    ['Soporte · Incidencias prioritarias', m => assert.ok(m.nodes.desk.visits > 0 && m.queueRejected > 0)]
  ];
  await page.getByRole('button', {name:'Estudio', exact:true}).click();
  const nodes = page.locator('.study-map button');
  assert.equal(await nodes.count(),6);
  const targets = [
    ['Gateway','Microservicio','API externa'],
    ['Microservicio','Caché','API externa'],
    ['Base de datos','Caché','API externa'],
    [],
    ['Microservicio','Base de datos','API externa'],
    []
  ];
  const connectionCases = new Set();
  for (const [i,node] of (await nodes.all()).entries()) {
    await node.click();
    assert.equal(await page.locator('.study-copy h2').innerText(),await node.innerText());
    assert.ok(await page.locator('.study-copy h3').innerText());
    assert.deepEqual(await page.locator('.study-target').allInnerTexts(),targets[i]);
    assert.equal(await page.locator('.study-muted').count(),5-targets[i].length);
    assert.equal(await page.locator('.study-map .possible').count(),targets[i].length);
    if (i===1 || i===2) assert.match(await page.locator('.study-player small').innerText(),/otro /);
    const choices = page.locator('.study-destinations button');
    const explanation = page.locator('.study-copy p[aria-live]');
    assert.equal(await choices.count(),[3,4,4,0,3,0][i]);
    if (i===0) assert.match(await explanation.innerText(),/Open-Meteo/);
    for (const choice of await choices.all()) {
      await choice.click();
      assert.equal(await choice.getAttribute('aria-pressed'),'true');
      assert.equal(await node.getAttribute('aria-pressed'),'true');
      const example = await explanation.innerText();
      assert.ok(example.trim());
      connectionCases.add(example);
    }
  }
  assert.equal(connectionCases.size,14);
  console.log('UI-33 · catorce ejemplos de conexión y origen estable');
  await page.getByLabel('Ejemplo de petición').selectOption('hit');
  await page.getByRole('button',{name:'Seguir petición'}).click();
  await page.getByText(/La caché ya tiene la respuesta/).waitFor();
  assert.equal(await page.locator('.study-copy h2').innerText(), 'Caché');
  assert.equal(await page.locator('.study-target, .study-muted, .possible').count(),0);
  assert.equal(await page.locator('.study-map .used').count(),3);
  console.log('UI-32 · destinos por tipo y recorrido independiente');
  console.log('UI-29 · seis nodos y recorrido de acierto en caché');
  await page.getByRole('button', {name:'Rutas y enlaces',exact:true}).click();
  const routing = page.getByLabel('Reparto del gateway');
  const sendStudy = async result => {
    await page.getByRole('button', {name:'Enviar petición',exact:true}).click();
    await page.locator('.study-player [aria-live]').filter({hasText:result}).waitFor();
  };
  await sendStudy('llegó a A');
  await sendStudy('llegó a B');
  await routing.selectOption('LEAST_CONNECTIONS');
  await sendStudy('llegó a B');
  await routing.selectOption('WEIGHTED');
  await sendStudy(/llegó a [AB]/);
  await routing.selectOption('BY_KEY');
  await sendStudy('llegó a A');
  const viewport = page.viewportSize();
  await page.setViewportSize({width:390,height:844});
  await page.getByLabel('Clave de petición').selectOption('catalogo');
  await sendStudy('llegó a B');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('slider',{name:/Pérdida/}).press('End');
  await sendStudy('Pérdida en el enlace hacia B');
  await page.getByRole('slider',{name:/Latencia de ida/}).fill('3000');
  await sendStudy('Se agotaron los 3 segundos');
  assert.equal(await page.locator('.route-map .received').count(),0);
  await page.setViewportSize(viewport);
  console.log('UI-31 · cuatro políticas, reserva, pérdida y vencimiento a 390 px');
  await page.getByRole('button', {name:'Practicar en la guía de arquitecturas'}).click();
  const practices = page.locator('.guide article');
  assert.equal(await practices.count(), 12);
  assert.equal(await practices.locator('.topology-preview').count(), 12);
  await page.getByRole('button', {name:'Open-Meteo en tiempo real', exact:true}).click();
  assert.equal(await practices.count(), 2);
  await page.getByRole('button', {name:'Todas', exact:true}).click();
  assert.equal(await practices.count(), 12);
  assert.ok(await practices.nth(1).evaluate(el => el.offsetTop === el.previousElementSibling.offsetTop));
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({width:1440,height:900});
  console.log('UI-23 · galería, filtros, doce topologías y móvil');
  for (const practice of await practices.all()) {
    const expand = practice.getByRole('button',{name:/Ver recorrido/});
    const height = await practice.evaluate(el => el.offsetHeight);
    await expand.click();
    const tour = page.getByRole('dialog');
    await tour.waitFor();
    assert.equal(await practice.evaluate(el => el.offsetHeight),height);
    const nodes = tour.locator('li');
    assert.equal(await nodes.count(),await tour.locator('.preview-node text').count());
    assert.ok(await nodes.count() >= 3);
    for (const node of await nodes.all()) {
      assert.ok(await node.locator('p').innerText());
      assert.ok(await node.locator('small').innerText());
    }
    await page.keyboard.press('Escape');
    await tour.waitFor({state:'hidden'});
    assert.ok(await expand.evaluate(el=>el===document.activeElement));
  }
  await page.setViewportSize({width:390,height:844});
  await practices.first().getByRole('button',{name:/Ver recorrido/}).click();
  assert.ok(await page.locator('.lesson-tour').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.getByRole('button',{name:'Cerrar recorrido'}).click();
  await page.setViewportSize({width:1440,height:900});
  console.log('UI-26 · doce recorridos ampliados, foco, Escape y móvil');
  const helpCounts = new Map([
    ['fans', 5], ['scores', 7], ['cache', 7], ['results', 5], ['entry', 6], ['restaurant', 6]
  ]);
  for (const [name, verify] of cases) {
    await page.getByRole('button', {name:'Guía de arquitecturas'}).click();
    await page.getByRole('button', {name:'Abrir ' + name + ' en el editor'}).click();
    assert.equal(await page.getByLabel('Nombre', {exact:true}).inputValue(), name);
    await page.locator('.editor .react-flow__node').first().waitFor();
    for (const [id, count] of helpCounts) {
      const component = page.locator('.editor .react-flow__node[data-id="' + id + '"]');
      if (!await component.count()) continue;
      await component.click();
      const inspector = page.locator('.editor .inspector');
      await inspector.locator('.node-purpose summary').click();
      assert.ok(await inspector.locator('.node-purpose p').isVisible());
      const fields = inspector.locator('.node-field');
      assert.equal(await fields.count(), count);
      for (const field of await fields.all()) {
        const input = field.locator('input,select');
        const value = await input.inputValue();
        const toggle = field.getByRole('button', {name:/Ayuda sobre/});
        await toggle.click();
        assert.ok(await field.locator('.field-help').isVisible());
        await toggle.click();
        assert.equal(await input.inputValue(), value);
      }
      helpCounts.delete(id);
    }
    const created = page.waitForResponse(r => r.url().endsWith('/api/simulations') && r.status() === 202);
    await page.getByRole('button', {name:'Guardar y simular'}).click();
    const {simulationId} = await (await created).json();
    const canvas = page.locator('.live-grid .canvas');
    await canvas.locator('.react-flow__edge').first().waitFor({state:'attached'});
    await canvas.evaluate(graph => {
      const expected = graph.querySelectorAll('.react-flow__node').length;
      const observer = new MutationObserver(() => {
        const nodes = graph.querySelectorAll('.react-flow__node');
        if (nodes.length !== expected || [...nodes].some(node => node.style.visibility === 'hidden')) {
          graph.dataset.nodesDisappeared = 'true';
          observer.disconnect();
        }
      });
      observer.observe(graph, {subtree: true, childList: true, attributes: true, attributeFilter: ['style']});
    });
    await page.getByLabel('Velocidad').selectOption('4');
    await page.locator('.status-chip').filter({hasText:'Completada'}).waitFor({timeout:45000});
    const snapshot = await client.request('GET', '/simulations/' + simulationId + '/snapshot');
    assert.equal(await canvas.getAttribute('data-nodes-disappeared'), null, name);
    assert.ok(snapshot.payload.metrics.completed > 0);
    verify(snapshot.payload.metrics);
    const packet = await client.request('GET', '/simulations/' + simulationId + '/packets/1');
    assert.ok(packet.hops.length >= 2);
    if (name.startsWith('Fútbol')) {
      await page.getByRole('button', {name:'Guardar experimento', exact:true}).click();
      await page.getByRole('button', {name:'Experimento guardado'}).waitFor();
      const saved = (await client.request('GET', '/experiments')).find(item => item.simulationId === simulationId);
      const replay = await client.request('GET', '/experiments/' + saved.id + '/replay');
      assert.equal(replay.metrics[0].simulationTime, 0);
      assert.equal(replay.metrics.at(-1).simulationTime, snapshot.simulationTime);
      assert.deepEqual(replay.summary, snapshot.payload.metrics);
      await page.getByRole('button', {name:'Volver a simular'}).click();
      await page.getByRole('button', {name:'Finalizar', exact:true}).click();
      await page.locator('.status-chip[data-state=STOPPED]').waitFor();
      await page.getByRole('button', {name:'Guardar experimento', exact:true}).click();
      await page.getByRole('button', {name:'Experimento guardado'}).waitFor();
      const stopped = (await client.request('GET', '/experiments')).find(item => item.finishReason === 'STOPPED');
      assert.ok(stopped && stopped.id !== saved.id);
      const repeated = await client.request('POST', '/simulations/' + stopped.simulationId + '/save', undefined, 202);
      assert.equal(repeated.experimentId, stopped.id);
      console.log('UI-20 · guardado tras completar y finalizar, replay y reintento sin duplicados');
    }
    if (name.startsWith('Comercio')) {
      await page.getByRole('button', {name:'Guardar experimento', exact:true}).click();
      await page.getByRole('button', {name:'Experimento guardado'}).waitFor();
      await page.getByRole('button', {name:'Comparar laboratorios'}).click();
      const picker = page.locator('.comparison-picker');
      await picker.getByRole('checkbox').nth(2).waitFor();
      const boxes = picker.getByRole('checkbox');
      await boxes.nth(0).check();
      await boxes.nth(1).check();
      assert.ok(await boxes.nth(2).isDisabled());
      await picker.getByRole('button',{name:'Quitar experimento B'}).click();
      await boxes.nth(2).check();
      assert.ok(await boxes.nth(1).isDisabled());
      await page.getByRole('button', {name:'Comparar', exact:true}).click();
      await page.locator('.compare-rows article').nth(1).waitFor();
      assert.equal(await page.locator('.compare-rows article').count(), 2);
      await page.getByLabel('Experimento de referencia').selectOption('1');
      assert.match(await page.locator('.reference h3').innerText(), /^B ·/);
      const clock = page.getByLabel('Tiempo de ambas reproducciones');
      await page.getByRole('button',{name:'Pausar',exact:true}).click();
      const paused = await clock.inputValue();
      await page.waitForTimeout(250);
      assert.equal(await clock.inputValue(), paused);
      await page.getByRole('button',{name:'Al inicio',exact:true}).click();
      assert.equal(await clock.inputValue(), '0');
      await page.getByLabel('Velocidad de reproducción').selectOption('4');
      await page.getByRole('button',{name:'Continuar',exact:true}).click();
      await page.waitForFunction(()=> Number(document.querySelector('.clock-bar input').value)>1);
      await page.getByRole('button',{name:'Pausar',exact:true}).click();
      assert.equal(await page.locator('.lane .topology-preview').count(), 2);
      assert.ok(await page.locator('.lane').nth(1).evaluate(el => el.offsetTop === el.previousElementSibling.offsetTop));
      await clock.press('End');
      assert.equal(await page.locator('.lane-heading').getByText(/Finalizado/).count(),2);
      await page.getByRole('button', {name:'Tiempo de respuesta'}).click();
      await page.getByRole('img', {name:'Latencia p95 en milisegundos'}).waitFor();
      const groups = page.locator('.compare-changes details');
      assert.ok(await groups.count() >= 2);
      assert.equal(await page.locator('.compare-changes details[open]').count(),0);
      for (const group of await groups.all()) {
        await group.locator('summary').click();
        assert.equal(await page.locator('.compare-changes details[open]').count(),1);
      }
      console.log('UI-25 · diferencias agrupadas y una sola sección abierta');
      await page.setViewportSize({width:390,height:844});
      await page.waitForFunction(() => {
        const chart = document.querySelector('.comparison canvas');
        return chart && chart.clientWidth <= chart.parentElement.parentElement.clientWidth;
      });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.getByRole('button', {name:'Cambiar selección'}).click();
      assert.equal(await picker.locator('input:checked').count(), 2);
      await page.setViewportSize({width:1440,height:900});
      console.log('UI-24 · máximo dos, reproducción, pausa, velocidad, referencia y móvil');
    }
    console.log('UI-12 ·', name, '·', snapshot.payload.metrics.completed, 'completadas');
  }
  assert.equal(helpCounts.size, 0);
  assert.equal((await client.request('GET', '/scenarios')).length, cases.length);
  await page.getByRole('button', {name:'Guía de arquitecturas'}).click();
  await page.getByRole('button',{name:'Abrir Tienda · Rutas por clave en el editor'}).click();
  await page.locator('.node-index button').filter({hasText:'Entrada → Pagos'}).click();
  await page.getByLabel('Probabilidad de fallo (%)',{exact:true}).fill('100');
  await page.getByLabel('Duración (s)',{exact:true}).fill('5');
  const routed = page.waitForResponse(r=>r.url().endsWith('/api/simulations') && r.status()===202);
  await page.getByRole('button',{name:'Guardar y simular'}).click();
  const run = (await (await routed).json()).simulationId;
  await page.locator('.status-chip').filter({hasText:'Completada'}).waitFor();
  await page.getByRole('button',{name:'Enlaces',exact:true}).click();
  await page.locator('.link-stats .link-loss').first().waitFor();
  const stats=(await client.request('GET','/simulations/'+run+'/snapshot')).payload.metrics;
  assert.ok(stats.links['entry-pay'].failed > 0 && stats.completed > 0);
  assert.equal(stats.links['entry-pay'].failed,stats.linkFailed);
  const payment=await client.request('GET','/simulations/'+run+'/packets/3');
  assert.equal(payment.state,'linkFailed');
  assert.equal(payment.transfers.at(-1).target,'pay');
  assert.equal(payment.node,'entry');
  console.log('NET-01 · rutas por clave, pérdida total de pagos y catálogo disponible');
  await page.getByRole('button', {name:'Guía de arquitecturas'}).click();
  await page.getByRole('button', {name:'Abrir Tiempo bajo demanda en el editor'}).click();
  await page.locator('.react-flow__node[data-id="provider"]').click();
  assert.equal(await page.getByRole('combobox', {name:'Modo de API', exact:true}).inputValue(), 'OPEN_METEO');
  await page.locator('.react-flow__node[data-id="clients"]').click();
  await page.getByRole('combobox', {name:'Patrón de generación', exact:true}).selectOption('PERIODIC');
  await page.getByLabel('Intervalo (s)', {exact:true}).fill('4');
  await page.getByLabel('Duración (s)', {exact:true}).fill('7');
  const started = page.waitForResponse(r => r.url().endsWith('/api/simulations') && r.status() === 202);
  await page.getByRole('button', {name:'Guardar y simular'}).click();
  const {simulationId} = await (await started).json();
  const path = '/simulations/' + simulationId;
  await page.locator('.status-chip[data-state=RUNNING]').waitFor();
  await page.getByRole('button', {name:'Paquetes', exact:true}).click();
  assert.ok(await page.getByLabel('Velocidad').isDisabled());
  await client.request('POST', path + '/commands', {commandId:randomUUID(), type:'SPEED', payload:{speed:4}}, 409);
  const saved = await client.request('POST', path + '/save', undefined, 202);
  await page.locator('.status-chip').filter({hasText:'Completada'}).waitFor();
  const first = await client.request('GET', path + '/packets/1');
  const second = await client.request('GET', path + '/packets/2');
  assert.equal(first.started, 0);
  assert.equal(second.started, 4);
  assert.deepEqual(first.hops, ['clients','gateway','weather','cache','provider']);
  const result = first.payload.weather[0];
  if (result.error) {
    assert.ok(['timeout','provider'].includes(result.error));
    console.log('Open-Meteo pendiente ·', result.error);
  } else {
    assert.equal(result.httpStatus, 200);
    assert.equal(second.payload.weather[0].cacheId, 'cache');
    assert.equal(second.node, 'cache');
    await page.getByText('Consulta real a Open-Meteo', {exact:true}).waitFor();
    await page.getByRole('button', {name:'Siguiente', exact:true}).click();
    await page.getByText(/Respuesta reutilizada por Tiempo reciente/).waitFor();
    for (let attempt = 0; attempt < 50; attempt++) {
      if ((await client.request('GET', '/experiments/' + saved.experimentId)).status === 'FINALIZED') break;
      await delay(100);
    }
    const replay = await client.request('GET', '/experiments/' + saved.experimentId + '/replay');
    assert.equal(replay.observations.length, 1);
    assert.deepEqual(replay.observations[0].exchange.response, result.exchange.response);
    console.log('Meteo · GET real, caché del grafo y replay verificados');
  }

}
try {
  const a = await client();
  await ready(a.request);
  if (process.argv[2] === 'architectures') {
    await validateArchitectures(a);
  } else if (process.argv[2] === 'reopened') {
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
    await page.getByLabel('Buscar experimento').fill('Copia privada');
    await page.locator('.record-plot svg').waitFor();
    assert.equal(await page.locator('.record-list button').count(),1);
    console.log('UI-28 · búsqueda y gráfica de la grabación');
    await page.locator('article').filter({hasText:'Copia privada'}).getByRole('button', {name:'Reproducir'}).click();
    await page.getByText('Se completaron ' + replay.summary.completed + ' de ' + replay.summary.generated + ' solicitudes', {exact:true}).waitFor();
    await page.getByRole('button', {name:'Desde el inicio'}).click();
    await page.getByRole('button', {name:'Pausar', exact:true}).click();
    await page.getByRole('slider').fill('1');
    await page.getByText('Tiempo simulado · 1 s').waitFor();
    await page.getByRole('button', {name:'Tiempo de respuesta'}).click();
    await page.getByRole('img', {name:'Latencia p95 en milisegundos'}).waitFor();
    await page.getByRole('button', {name:/ s Pausa$/}).first().click();
    assert.equal(await page.getByRole('slider').inputValue(), String(replay.metrics.findIndex(m => m.simulationTime >= replay.events.find(e => e.payload.command === 'PAUSE').simulationTime)));
    await page.locator('.playback summary').first().click();
    await page.getByText('Visitas acumuladas').waitFor();
    assert.doesNotMatch(await page.locator('.playback ol').innerText(), /COMMAND_|INJECT_CRISIS|APPLY_DEFENSE/);
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({width:1280,height:800});
    await page.getByRole('button', {name:'← Mis experimentos'}).click();
    console.log('UI-21 · resumen, navegación temporal, eventos, nodos y ancho móvil');
    await page.getByRole('button', {name:'Comparar laboratorios'}).click();
    for (const id of [originalSaved.id, saved.id]) await page.locator('input[value="' + id + '"]').check();
    await page.getByRole('button', {name:'Comparar', exact:true}).click();
    await page.getByRole('heading', {name:'Resultados de la comparación'}).waitFor();
    const period = page.getByLabel('Periodo que se compara');
    await period.selectOption('common');
    await page.getByLabel('Tiempo de ambas reproducciones').press('End');
    const shared = Math.min(originalReplay.metrics.at(-1).simulationTime, replay.metrics.at(-1).simulationTime);
    for (const [i, result] of [originalReplay, replay].entries()) {
      const sample = result.metrics.find(m => m.simulationTime === shared).metrics;
      assert.match(await page.locator('.lane-results').nth(i).innerText(), new RegExp(sample.completed + ' de ' + sample.generated));
      assert.match(await page.locator('.compare-rows article').nth(i).innerText(), new RegExp(sample.completed + ' de ' + sample.generated + ' completadas'));
    }
    await period.selectOption('full');
    console.log('UI-22 · comparación de dos experimentos en el mismo intervalo');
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
    await p.getByRole('button',{name:/Lienzo en blanco/}).click();
    await p.locator('.blank-hint').waitFor();
    await p.getByRole('button',{name:'Generador',exact:true}).click();
    await p.locator('.react-flow__node').first().waitFor();
    const canvasNodes = p.locator('.editor .react-flow__node');
    for (const name of ['Gateway','Microservicio','Base de datos','API externa']) {
      await p.locator('.palette').getByRole('button',{name,exact:true}).click();
    }
    await canvasNodes.first().click();
    const available = p.locator('.link-available span');
    assert.deepEqual(await available.allInnerTexts(), ['Gateway','Microservicio','API externa']);
    assert.equal(await p.locator('.palette .compatible-kind').count(),3);
    assert.equal(await p.locator('#editor-destino option').count(),4);
    await p.getByRole('button',{name:'Conectar a Gateway',exact:true}).click();
    await p.getByText('Conexión añadida').waitFor();
    assert.deepEqual(await available.allInnerTexts(),['Microservicio','API externa']);
    assert.equal(await p.locator('.link-origin span').innerText(),'Generador');
    await canvasNodes.nth(1).click();
    assert.equal(await p.locator('.react-flow__edge').count(),1);
    assert.deepEqual(await available.allInnerTexts(),['Microservicio','API externa']);
    await canvasNodes.nth(3).click();
    assert.equal(await available.count(),0);
    assert.ok(await p.locator('#editor-destino').isDisabled());
    await p.getByText('Este nodo solo recibe conexiones.').waitFor();
    console.log('UI-34 · selección, destinos válidos, conexión rápida y duplicados');
    await p.getByRole('button',{name:'Nuevo escenario',exact:true}).click();
    await p.getByRole('button',{name:/Plantilla meteorológica/}).click();
    await p.locator('.react-flow__node[data-id="service"]').waitFor();
    console.log('UI-30 · lienzo en blanco, primer nodo y plantilla');
    await p.getByLabel('Nombre', {
      exact: true
    }).fill('Original');
    await p.locator('.react-flow__node').first().waitFor();
    const pane = p.locator('.editor .react-flow__pane');
    await p.getByRole('button', {name:'API externa'}).dragTo(pane, {
      sourcePosition: {x: 10, y: 10}, targetPosition: {x: 60, y: 60}
    });
    const weather = p.locator('.react-flow__node[data-id="service"]');
    const actions = p.getByRole('group', {name:'Acciones del nodo'});
    const startLink = async () => {
      await weather.click({button:'right'});
      await actions.getByRole('button', {name:'Conectar'}).click();
      assert.equal(await p.locator('.link-target').count(), 1);
      assert.equal(await p.locator('.link-target').innerText(), 'API externa');
    };
    await startLink();
    await p.keyboard.press('Escape');
    await p.locator('.link-prompt').waitFor({state:'hidden'});
    await startLink();
    await p.locator('.link-target').click();
    await p.getByText('Conexión añadida').waitFor();
    await weather.click({button:'right'});
    assert.ok(await actions.getByRole('button', {name:'Conectar'}).isDisabled());
    await p.keyboard.press('Escape');
    await p.locator('.react-flow__node').filter({hasText:'API externa'}).click({button:'right'});
    await actions.getByRole('button', {name:'Quitar nodo'}).click();
    assert.equal(await p.locator('.react-flow__node').count(), 4);
    await p.getByRole('button', {name:'API externa', exact:true}).click();
    await p.getByLabel('Origen', {exact:true}).selectOption({label:'Weather'});
    await p.getByLabel('Destino', {exact:true}).selectOption({label:'API externa'});
    await p.getByRole('button', {name:'Conectar',exact:true}).click();
    await p.getByRole('button', {
      name: 'Guardar escenario'
    }).click();
    await p.getByRole('heading', {
      name: 'Original'
    }).waitFor();
    await p.getByRole('button',{name:'Lista',exact:true}).click();
    await p.getByLabel('Buscar escenario').fill('sin resultados');
    assert.equal(await p.locator('.shelf article').count(),0);
    await p.getByLabel('Buscar escenario').fill('original');
    await p.getByRole('button',{name:'Galería',exact:true}).click();
    assert.equal(await p.locator('.shelf .topology-preview').count(),1);
    await p.locator('.scenario-tools summary').click();
    assert.ok(await p.getByRole('button',{name:'Duplicar'}).isVisible());
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('.scenario-tools details[open]').count(),0);
    console.log('UI-27 · galería, búsqueda, lista y menú');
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
    await p.locator('.live-grid .react-flow__node[data-id="service"]').click();
    await p.getByRole('button', {name:'Añadir réplica'}).click();
    await p.getByText(/2 réplicas/).waitFor();
    await p.getByRole('button', {name:'Paquetes', exact:true}).click();
    await p.locator('.packet-detail').waitFor();
    await p.getByRole('button', {name:'Eventos', exact:true}).click();
    await p.getByText(/Escalado · Weather/).waitFor();
    await p.getByRole('button', {name:'Métricas', exact:true}).click();
    await p.getByRole('button', {name:'← Tráfico global'}).click();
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
