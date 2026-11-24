import { useEffect, useState } from 'react';
import { api } from './api';
type Metrics = {
  generated: number;
  admitted: number;
  completed: number;
  rateLimited: number;
  queueRejected: number;
  timedOut: number;
  queueLength: number;
  p95Ms: number | null;
  avgMs: number | null;
  throughput: number;
  abusiveTraffic: boolean;
  componentFailed: number;
  circuitOpen: number;
  nodes: Record<string, {kind: string; down: boolean; degraded: boolean; cacheEnabled: boolean;
    hits?: number; misses?: number; breaker: string | null; draining: number; replicaAssignments: number[]}>;
  spike: boolean;
  rateLimit: boolean;
};
type Payload = {
  status: string;
  speed: number;
  metrics?: Metrics;
  command?: string;
};
type Frame = {
  simulationId: string;
  sequence: number;
  simulationTime: number;
  type: string;
  payload: Payload;
};
type Snapshot = Frame & {
  status: string;
  events: Frame[];
};
export function Live({
  id,
  back
}: {
  id: string;
  back: () => void;
}) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [series, setSeries] = useState<{
    time: number;
    value: number;
  }[]>([]);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let closed = false,
      retry: ReturnType<typeof setTimeout>,
      socket: WebSocket | undefined;
    let sequence = -1,
      terminal = false;
    const refresh = async () => {
      const state = await api<Snapshot>('/simulations/' + id + '/snapshot');
      if (!closed && state.sequence >= sequence) {
        sequence = state.sequence;
        terminal = ['STOPPED', 'COMPLETED', 'FAILED'].includes(state.status);
        setSnapshot(state);
      }
    };
    function connect() {
      if (closed || terminal) return;
      socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
      socket.onopen = () => socket?.send(JSON.stringify({
        type: 'subscribe',
        simulationId: id
      }));
      socket.onmessage = async event => {
        const f = (JSON.parse(event.data) as Frame);
        if (f.type === 'error') {
          setNotice('Acceso a la suscripción denegado');
          return;
        }
        if (f.simulationId !== id || closed) return;
        if (f.type === 'subscribed') {
          await refresh().then(() => setNotice('')).catch(e => setNotice(e.message));
          return;
        }
        if (f.sequence <= sequence) return;
        if (sequence >= 0 && f.sequence > sequence + 1) {
          setNotice('Hubo una interrupción en la telemetría. Se ha solicitado el estado actual.');
          setSeries([]);
          await refresh().catch(e => setNotice(e.message));
          if (f.sequence <= sequence || closed) return;
        }
        sequence = f.sequence;
        terminal = ['STOPPED', 'COMPLETED', 'FAILED'].includes(f.payload.status);
        setSnapshot(old => ({
          ...f,
          status: f.payload.status,
          events: f.type === 'metric_update' ? old?.events ?? [] : [...(old?.events ?? []), f].slice(-32)
        }));
        if (f.payload.metrics && f.type === 'metric_update') {
          const point = {
            time: f.simulationTime,
            value: f.payload.metrics.queueLength
          };
          setSeries(old => [...old.slice(-99), point]);
        }
      };
      socket.onclose = event => {
        if (!closed && !terminal && event.code !== 1008) {
          setSeries([]);
          setNotice('Telemetría interrumpida. Reconectando…');
          retry = setTimeout(connect, 1000);
        }
        if (!closed && event.code === 1008) setNotice('Sesión o suscripción caducada');
      };
    }
    refresh().then(connect).catch(e => {
      if (!closed) setNotice(e.message);
    });
    const heartbeat = setInterval(() => {
      if (!closed && !terminal) void refresh().catch(e => setNotice(e.message));
    }, 25000);
    return () => {
      clearInterval(heartbeat);
      closed = true;
      clearTimeout(retry);
      socket?.close();
    };
  }, [id]);
  async function command(type: string, payload: Record<string, unknown> = {}) {
    try {
      await api('/simulations/' + id + '/commands', 'POST', {
        commandId: crypto.randomUUID(),
        type,
        payload
      });
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  const m = snapshot?.payload?.metrics,
    status = snapshot?.status;
  const active = status === 'RUNNING' || status === 'PAUSED';
  const max = Math.max(1, ...series.map(p => p.value)),
    first = series[0]?.time ?? 0;
  const span = Math.max(.1, (series.at(-1)?.time ?? 0) - first);
  return <section><button onClick={back}>Biblioteca</button><h1>Simulación en directo</h1>
    <p>{status ?? 'Conectando'} · {snapshot?.simulationTime.toFixed(2) ?? '—'} s simulados</p>
    <div className="actions"><button disabled={!active} onClick={() => command(status === 'PAUSED' ? 'RESUME' : 'PAUSE')}>{status === 'PAUSED' ? 'Reanudar' : 'Pausar'}</button>
    <button disabled={status !== 'PAUSED'} onClick={() => command('STEP')}>Un evento</button>
    <label>Velocidad <select disabled={!active} value={snapshot?.payload?.speed ?? 1} onChange={e => command('SPEED', {
          speed: Number(e.target.value)
        })}>{[1, 2, 4].map(s => <option key={s} value={s}>{s}×</option>)}</select></label>
    <button disabled={!active} onClick={() => command('STOP')}>Finalizar</button></div>
    <button disabled={!active} onClick={async () => {
      try {
        await api('/simulations/' + id + '/save', 'POST');
        setNotice('Grabación solicitada. Puedes seguir simulando y consultar el resultado en Mis experimentos.');
      } catch (error) { setNotice((error as Error).message); }
    }}>Guardar experimento</button>
    <h2>Telemetría simulada</h2>
    {m && <><dl>{Object.entries({
          'Generadas': m.generated,
          'Admitidas': m.admitted,
          'Completadas/s': m.throughput,
          'En cola': m.queueLength,
          'Media (ms)': m.avgMs?.toFixed(1) ?? '—',
          'p95 (ms)': m.p95Ms?.toFixed(1) ?? '—',
          'Rechazos por cola': m.queueRejected,
          'Rechazos por límite': m.rateLimited,
          'Fallos por caída': m.componentFailed, 'Rechazos por circuito abierto': m.circuitOpen,
          'Timeouts': m.timedOut
        }).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <figure><figcaption>Solicitudes en cola · tiempo simulado</figcaption><svg viewBox="0 0 400 80" role="img" aria-label="Evolución de la cola"><polyline points={series.map(p => [(p.time - first) / span * 400, 78 - p.value / max * 74].join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" /></svg></figure>
    <div className="actions"><button disabled={!active} aria-pressed={m.spike} onClick={() => command('INJECT_CRISIS', {
          crisis: 'TRAFFIC_SPIKE',
          enabled: !m.spike
        })}>{m.spike ? 'Retirar pico' : 'Inyectar pico ×4'}</button>
    <button disabled={!active} aria-pressed={m.rateLimit} onClick={() => command('APPLY_DEFENSE', {
          defense: 'RATE_LIMIT',
          enabled: !m.rateLimit
        })}>{m.rateLimit ? 'Retirar límite' : 'Limitar a 8 req/s'}</button>
    <button disabled={!active} aria-pressed={m.abusiveTraffic} onClick={() => command('INJECT_CRISIS', {
      crisis: 'ABUSIVE_TRAFFIC', enabled: !m.abusiveTraffic
    })}>{m.abusiveTraffic ? 'Retirar tráfico abusivo' : 'Simular tráfico abusivo'}</button></div>
    {Object.entries(m.nodes).map(([nodeId, node]) => {
      const crisis = (name: string, enabled: boolean) => command('INJECT_CRISIS', {crisis: name, nodeId, enabled});
      const defense = (name: string, enabled: boolean) => command('APPLY_DEFENSE', {defense: name, nodeId, enabled});
      return <fieldset disabled={!active} key={nodeId}><legend>{nodeId}</legend>
        <button onClick={() => crisis('COMPONENT_FAILURE', !node.down)}>{node.down ? 'Recuperar componente' : 'Simular caída'}</button>
        {['database', 'external'].includes(node.kind) && <>
          <button onClick={() => crisis('DEPENDENCY_DEGRADATION', !node.degraded)}>{node.degraded ? 'Restaurar latencia' : 'Degradar dependencia'}</button>
          <button onClick={() => defense('CIRCUIT_BREAKER', !node.breaker)}>{node.breaker ? 'Desactivar circuito · ' + node.breaker : 'Activar circuit breaker'}</button></>}
        {node.kind === 'cache' && <><p>{node.hits} aciertos · {node.misses} fallos de caché</p>
          <button onClick={() => defense('CACHING', !node.cacheEnabled)}>{node.cacheEnabled ? 'Desactivar caché' : 'Activar caché'}</button></>}
        {node.kind === 'service' && <><p>{node.replicaAssignments.length} réplicas · {node.draining} en retirada</p>
          <button disabled={node.replicaAssignments.length + node.draining >= 16} onClick={() => defense('SCALING', true)}>Añadir réplica</button>
          <button disabled={node.replicaAssignments.length <= 1} onClick={() => defense('SCALING', false)}>Retirar réplica</button></>}
      </fieldset>;
    })}</>}
    <p role="status">{notice}</p><h2>Eventos recientes</h2><ol>{snapshot?.events.slice(-10).map(f => <li key={f.sequence}>{f.simulationTime.toFixed(2)} s · {f.type} {f.payload.command}</li>)}</ol>
  </section>;
}
