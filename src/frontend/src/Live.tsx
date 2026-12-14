import { useContext, useEffect, useId, useState } from 'react';
import { Background, Controls, ReactFlow, Position, useNodesState, type Node } from '@xyflow/react';
import { ThemeContext } from './theme';
import { Icon } from './Icons';
import { kinds, type GraphNode, type Scenario } from './editorStore';
import { api } from './api';
export type Metrics = {
  packetCount?: number;
  weatherPacket?: number | null;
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
  nodes: Record<string, {kind: string; active: number; queued: number; visits: number; down: boolean; degraded: boolean; cacheEnabled: boolean;
    hits?: number; misses?: number; breaker: string | null; draining: number; replicaAssignments: number[]}>;
  spike: boolean;
  rateLimit: boolean;
};
type Payload = {
  status: string;
  speed: number;
  metrics?: Metrics;
  command?: string;
  parameters?: {crisis?: string; defense?: string; nodeId?: string; enabled?: boolean; speed?: number};
};
type Packet = {
  id: number; source: string; node: string; started: number; updated: number; state: string;
  hops: string[];
  payload: {key: string; priority: number; weather?: {
    nodeId: string; city: string; cacheId?: string; error?: string;
    cached: boolean; stale: boolean; observedAt: string; httpStatus: number; responseTimeMs: number;
    exchange?: {method: string; url: string; body: null; response: unknown};
  }[]};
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
const states: Record<string, string> = {
  QUEUED: 'En espera', RUNNING: 'En curso', PAUSED: 'En pausa',
  COMPLETED: 'Completada', STOPPED: 'Finalizada', FAILED: 'Error'
};
const operations: Record<string, string> = {
  OPEN_METEO: 'Respuesta real de Open-Meteo', TRAFFIC_SPIKE: 'Pico de tráfico', ABUSIVE_TRAFFIC: 'Tráfico abusivo',
  RATE_LIMIT: 'Límite de tráfico', COMPONENT_FAILURE: 'Caída', DEPENDENCY_DEGRADATION: 'Degradación',
  CIRCUIT_BREAKER: 'Circuit breaker', CACHING: 'Caché', SCALING: 'Escalado',
  STEP: 'Avance de un evento', SPEED: 'Velocidad', PAUSE: 'Pausa', RESUME: 'Reanudación', STOP: 'Fin manual'
};

function eventText(frame: Frame, nodeName: (id: string) => string) {
  const {command, parameters, status} = frame.payload;
  if (!command) return states[status] ?? status;
  const action = parameters?.crisis ?? parameters?.defense ?? command;
  const details = [operations[action] ?? action];
  if (parameters?.nodeId) details.push(nodeName(parameters.nodeId));
  if (frame.type === 'COMMAND_REJECTED') details.push('Orden rechazada');
  else if (action === 'SCALING') details.push(parameters?.enabled ? '+1 réplica' : '−1 réplica');
  else if (parameters?.enabled !== undefined) details.push(parameters.enabled ? 'Activación' : 'Desactivación');
  else if (parameters?.speed) details.push(parameters.speed + '×');
  return details.join(' · ');
}

function Measure({label, effect, onClick, disabled, pressed}: {
  label: string; effect: string; onClick: () => void; disabled?: boolean; pressed?: boolean;
}) {
  const description = useId();
  return <div className="measure"><button disabled={disabled} aria-pressed={pressed}
    aria-describedby={description} onClick={onClick}>{label}</button><details><summary aria-label={'Ayuda · ' + label}>?</summary>
      <small id={description}>{effect}</small></details></div>;
}

export function Live({
  id, scenario, edit, repeat,
  back
}: {
  id: string;
  scenario: Scenario;
  edit?: () => void;
  repeat: () => void;
  back: () => void;
}) {
  const theme = useContext(ThemeContext);
  const [selected, select] = useState('');
  const [panel, setPanel] = useState('Métricas');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [series, setSeries] = useState<{
    time: number;
    value: number;
  }[]>([]);
  const [expired, setExpired] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let closed = false,
      retry: ReturnType<typeof setTimeout>,
      socket: WebSocket | undefined;
    let sequence = -1,
      terminal = false;
    const refresh = async () => {
      const state = await api<Snapshot>('/simulations/' + id + '/snapshot').catch(error => {
        if (!closed && error.message === 'Simulación desconocida') {
          terminal = true;
          setExpired(true);
          throw new Error('Esta ejecución ya no está en memoria. Si la guardaste, búscala en Mis experimentos.');
        }
        throw error;
      });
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
      if (!closed) void refresh().catch(e => setNotice(e.message));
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
  const inspected = panel === 'Paquetes' ? packet : null;
  const highlighted = hop === undefined ? inspected?.node : inspected?.hops[hop];
  // Keep React Flow's measured dimensions when telemetry changes a label.
  const [nodes, , onNodesChange] = useNodesState<Node<{component: GraphNode; label?: React.ReactNode}>>(scenario.topology.nodes.map(node => ({
    id: node.id, position: node.position, sourcePosition: Position.Right, targetPosition: Position.Left,
    data: {component: node}
  })));
  const real = scenario.topology.nodes.some(node => node.apiMode === 'OPEN_METEO');
  const randomTraffic = scenario.topology.nodes.some(node => node.kind === 'generator' && node.pattern !== 'PERIODIC');
  const nodeName = (key: string) => scenario.topology.nodes.find(node => node.id === key)?.label ?? key;
  const active = status === 'RUNNING' || status === 'PAUSED';
  const crisis = (name: string, enabled: boolean, nodeId?: string) =>
    command('INJECT_CRISIS', {crisis: name, enabled, nodeId});
  const defense = (name: string, enabled: boolean, nodeId?: string) =>
    command('APPLY_DEFENSE', {defense: name, enabled, nodeId});
  const max = Math.max(1, ...series.map(p => p.value)),
    first = series[0]?.time ?? 0;
  const span = Math.max(.1, (series.at(-1)?.time ?? 0) - first);
  const target = scenario.topology.nodes.find(node => node.id === selected);
  const n = m?.nodes[selected];
  const finished = status === 'COMPLETED' || status === 'STOPPED' || status === 'FAILED';
  const [saving, setSaving] = useState(false);
  const [recording, setRecording] = useState('');
  const [saveError, setSaveError] = useState('');
  useEffect(() => {
    if (saving) return;
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function checkRecording() {
      try {
        const items = await api<{simulationId: string; status: string}[]>('/experiments');
        if (closed) return;
        const state = items.find(item => item.simulationId === id)?.status ?? '';
        setRecording(state);
        if (!state || state === 'FINALIZED' || state === 'INTERRUPTED') return;
      } catch {
        if (closed) return;
      }
      timer = setTimeout(checkRecording, finished ? 1000 : 5000);
    }
    void checkRecording();
    return () => { closed = true; clearTimeout(timer); };
  }, [id, finished, saving]);

  async function saveExperiment() {
    setSaving(true);
    setSaveError('');
    try {
      await api('/simulations/' + id + '/save', 'POST');
      setRecording('ARCHIVING');
    } catch (error) {
      setSaveError((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const saved = recording === 'FINALIZED';
  const canSave = !expired && (active || status === 'COMPLETED' || status === 'STOPPED');
  const saveLabel = saved ? 'Experimento guardado' : saving ? 'Guardando…'
    : recording === 'INTERRUPTED' ? 'Grabación interrumpida'
    : recording === 'SAVE_FAILED' ? 'Reintentando guardado…'
    : recording ? (finished ? 'Guardando…' : 'Grabación solicitada') : 'Guardar experimento';

  return <section className="live" aria-label="Simulación en directo">
    <div className="run-bar">
      <div><h1>{scenario.name}</h1>
        <span className="status-chip" data-state={status}>{expired ? 'Caducada' : status ? states[status] : 'Conectando'} · {snapshot?.simulationTime.toFixed(2) ?? '—'} / {scenario.config.maxSimulationSeconds} s</span>
      </div>
    <div className="run-controls">
    {finished || expired ? <button disabled={saving} onClick={() => {
      if (recording || !canSave || confirm('El resultado sigue sin guardar. ¿Iniciar otra ejecución y descartar este resultado?')) repeat();
    }}>Volver a simular</button> : <>
    <button disabled={!active} onClick={() => command(status === 'PAUSED' ? 'RESUME' : 'PAUSE')}>{status === 'PAUSED' ? 'Reanudar' : 'Pausar'}</button>
    {!real && status === 'PAUSED' && <button onClick={() => command('STEP')}>Un evento</button>}
    {real && <small>Open-Meteo · tiempo real</small>}
    <select aria-label="Velocidad" disabled={!active || real} value={snapshot?.payload?.speed ?? 1} onChange={e => command('SPEED', {
          speed: Number(e.target.value)
        })}>{[0.01, 0.1, 0.5, 1, 2, 4].map(s => <option key={s} value={s}>{s}×</option>)}</select>
    <button disabled={!active} onClick={() => command('STOP')}>Finalizar</button>
    </>}
    {canSave && <button className="primary" disabled={saving || !!recording}
      onClick={saveExperiment}>{saveLabel}</button>}</div>
    </div>
    {saveError && <p role="alert">{saveError}</p>}
    {recording === 'SAVE_FAILED' && <p role="status">El servidor está reintentando guardar los datos.</p>}
    {notice && <p role="status">{notice}</p>}
    {m && <dl className="run-metrics">{Object.entries({
      'Completadas/s': m.throughput, 'Latencia p95': m.p95Ms == null ? '—' : m.p95Ms.toFixed(1) + ' ms',
      'En cola': m.queueLength, 'Rechazadas': m.queueRejected + m.rateLimited + m.circuitOpen,
      'Tiempo agotado': m.timedOut
    }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    <div className="live-grid"><div className="canvas" aria-label="Topología en directo"><ReactFlow colorMode={theme} fitView nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} minZoom={0.1}
      onNodeClick={(_, node) => select(node.id)} onPaneClick={() => select('')}
      onNodesChange={onNodesChange} nodes={nodes.map(node => {
        const metric = m?.nodes[node.id];
        const {component} = node.data;
        const state = metric?.down ? 'Caído' : metric?.degraded ? 'Degradado' : metric?.queued ? 'En cola' : '';
        return {...node,
          className: [selected === node.id && 'inspected', (metric?.down || metric?.degraded) && 'affected', highlighted === node.id && 'packet-location'].filter(Boolean).join(' '),
          data: {component, label: <span className="component-label"><Icon name={component.kind}/>
            <span>{component.label}<small>{state || (component.apiMode === 'OPEN_METEO' ? 'Open-Meteo · real' : kinds[component.kind])}{highlighted === node.id && ' · #' + packet?.id}</small></span></span>}};
      })} edges={scenario.topology.edges.map(edge => ({
        ...edge, className: inspected?.hops.some((node, i, route) =>
          node === edge.target && route[i - 1] === edge.source && (hop === undefined || i === hop)) ? 'packet-route' : undefined,
        animated: status === 'RUNNING' && !!m?.traffic?.[edge.source]?.includes(edge.target)
      }))}><Background gap={18}/><Controls showInteractive={false}/></ReactFlow></div>
      <aside className="live-inspector" aria-label="Inspector">
        <label>Inspeccionar
          <select value={selected} onChange={event => select(event.target.value)}>
            <option value="">Tráfico global</option>
            {scenario.topology.nodes.map(node => <option key={node.id} value={node.id}>{node.label}</option>)}
          </select>
        </label>
        {target && <button className="reset-inspector" onClick={() => select('')}>← Tráfico global</button>}
        {finished && <p>La simulación ha terminado. {saved ? 'Puedes reproducirla en Mis experimentos.' :
          canSave && !recording ? 'Guarda el experimento antes de salir para conservarlo.' : 'Puedes revisar las métricas y los paquetes.'}</p>}
        {target && <h2><Icon name={target.kind}/>{kinds[target.kind]}</h2>}
        {target?.kind === 'generator' && <p>{target.pattern === 'PERIODIC' ? 'Cada ' + target.intervalSeconds + ' s' : target.requestsPerSecond + ' solicitudes/s de base'} · prioridad {target.requestPriority ?? 1}</p>}
        {target?.apiMode === 'OPEN_METEO' && <p>Open-Meteo · {target.city} · máximo una llamada cada 5 s. Consulta el resultado en Paquetes.</p>}
        {n && <dl className="node-stats">
          <div><dt>En curso</dt><dd>{n.active}</dd></div>
          <div><dt>En cola</dt><dd>{n.queued}</dd></div>
          <div><dt>Visitas</dt><dd>{n.visits}</dd></div>
        </dl>}
        {m && !n && <>
          <p>{target ? 'Estas medidas afectan a todos los generadores.' : 'Selecciona un nodo del grafo para ver su actividad y probar una caída o una defensa.'}</p>
          <fieldset disabled={!active || !randomTraffic}><legend>Crisis de tráfico</legend>
        <Measure label={m.spike ? 'Retirar pico' : 'Inyectar pico ×4'} pressed={m.spike}
          effect={m.spike ? 'Restaura el ritmo habitual de los generadores.' : 'Multiplica por cuatro la tasa de los generadores aleatorios. Observa si crecen las colas y la latencia.'}
          onClick={() => crisis('TRAFFIC_SPIKE', !m.spike)}/>
        <Measure disabled={real} label={m.abusiveTraffic ? 'Retirar tráfico abusivo' : 'Simular tráfico abusivo'} pressed={m.abusiveTraffic}
          effect={real ? 'El tráfico abusivo está deshabilitado con proveedores reales.' : m.abusiveTraffic ? 'Detiene las nuevas solicitudes abusivas.' : 'Añade solicitudes con la clave abuse al doble de la tasa base. Compiten por los mismos recursos.'}
          onClick={() => crisis('ABUSIVE_TRAFFIC', !m.abusiveTraffic)}/>
          </fieldset>
          <fieldset disabled={!active}><legend>Protección</legend>
        <Measure label={m.rateLimit ? 'Retirar límite' : 'Limitar a 8 req/s'} pressed={m.rateLimit}
          effect={m.rateLimit ? 'Permite que toda la demanda vuelva a entrar al grafo.' : 'Admite ocho solicitudes por segundo de media, con ráfagas de hasta ocho. El exceso se rechaza en origen.'}
          onClick={() => defense('RATE_LIMIT', !m.rateLimit)}/>
          </fieldset>
        </>}
        {n && <div key={selected}>
          <fieldset disabled={!active}><legend>Crisis</legend>
          <Measure label={n.down ? 'Recuperar componente' : 'Simular caída'} pressed={n.down}
            effect={n.down ? 'Vuelve a aceptar nuevas solicitudes.' : 'Interrumpe las solicitudes activas en este nodo y hace fallar las nuevas hasta que lo recuperes.'}
            onClick={() => crisis('COMPONENT_FAILURE', !n.down, selected)}/>
          {['database', 'external'].includes(n.kind) && <Measure label={n.degraded ? 'Restaurar latencia' : 'Degradar dependencia'} pressed={n.degraded}
            effect={n.degraded ? 'Recupera el tiempo de servicio configurado para las siguientes solicitudes.' : 'Añade tres segundos simulados al servicio. Las solicitudes pueden agotar su tiempo de espera.'}
            onClick={() => crisis('DEPENDENCY_DEGRADATION', !n.degraded, selected)}/>}
          </fieldset>
          {n.kind !== 'gateway' && <fieldset disabled={!active}><legend>Medidas de mitigación</legend>
          {['database', 'external'].includes(n.kind) && <Measure label={n.breaker ? 'Desactivar circuito · ' + n.breaker : 'Activar circuit breaker'} pressed={!!n.breaker}
            effect={n.breaker ? 'Vuelve a enviar solicitudes a la dependencia aunque acumule fallos.' : 'Si se acumulan fallos, corta temporalmente las llamadas a esta dependencia. Tras dos segundos simulados permite una prueba de recuperación.'}
            onClick={() => defense('CIRCUIT_BREAKER', !n.breaker, selected)}/>}
          {n.kind === 'cache' && <><small>{n.hits} aciertos · {n.misses} fallos de caché</small>
            <Measure label={n.cacheEnabled ? 'Desactivar caché' : 'Activar caché'} pressed={n.cacheEnabled}
              effect={n.cacheEnabled ? 'Envía también las claves conocidas a la dependencia.' : 'Responde localmente a las claves almacenadas y evita visitar los nodos posteriores en los aciertos.'}
              onClick={() => defense('CACHING', !n.cacheEnabled, selected)}/></>}
          {n.kind === 'service' && <><small>{n.replicaAssignments.length} réplicas · {n.draining} en retirada</small>
            <Measure label="Añadir réplica" disabled={n.replicaAssignments.length + n.draining >= 16}
              effect="Añade capacidad en paralelo. El balanceador podrá enviar nuevas solicitudes a esa réplica." onClick={() => defense('SCALING', true, selected)}/>
            <Measure label="Retirar réplica" disabled={n.replicaAssignments.length <= 1}
              effect="La réplica deja de recibir solicitudes nuevas y termina el trabajo que ya tenía asignado." onClick={() => defense('SCALING', false, selected)}/></>}

          </fieldset>}
        </div>}
      </aside>
    </div>
    <div className="live-dock">
      <div className="dock-menu">
        {['Métricas', 'Paquetes', 'Eventos'].map(name =>
          <button key={name} aria-pressed={panel === name} onClick={() => setPanel(name)}>{name}</button>)}
        {edit && <button onClick={edit}>Volver al editor</button>}
        <button onClick={back}>Biblioteca</button>
      </div>
      {panel === 'Métricas' && m && <div className="live-summary">
    <figure><figcaption>Cola · últimos {span.toFixed(0)} s · máximo {Math.max(0, ...series.map(point => point.value))}</figcaption><svg preserveAspectRatio="none" viewBox="0 0 400 80" role="img" aria-label="Evolución de la cola"><polyline vectorEffect="non-scaling-stroke" points={series.map(p => [(p.time - first) / span * 400, 78 - p.value / max * 74].join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" /></svg></figure>
        <dl>{Object.entries({
          Generadas: m.generated, Admitidas: m.admitted, Completadas: m.completed,
          'Media (ms)': m.avgMs?.toFixed(1) ?? '—', 'Cola llena': m.queueRejected,
          'Límite de tráfico': m.rateLimited, 'Fallos por caída': m.componentFailed, 'Circuito abierto': m.circuitOpen
        }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </div>}
      {panel === 'Paquetes' && <>
    <fieldset className="packet-inspector"><legend>Inspector de paquetes</legend>
      {packetCount === 0 ? <p>Esperando la primera solicitud del generador…</p> : <>
        <div className="actions">{m?.weatherPacket && <button onClick={() => selectPacket(m.weatherPacket!)}>Open-Meteo · #{m.weatherPacket}</button>}<label>Paquete (1–{packetCount})<input type="number" min={1} max={packetCount}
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
        {packet ? <div className="packet-detail"><div><strong>Paquete #{packet.id}{packet.payload.weather && ' · Open-Meteo'}</strong>
          <p>{packet.state === 'inFlight' && !active ? 'Sin finalizar' : (packetStates[packet.state] ?? packet.state)}</p>
          <p>Origen · {nodeName(packet.source)}<br/>Último nodo visitado · {nodeName(packet.node)}</p>
          <small>Creado a {packet.started.toFixed(4)} s · última actividad a {packet.updated.toFixed(4)} s</small>
          <div className="packet-hops">{packet.hops.map((node, index) => <button key={index}
            aria-pressed={index === (hop ?? packet.hops.length - 1)} onClick={() => setStep({packet: packet.id, index})}>
            {index + 1} · {nodeName(node)}</button>)}
            {hop !== undefined && <button onClick={() => setStep(null)}>Seguir en directo</button>}</div>
        </div><div>
          <strong>Clave {packet.payload.key} · prioridad {packet.payload.priority}</strong>
          {packet.payload.weather?.map((result, index) => <div key={index}>
            <p>{nodeName(result.nodeId)} · {result.city}</p>
            {result.error ? <p>{result.error === 'limited' ? 'Límite de llamadas reales. Sin consulta al proveedor.'
              : result.error === 'timeout' ? 'Tiempo agotado' : 'Proveedor no disponible'} {result.httpStatus && 'HTTP ' + result.httpStatus}</p>
            : result.exchange && <>
              <strong>{result.cacheId ? 'Respuesta reutilizada por ' + nodeName(result.cacheId) : 'Consulta real a Open-Meteo'}</strong>
              <pre>{result.exchange.method} {result.exchange.url}</pre>
              <p>HTTP {result.httpStatus} · {result.responseTimeMs} ms en la consulta original</p>
              <small>{new Date(result.observedAt).toLocaleString()}</small>
              <details><summary>Respuesta JSON del proveedor</summary><pre>{JSON.stringify(result.exchange.response, null, 2)}</pre></details>
            </>}
          </div>)}
          {!packet.payload.weather && <pre>{JSON.stringify(packet.payload, null, 2)}</pre>}
        </div></div>
          : !packetError && <p>Cargando paquete…</p>}
      </>}
    </fieldset>
      </>}
      {panel === 'Eventos' && <ol>{snapshot?.events.slice(-10).reverse().map(f =>
        <li key={f.sequence}>{f.simulationTime.toFixed(2)} s · {eventText(f, nodeName)}</li>)}</ol>}
    </div>
  </section>;
}
