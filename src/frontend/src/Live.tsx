import { useContext, useEffect, useId, useState } from 'react';
import { Background, ReactFlow, Position, useNodesState, type Node } from '@xyflow/react';
import { ThemeContext } from './theme';
import type { Scenario } from './editorStore';
import { api } from './api';
type Metrics = {
  packetCount?: number;
  weatherPacket?: boolean;
  traffic?: Record<string, string[]>;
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
type Packet = {
  id: number; source: string; node: string; started: number; updated: number; state: string;
  hops: string[];
  payload: {key: string; priority: number; observation?: {
    cached: boolean; stale: boolean; observedAt: string; httpStatus: number; responseTimeMs: number;
    exchange?: {method: string; url: string; body: null; response: unknown};
  }};
};
const packetStates: Record<string, string> = {
  inFlight: 'En curso', completed: 'Completado', rateLimited: 'Rechazado por límite',
  componentFailed: 'Fallo de componente', queueRejected: 'Cola llena', circuitOpen: 'Circuito abierto', timedOut: 'Tiempo agotado'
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
function Measure({label, effect, onClick, disabled, pressed}: {
  label: string; effect: string; onClick: () => void; disabled?: boolean; pressed?: boolean;
}) {
  const description = useId();
  return <div className="measure"><button disabled={disabled} aria-pressed={pressed}
    aria-describedby={description} onClick={onClick}>{label}</button><small id={description}>{effect}</small></div>;
}

export function Live({
  id, scenario, edit,
  back
}: {
  id: string;
  scenario: Scenario;
  edit?: () => void;
  back: () => void;
}) {
  const theme = useContext(ThemeContext);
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
  const [number, selectPacket] = useState(1);
  const [record, setRecord] = useState<Packet | null>(null);
  const [step, setStep] = useState<{packet: number; index: number} | null>(null);
  const [packetError, setPacketError] = useState('');
  const packetCount = m?.packetCount ?? 0;
  const available = number <= packetCount;
  const pausedSequence = status === 'PAUSED' ? snapshot?.sequence : undefined;
  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const result = await api<Packet>('/simulations/' + id + '/packets/' + number);
        if (closed) return;
        setRecord(result);
        setPacketError('');
        if (result.state !== 'inFlight' || status !== 'RUNNING') return;
      } catch (error) {
        if (closed) return;
        setPacketError((error as Error).message);
        if (status !== 'RUNNING') return;
      }
      timer = setTimeout(read, 300);
    }
    setPacketError('');
    if (available) void read();
    return () => { closed = true; clearTimeout(timer); };
  }, [available, id, number, status, pausedSequence]);
  const packet = record?.id === number && available ? record : null;
  const hop = packet && step?.packet === packet.id ? step.index : undefined;
  const highlighted = hop === undefined ? packet?.node : packet?.hops[hop];
  // Keep React Flow's measured dimensions when telemetry changes a label.
  const [nodes, , onNodesChange] = useNodesState<Node>(scenario.topology.nodes.map(node => ({
    id: node.id, position: node.position, sourcePosition: Position.Right, targetPosition: Position.Left,
    data: {label: node.label}
  })));
  const weather = packet?.payload.observation;
  const nodeName = (key: string) => scenario.topology.nodes.find(node => node.id === key)?.label ?? key;
  const active = status === 'RUNNING' || status === 'PAUSED';
  const crisis = (name: string, enabled: boolean, nodeId?: string) =>
    command('INJECT_CRISIS', {crisis: name, enabled, nodeId});
  const defense = (name: string, enabled: boolean, nodeId?: string) =>
    command('APPLY_DEFENSE', {defense: name, enabled, nodeId});
  const max = Math.max(1, ...series.map(p => p.value)),
    first = series[0]?.time ?? 0;
  const span = Math.max(.1, (series.at(-1)?.time ?? 0) - first);
  return <section className="workspace live"><button onClick={back}>Biblioteca</button> {edit && <button onClick={edit}>Volver al editor</button>}<h1>Simulación en directo</h1>
    <div className="heading"><h2>{scenario.name}</h2><p className="status-chip">{status ?? 'Conectando'} · {snapshot?.simulationTime.toFixed(2) ?? '—'} s simulados</p></div>
    <div className="live-grid"><div className="canvas" aria-label="Topología en directo"><ReactFlow colorMode={theme} fitView nodesDraggable={false} nodesConnectable={false} elementsSelectable={false}
      onNodesChange={onNodesChange} nodes={nodes.map(node => {
        const metric = m?.nodes[node.id];
        const state = metric?.down ? 'Caído' : metric?.degraded ? 'Degradado' : '';
        return {...node,
          className: [state && 'affected', highlighted === node.id && 'packet-location'].filter(Boolean).join(' '),
          data: {label: [node.data.label, state, highlighted === node.id && '#' + packet?.id].filter(Boolean).join(' · ')}};
      })} edges={scenario.topology.edges.map(edge => ({
        ...edge, className: packet?.hops.some((node, i, route) =>
          node === edge.target && route[i - 1] === edge.source && (hop === undefined || i === hop)) ? 'packet-route' : undefined,
        animated: status === 'RUNNING' && !!m?.traffic?.[edge.source]?.includes(edge.target)
      }))}><Background /></ReactFlow></div>
      <aside><h2>Métricas en directo</h2><dl>{[
        ['Completadas/s', m?.throughput], ['Latencia p95 (ms)', m?.p95Ms?.toFixed(1)], ['Solicitudes en cola', m?.queueLength]
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}</dl></aside></div>
    <div className="actions"><button disabled={!active} onClick={() => command(status === 'PAUSED' ? 'RESUME' : 'PAUSE')}>{status === 'PAUSED' ? 'Reanudar' : 'Pausar'}</button>
    <button disabled={status !== 'PAUSED'} onClick={() => command('STEP')}>Un evento</button>
    <label>Velocidad <select disabled={!active} value={snapshot?.payload?.speed ?? 1} onChange={e => command('SPEED', {
          speed: Number(e.target.value)
        })}>{[0.01, 0.1, 0.5, 1, 2, 4].map(s => <option key={s} value={s}>{s}×</option>)}</select></label>
    <button disabled={!active} onClick={() => command('STOP')}>Finalizar</button>
    <button className="primary" disabled={!active} onClick={async () => {
      try {
        await api('/simulations/' + id + '/save', 'POST');
        setNotice('Grabación solicitada. Puedes seguir simulando y consultar el resultado en Mis experimentos.');
      } catch (error) { setNotice((error as Error).message); }
    }}>Guardar experimento</button></div>
    <fieldset className="packet-inspector"><legend>Inspector de paquetes</legend>
      {packetCount === 0 ? <p>Esperando la primera solicitud del generador…</p> : <>
        <div className="actions">{m?.weatherPacket && <button onClick={() => selectPacket(1)}>Open-Meteo · #1</button>}<label>Paquete (1–{packetCount})<input type="number" min={1} max={packetCount}
          key={number} defaultValue={number} onBlur={e => {
            const value = e.target.valueAsNumber;
            if (Number.isInteger(value) && value >= 1 && value <= packetCount) selectPacket(value);
            else e.target.value = String(number);
          }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}/></label>
          <button disabled={number <= 1} onClick={() => selectPacket(number - 1)}>Anterior</button>
          <button disabled={number >= packetCount} onClick={() => selectPacket(number + 1)}>Siguiente</button>
          <button disabled={number === packetCount} onClick={() => selectPacket(packetCount)}>Último paquete</button>
        </div>
        {packetError && <p role="alert">{packetError}</p>}
        {packet ? <div className="packet-detail"><div><strong>Paquete #{packet.id}{weather && ' · Open-Meteo'}</strong>
          <p>{packet.state === 'inFlight' && !active ? 'Sin finalizar' : (packetStates[packet.state] ?? packet.state)}</p>
          <p>Origen · {nodeName(packet.source)}<br/>Último nodo visitado · {nodeName(packet.node)}</p>
          <small>Creado a {packet.started.toFixed(4)} s · última actividad a {packet.updated.toFixed(4)} s</small>
          <div className="packet-hops">{packet.hops.map((node, index) => <button key={index}
            aria-pressed={index === (hop ?? packet.hops.length - 1)} onClick={() => setStep({packet: packet.id, index})}>
            {index + 1} · {nodeName(node)}</button>)}
            {hop !== undefined && <button onClick={() => setStep(null)}>Seguir en directo</button>}</div>
        </div><div>{weather?.exchange ? <><strong>Petición de Open-Meteo</strong>
          <pre>{weather.exchange.method} {weather.exchange.url}</pre><p>GET sin cuerpo · HTTP {weather.httpStatus} · {weather.responseTimeMs} ms</p>
          <small>{weather.stale ? 'Última respuesta disponible' : weather.cached ? 'Respuesta de caché' : 'Consulta al proveedor'} · {new Date(weather.observedAt).toLocaleString()}</small>
          <details><summary>Respuesta JSON del proveedor</summary><pre>{JSON.stringify(weather.exchange.response, null, 2)}</pre></details></> : <><strong>Payload simulado</strong><pre>{JSON.stringify(packet.payload, null, 2)}</pre></>}</div></div>
          : !packetError && <p>Cargando paquete…</p>}
      </>}
    </fieldset>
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
    <div className="interventions">
      <fieldset disabled={!active}><legend>Crisis y caídas</legend>
        <h3>Tráfico del laboratorio</h3>
        <Measure label={m.spike ? 'Retirar pico' : 'Inyectar pico ×4'} pressed={m.spike}
          effect={m.spike ? 'Restaura el ritmo habitual de los generadores.' : 'Multiplica por cuatro la tasa de generación. Observa si crecen las colas y la latencia.'}
          onClick={() => crisis('TRAFFIC_SPIKE', !m.spike)}/>
        <Measure label={m.abusiveTraffic ? 'Retirar tráfico abusivo' : 'Simular tráfico abusivo'} pressed={m.abusiveTraffic}
          effect={m.abusiveTraffic ? 'Detiene las nuevas solicitudes abusivas.' : 'Añade solicitudes con la clave abuse al doble de la tasa base. Compiten por los mismos recursos.'}
          onClick={() => crisis('ABUSIVE_TRAFFIC', !m.abusiveTraffic)}/>
        {Object.entries(m.nodes).map(([id, n]) => <div key={id}><h3>{nodeName(id)}</h3>
          <Measure label={n.down ? 'Recuperar componente' : 'Simular caída'} pressed={n.down}
            effect={n.down ? 'Vuelve a aceptar nuevas solicitudes.' : 'Interrumpe las solicitudes activas en este nodo y hace fallar las nuevas hasta que lo recuperes.'}
            onClick={() => crisis('COMPONENT_FAILURE', !n.down, id)}/>
          {['database', 'external'].includes(n.kind) && <Measure label={n.degraded ? 'Restaurar latencia' : 'Degradar dependencia'} pressed={n.degraded}
            effect={n.degraded ? 'Recupera el tiempo de servicio configurado para las siguientes solicitudes.' : 'Añade tres segundos simulados al servicio. Las solicitudes pueden agotar su tiempo de espera.'}
            onClick={() => crisis('DEPENDENCY_DEGRADATION', !n.degraded, id)}/>}</div>)}
      </fieldset>
      <fieldset disabled={!active}><legend>Medidas de mitigación</legend>
        <h3>Entrada al laboratorio</h3>
        <Measure label={m.rateLimit ? 'Retirar límite' : 'Limitar a 8 req/s'} pressed={m.rateLimit}
          effect={m.rateLimit ? 'Permite que toda la demanda vuelva a entrar al grafo.' : 'Admite ocho solicitudes por segundo de media, con ráfagas de hasta ocho. El exceso se rechaza en origen.'}
          onClick={() => defense('RATE_LIMIT', !m.rateLimit)}/>
        {Object.entries(m.nodes).filter(([, n]) => ['database','external','cache','service'].includes(n.kind)).map(([id,n]) =>
          <div key={id}><h3>{nodeName(id)}</h3>
          {['database', 'external'].includes(n.kind) && <Measure label={n.breaker ? 'Desactivar circuito · ' + n.breaker : 'Activar circuit breaker'} pressed={!!n.breaker}
            effect={n.breaker ? 'Vuelve a enviar solicitudes a la dependencia aunque acumule fallos.' : 'Si se acumulan fallos, corta temporalmente las llamadas a esta dependencia. Tras dos segundos simulados permite una prueba de recuperación.'}
            onClick={() => defense('CIRCUIT_BREAKER', !n.breaker, id)}/>}
          {n.kind === 'cache' && <><small>{n.hits} aciertos · {n.misses} fallos de caché</small>
            <Measure label={n.cacheEnabled ? 'Desactivar caché' : 'Activar caché'} pressed={n.cacheEnabled}
              effect={n.cacheEnabled ? 'Envía también las claves conocidas a la dependencia.' : 'Responde localmente a las claves almacenadas y evita visitar los nodos posteriores en los aciertos.'}
              onClick={() => defense('CACHING', !n.cacheEnabled, id)}/></>}
          {n.kind === 'service' && <><small>{n.replicaAssignments.length} réplicas · {n.draining} en retirada</small>
            <Measure label="Añadir réplica" disabled={n.replicaAssignments.length + n.draining >= 16}
              effect="Añade capacidad en paralelo. El balanceador podrá enviar nuevas solicitudes a esa réplica." onClick={() => defense('SCALING', true, id)}/>
            <Measure label="Retirar réplica" disabled={n.replicaAssignments.length <= 1}
              effect="La réplica deja de recibir solicitudes nuevas y termina el trabajo que ya tenía asignado." onClick={() => defense('SCALING', false, id)}/></>}
          </div>)}
      </fieldset>
    </div></>}
    <p role="status">{notice}</p><h2>Eventos recientes</h2><ol>{snapshot?.events.slice(-10).map(f => <li key={f.sequence}>{f.simulationTime.toFixed(2)} s · {f.type} {f.payload.command}</li>)}</ol>
  </section>;
}
