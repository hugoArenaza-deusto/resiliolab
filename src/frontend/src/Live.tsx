import { LinkStats } from './LinkStats';
import { useContext, useEffect, useState } from 'react';
import { Background, Controls, ReactFlow, Position, useNodesState, type Node } from '@xyflow/react';
import { ThemeContext } from './theme';
import { Icon } from './Icons';
import { kinds, type GraphNode, type Scenario } from './editorStore';
import { api } from './api';
import { eventText, states } from './liveModel';
import { NodeInspector } from './NodeInspector';
import { PacketInspector } from './PacketInspector';
import { usePacket } from './usePacket';
import { useTelemetry } from './useTelemetry';

export function Live({
  id,
  scenario,
  edit,
  repeat,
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
  const { snapshot, series, expired, notice, setNotice } = useTelemetry(id);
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
  const packetCount = m?.packetCount ?? 0;
  const pausedSequence = status === 'PAUSED' ? snapshot?.sequence : undefined;
  const { number, selectPacket, packet, step, setStep, packetError } = usePacket(
    id,
    packetCount,
    status,
    pausedSequence
  );
  const hop = packet && step?.packet === packet.id ? step.index : undefined;
  const inspected = panel === 'Paquetes' ? packet : null;
  const highlighted = hop === undefined ? inspected?.node : inspected?.hops[hop];
  // Keep React Flow's measured dimensions when telemetry changes a label.
  const [nodes, , onNodesChange] = useNodesState<Node<{ component: GraphNode; label?: React.ReactNode }>>(
    scenario.topology.nodes.map(node => ({
      id: node.id,
      position: node.position,
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      data: { component: node }
    }))
  );
  const real = scenario.topology.nodes.some(node => node.apiMode === 'OPEN_METEO');
  const randomTraffic = scenario.topology.nodes.some(
    node => node.kind === 'generator' && node.pattern !== 'PERIODIC'
  );
  const nodeName = (key: string) => scenario.topology.nodes.find(node => node.id === key)?.label ?? key;
  const active = status === 'RUNNING' || status === 'PAUSED';
  const crisis = (name: string, enabled: boolean, nodeId?: string) =>
    command('INJECT_CRISIS', { crisis: name, enabled, nodeId });
  const defense = (name: string, enabled: boolean, nodeId?: string) =>
    command('APPLY_DEFENSE', { defense: name, enabled, nodeId });
  const max = Math.max(1, ...series.map(p => p.value)),
    first = series[0]?.time ?? 0;
  const span = Math.max(0.1, (series.at(-1)?.time ?? 0) - first);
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
        const items = await api<{ simulationId: string; status: string }[]>('/experiments');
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
    return () => {
      closed = true;
      clearTimeout(timer);
    };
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
  const saveLabel = saved
    ? 'Experimento guardado'
    : saving
      ? 'Guardando…'
      : recording === 'INTERRUPTED'
        ? 'Grabación interrumpida'
        : recording === 'SAVE_FAILED'
          ? 'Reintentando guardado…'
          : recording
            ? finished
              ? 'Guardando…'
              : 'Grabación solicitada'
            : 'Guardar experimento';

  return (
    <section className="live" aria-label="Simulación en directo">
      <div className="run-bar">
        <div>
          <h1>{scenario.name}</h1>
          <span className="status-chip" data-state={status}>
            {expired ? 'Caducada' : status ? (states[status] ?? status) : 'Conectando'} ·{' '}
            {snapshot?.simulationTime.toFixed(2) ?? '—'} / {scenario.config.maxSimulationSeconds} s
          </span>
        </div>
        <div className="run-controls">
          {finished || expired ? (
            <button
              disabled={saving}
              onClick={() => {
                if (
                  recording ||
                  !canSave ||
                  confirm(
                    'El resultado sigue sin guardar. ¿Iniciar otra ejecución y descartar este resultado?'
                  )
                )
                  repeat();
              }}
            >
              Volver a simular
            </button>
          ) : (
            <>
              <button disabled={!active} onClick={() => command(status === 'PAUSED' ? 'RESUME' : 'PAUSE')}>
                {status === 'PAUSED' ? 'Reanudar' : 'Pausar'}
              </button>
              {!real && status === 'PAUSED' && <button onClick={() => command('STEP')}>Un evento</button>}
              {real && <small>Open-Meteo · tiempo real</small>}
              <select
                aria-label="Velocidad"
                disabled={!active || real}
                value={snapshot?.payload?.speed ?? 1}
                onChange={e =>
                  command('SPEED', {
                    speed: Number(e.target.value)
                  })
                }
              >
                {[0.01, 0.1, 0.5, 1, 2, 4].map(s => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
              <button disabled={!active} onClick={() => command('STOP')}>
                Finalizar
              </button>
            </>
          )}
          {canSave && (
            <button className="primary" disabled={saving || !!recording} onClick={saveExperiment}>
              {saveLabel}
            </button>
          )}
        </div>
      </div>
      {saveError && <p role="alert">{saveError}</p>}
      {recording === 'SAVE_FAILED' && <p role="status">El servidor está reintentando guardar los datos.</p>}
      {notice && <p role="status">{notice}</p>}
      {m && (
        <dl className="run-metrics">
          {Object.entries({
            'Completadas/s': m.throughput,
            'Latencia p95': m.p95Ms == null ? '—' : m.p95Ms.toFixed(1) + ' ms',
            'En cola': m.queueLength,
            Rechazadas: m.queueRejected + m.rateLimited + m.circuitOpen,
            'Tiempo agotado': m.timedOut
          }).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="live-grid">
        <div className="canvas" aria-label="Topología en directo">
          <ReactFlow
            colorMode={theme}
            fitView
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            minZoom={0.1}
            onNodeClick={(_, node) => select(node.id)}
            onPaneClick={() => select('')}
            onNodesChange={onNodesChange}
            nodes={nodes.map(node => {
              const metric = m?.nodes[node.id];
              const { component } = node.data;
              const state = metric?.down
                ? 'Caído'
                : metric?.degraded
                  ? 'Degradado'
                  : metric?.queued
                    ? 'En cola'
                    : '';
              return {
                ...node,
                className: [
                  selected === node.id && 'inspected',
                  (metric?.down || metric?.degraded) && 'affected',
                  highlighted === node.id && 'packet-location'
                ]
                  .filter(Boolean)
                  .join(' '),
                data: {
                  component,
                  label: (
                    <span className="component-label">
                      <Icon name={component.kind} />
                      <span>
                        {component.label}
                        <small>
                          {state ||
                            (component.apiMode === 'OPEN_METEO'
                              ? 'Open-Meteo · real'
                              : kinds[component.kind])}
                          {highlighted === node.id && ' · #' + packet?.id}
                        </small>
                      </span>
                    </span>
                  )
                }
              };
            })}
            edges={scenario.topology.edges.map(edge => ({
              ...edge,
              className: [
                edge.failurePct || edge.latencyMs ? 'impaired-link' : '',
                inspected?.transfers?.some(
                  (t, i) =>
                    t.source === edge.source &&
                    t.target === edge.target &&
                    (hop === undefined || i + 1 === hop)
                )
                  ? 'packet-route'
                  : ''
              ].join(' '),
              label:
                edge.latencyMs || edge.failurePct
                  ? (edge.latencyMs ?? 0) + ' ms · ' + (edge.failurePct ?? 0) + ' %'
                  : undefined,
              animated: status === 'RUNNING' && !!m?.traffic?.[edge.source]?.includes(edge.target)
            }))}
          >
            <Background gap={18} />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
        <NodeInspector
          scenario={scenario}
          selected={selected}
          select={select}
          target={target}
          n={n}
          m={m}
          active={active}
          finished={finished}
          saved={saved}
          canSave={canSave}
          recording={recording}
          real={real}
          randomTraffic={randomTraffic}
          crisis={crisis}
          defense={defense}
        />
      </div>
      <div className="live-dock">
        <div className="dock-menu">
          {['Métricas', 'Enlaces', 'Paquetes', 'Eventos'].map(name => (
            <button key={name} aria-pressed={panel === name} onClick={() => setPanel(name)}>
              {name}
            </button>
          ))}
          {edit && <button onClick={edit}>Volver al editor</button>}
          <button onClick={back}>Biblioteca</button>
        </div>
        {panel === 'Métricas' && m && (
          <div className="live-summary">
            <figure>
              <figcaption>
                Cola · últimos {span.toFixed(0)} s · máximo {Math.max(0, ...series.map(point => point.value))}
              </figcaption>
              <svg
                preserveAspectRatio="none"
                viewBox="0 0 400 80"
                role="img"
                aria-label="Evolución de la cola"
              >
                <polyline
                  vectorEffect="non-scaling-stroke"
                  points={series
                    .map(p => [((p.time - first) / span) * 400, 78 - (p.value / max) * 74].join(','))
                    .join(' ')}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
              </svg>
            </figure>
            <dl>
              {Object.entries({
                Generadas: m.generated,
                Admitidas: m.admitted,
                Completadas: m.completed,
                'Media (ms)': m.avgMs?.toFixed(1) ?? '—',
                'Cola llena': m.queueRejected,
                'Límite de tráfico': m.rateLimited,
                'Fallos de enlace': m.linkFailed ?? 0,
                'Fallos por caída': m.componentFailed,
                'Circuito abierto': m.circuitOpen
              }).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
        {panel === 'Enlaces' && m && <LinkStats graph={scenario.topology} metrics={m} />}
        {panel === 'Paquetes' && (
          <>
            <PacketInspector
              graph={scenario.topology}
              packetCount={packetCount}
              weatherPacket={m?.weatherPacket}
              number={number}
              selectPacket={selectPacket}
              packet={packet}
              packetError={packetError}
              hop={hop}
              setStep={setStep}
              active={active}
              nodeName={nodeName}
            />
          </>
        )}
        {panel === 'Eventos' && (
          <ol>
            {snapshot?.events
              .slice(-10)
              .reverse()
              .map(f => (
                <li key={f.sequence}>
                  {f.simulationTime.toFixed(2)} s · {eventText(f, nodeName)}
                </li>
              ))}
          </ol>
        )}
      </div>
    </section>
  );
}
