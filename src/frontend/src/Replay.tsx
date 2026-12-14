import { useEffect, useMemo, useState } from 'react';
import { HistoryChart } from './HistoryChart';
import type { Metrics } from './Live';
import type { Scenario } from './editorStore';

type Sample = {simulationTime: number; metrics: Metrics};
type Event = {sequence: number; simulationTime: number; type: string;
  payload: {command?: string; parameters?: Record<string, unknown>; scheduled?: boolean; status?: string}};
export type Result = {id: string; name: string; seed: number; savedAt: string; finishReason: string;
  initialSnapshot: Scenario; summary: Metrics; metrics: Sample[]; events: Event[];
  observations?: {observedAt: string; responseTimeMs: number; httpStatus: number; cached: boolean}[]};

const reasons = [
  ['rateLimited', 'bloqueadas en la entrada por el límite de tráfico o la protección del proveedor'],
  ['queueRejected', 'rechazadas porque la cola estaba llena'],
  ['timedOut', 'sin respuesta dentro del plazo de 3 segundos'],
  ['componentFailed', 'fallidas por un problema en un componente'],
  ['circuitOpen', 'bloqueadas por el circuito de protección de una dependencia']
] as const;

const interventions: Record<string, [string, string]> = {
  TRAFFIC_SPIKE: ['Comenzó el pico de tráfico', 'Terminó el pico de tráfico'],
  ABUSIVE_TRAFFIC: ['Comenzó el tráfico abusivo', 'Terminó el tráfico abusivo'],
  COMPONENT_FAILURE: ['Caída del nodo', 'Recuperación del nodo'],
  DEPENDENCY_DEGRADATION: ['Se añadió retraso', 'Se retiró el retraso'],
  RATE_LIMIT: ['Se limitó la entrada de peticiones', 'Se retiró el límite de entrada'],
  CIRCUIT_BREAKER: ['Se activó la protección ante fallos', 'Se desactivó la protección ante fallos'],
  CACHING: ['Se activó la caché', 'Se desactivó la caché'],
  SCALING: ['Se añadió una réplica', 'Se retiró una réplica']
};

function describe(event: Event, scenario: Scenario) {
  const {command, parameters: p, scheduled, status} = event.payload;
  const target = scenario.topology.nodes.find(n => n.id === p?.nodeId);
  const action = interventions[String(p?.crisis ?? p?.defense)];
  if (event.type === 'COMMAND_REJECTED') return 'La orden no se pudo aplicar';
  if (action) return action[p?.enabled ? 0 : 1] + (target ? ' · ' + target.label : '') + (scheduled ? ' (programado)' : '');
  const labels: Record<string, string> = {
    PAUSE: 'Pausa', RESUME: 'Se reanudó la simulación', STOP: 'Fin manual', STEP: 'Avance de un evento',
    SPEED: 'Velocidad de simulación ×' + p?.speed, OPEN_METEO: 'Respuesta de Open-Meteo',
    RUNNING: 'Inicio de la simulación', COMPLETED: 'Fin del tiempo previsto', STOPPED: 'Simulación detenida'
  };
  return labels[command ?? status ?? ''] ?? 'Cambio de estado';
}

const seconds = (t: number) => t.toLocaleString('es-ES', {maximumFractionDigits: 2}) + ' s';

export function Replay({run, back}: {run: Result; back: () => void}) {
  const series = useMemo(() => {
    const end = Math.max(run.events.at(-1)?.simulationTime ?? 0, run.metrics.at(-1)?.simulationTime ?? 0);
    // A manual stop can fall between samples. At an equal timestamp the final result takes precedence.
    return [{name: run.name, metrics: [...run.metrics.filter(s => s.simulationTime < end),
      {simulationTime: end, metrics: run.summary}]}];
  }, [run]);
  const samples = series[0].metrics;
  const last = samples.length - 1;
  const [index, setIndex] = useState(last);
  const [playing, play] = useState(false);
  const [metric, choose] = useState<'throughput' | 'p95Ms'>('throughput');
  const {simulationTime: time, metrics: m} = samples[index];
  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => {
    if (!playing) return;
    if (index === last) { play(false); return; }
    const timer = setTimeout(() => setIndex(index + 1), (samples[index + 1].simulationTime - time) * 1000);
    return () => clearTimeout(timer);
  }, [playing, index, last, samples, time]);
  function seek(i: number) { play(false); setIndex(i); }

  const total = run.summary;
  const losses = reasons.filter(([key]) => total[key] > 0).sort(([a],[b]) => total[b] - total[a]);
  const lost = losses.reduce((sum, [key]) => sum + total[key], 0);
  const pending = total.generated - total.completed - lost;
  const peak = samples.reduce((best, s, i) => s.metrics.queueLength > samples[best].metrics.queueLength ? i : best, 0);
  const peakQueue = samples[peak].metrics.queueLength;
  const nodes = run.initialSnapshot.topology.nodes.filter(n => m.nodes?.[n.id]);
  const waiting = nodes.filter(n => m.nodes[n.id].queued > 0).sort((a,b) => m.nodes[b.id].queued - m.nodes[a.id].queued);
  const endLabel = run.finishReason === 'COMPLETED' ? 'Duración prevista alcanzada' :
    run.finishReason === 'CLIENT_DISCONNECTED' ? 'Fin por desconexión' : 'Fin manual';

  return <section className="workspace playback">
    <button onClick={back}>← Mis experimentos</button>
    <h1>{run.name}</h1>
    <small>{new Date(run.savedAt).toLocaleString('es-ES')} · {endLabel} · {seconds(samples[last].simulationTime)} simulados · Semilla {run.seed}</small>
    <div className="outcome">
      <h2>Resultado final</h2>
      <strong>{total.generated ? `Se completaron ${total.completed} de ${total.generated} solicitudes` : 'No se generaron solicitudes'}</strong>
      {total.generated > 0 && <>
        <div className="distribution" aria-hidden="true">
          <span style={{flex: total.completed}}/><span style={{flex: lost}}/><span style={{flex: pending}}/>
        </div>
        <div className="breakdown"><span>{total.completed} completadas ({(total.completed / total.generated).toLocaleString('es-ES', {style:'percent',maximumFractionDigits:1})})</span>
          <span>{lost} fallidas o rechazadas</span><span>{pending} en curso al finalizar</span></div>
        {lost > 0 && <ul>{losses.map(([key, text]) => <li key={key}><b>{total[key]}</b> {text}</li>)}</ul>}
        {pending > 0 && <small>Las solicitudes en curso seguían esperando o procesándose cuando terminó la ejecución.</small>}
      </>}
    </div>
    <div className="heading"><h2>Explorar la ejecución</h2>
      {peakQueue > 0 && <button onClick={() => seek(peak)}>Mayor cola observada · {peakQueue} en espera a los {seconds(samples[peak].simulationTime)}</button>}
    </div>
    <div className="transport">
      <button className="primary" disabled={!last} onClick={() => { if (index === last) setIndex(0); play(!playing); }}>
        {playing ? 'Pausar' : index === last ? 'Desde el inicio' : 'Continuar'}</button>
      <label>Tiempo simulado · {seconds(time)}
        <input type="range" min="0" max={last} value={index} aria-valuetext={seconds(time)} onChange={e => seek(+e.target.value)}/>
      </label>
      <button onClick={() => seek(last)} disabled={index === last}>Ir al final</button>
    </div>
    <div className="replay-grid">
      <figure>
        <figcaption>La línea vertical marca el instante seleccionado.</figcaption>
        <div className="actions">
          <button aria-pressed={metric === 'throughput'} onClick={() => choose('throughput')}>Completadas por segundo</button>
          <button aria-pressed={metric === 'p95Ms'} onClick={() => choose('p95Ms')}>Tiempo de respuesta</button>
        </div>
        <HistoryChart runs={series} metric={metric} time={time}/>
      </figure>
      <aside>
        <h2>A los {seconds(time)}</h2>
        <p>Hasta aquí se completaron <b>{m.completed} de {m.generated}</b> solicitudes.</p>
        <p>En el último segundo se completaron <b>{m.throughput}</b>.</p>
        <p>{m.p95Ms == null ? 'Sin respuestas para calcular la latencia en ese intervalo.' :
          <>Al menos el 95 % de esas respuestas tardó <b>{m.p95Ms.toLocaleString('es-ES',{maximumFractionDigits:2})} ms</b> o menos. Ese umbral se llama p95.</>}</p>
        <p>{waiting.length ? <>En cola · <b>{m.queueLength}</b>. El nodo con más solicitudes en espera es <b>{waiting[0].label}</b> ({m.nodes[waiting[0].id].queued}).</> : 'No hay solicitudes en cola.'}</p>
      </aside>
    </div>
    {nodes.length > 0 && <details><summary>Actividad de cada nodo a los {seconds(time)}</summary>
      <div className="table-scroll"><table><thead><tr><th>Nodo</th><th>Estado</th><th>Procesando</th><th>En cola</th><th>Visitas acumuladas</th></tr></thead>
      <tbody>{nodes.map(n => {
        const node = m.nodes[n.id];
        return <tr key={n.id}><th>{n.label}</th><td data-label="Estado">{node.down ? 'Caído' : node.degraded ? 'Con retraso' : 'Disponible'}</td>
          <td data-label="Procesando">{node.active}</td><td data-label="En cola">{node.queued}</td><td data-label="Visitas acumuladas">{node.visits}</td></tr>;
      })}</tbody></table></div></details>}
    <h2>Cronología de eventos</h2>
    <small>Elige un evento para ver la primera muestra guardada a partir de ese momento.</small>
    <ol>{run.events.map(e => <li key={e.sequence}>
      <button onClick={() => seek(samples.findIndex(s => s.simulationTime >= e.simulationTime))}>
        <b>{seconds(e.simulationTime)}</b> {describe(e, run.initialSnapshot)}</button>
    </li>)}</ol>
    {!!run.observations?.length && <details><summary>Consultas de Open-Meteo · {run.observations.length}</summary>
      {run.observations.map((o,i) => <p key={i}>{new Date(o.observedAt).toLocaleString('es-ES')} · {o.cached ? 'En caché' : 'Consulta al proveedor'} · HTTP {o.httpStatus} · {o.responseTimeMs} ms</p>)}
    </details>}
  </section>;
}
