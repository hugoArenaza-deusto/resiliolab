import { NodeField, nodePurpose } from './NodeField';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type NodeProps,
  type ReactFlowInstance
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ThemeContext } from './theme';
import { Icon } from './Icons';
import { api } from './api';
import {
  checkConnection,
  edgeKind,
  kinds,
  useEditor,
  type FlowNode,
  type Kind,
  type Scenario
} from './editorStore';
const QuickLink = createContext<{ destinations: Set<string>; add: (id: string) => void } | null>(null);
function ComponentNode({ id, data, isConnectable }: NodeProps<FlowNode>) {
  const quickLink = useContext(QuickLink);
  return (
    <>
      {data.kind !== 'generator' && (
        <Handle type="target" position={Position.Left} isConnectable={isConnectable} />
      )}
      <Icon name={data.kind} />
      <span>{data.label}</span>
      {quickLink?.destinations.has(id) && (
        <button
          type="button"
          className="quick-link nodrag nopan"
          aria-label={'Conectar a ' + data.label}
          title={'Conectar a ' + data.label}
          onClick={event => {
            event.stopPropagation();
            quickLink.add(id);
          }}
        >
          +
        </button>
      )}
      {data.kind !== 'database' && data.kind !== 'external' && (
        <Handle type="source" position={Position.Right} isConnectable={isConnectable} />
      )}
    </>
  );
}
const nodeTypes = { default: ComponentNode };
const edgeNames = { route: 'Ruta', dependency: 'Dependencia', lookup: 'Consulta de caché' };
export function Editor({
  scenario,
  done,
  simulate,
  back
}: {
  scenario: Scenario;
  simulate: (s: Scenario) => Promise<void>;
  done: (s: Scenario) => void;
  back: () => void;
}) {
  const theme = useContext(ThemeContext);
  const store = useEditor();
  const [name, setName] = useState(scenario.name),
    [config, setConfig] = useState(scenario.config);
  const flow = useRef<Pick<ReactFlowInstance<FlowNode>, 'screenToFlowPosition' | 'fitView'> | null>(null);
  const [selected, selectNode] = useState('');
  const [linkId, selectLink] = useState('');
  function select(id: string) {
    selectLink('');
    setTarget('');
    selectNode(id);
  }
  function inspectLink(id: string) {
    cancelConnection();
    select('');
    selectLink(id);
  }
  const link = store.edges.find(e => e.id === linkId);
  const origin = link && store.nodes.find(n => n.id === link.source);
  const policy = origin?.data.balancePolicy;
  const labelOf = (id: string) => store.nodes.find(n => n.id === id)?.data.label ?? id;
  const exits = store.edges.filter(e => e.source === selected);

  const [target, setTarget] = useState(''),
    [message, report] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    useEditor.getState().load(scenario.topology);
  }, [scenario]);
  const node = store.nodes.find(n => n.id === selected);
  const nodeId = node?.id;
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [connecting, setConnecting] = useState(false);
  const choosing = connecting && !!node;
  const destinations = new Set<string>();
  if (node) {
    for (const candidate of store.nodes) {
      const result = checkConnection(store.nodes, store.edges, node.id, candidate.id);
      if ('kind' in result) destinations.add(candidate.id);
    }
  }

  function cancelConnection() {
    setConnecting(false);
    setMenu(null);
    report('');
  }

  useLayoutEffect(() => {
    const element = menuRef.current;
    if (!menu || !element) return;
    element.style.left = Math.max(8, Math.min(menu.x, innerWidth - element.offsetWidth - 8)) + 'px';
    element.style.top = Math.max(8, Math.min(menu.y, innerHeight - element.offsetHeight - 8)) + 'px';
    element.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true });
  }, [menu]);

  useEffect(() => {
    if (!menu && !connecting) return;
    if (!nodeId) {
      cancelConnection();
      return;
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') cancelConnection();
    }
    function dismiss(event: Event) {
      if (!menuRef.current?.contains(event.target as globalThis.Node)) setMenu(null);
    }
    window.addEventListener('keydown', escape);
    window.addEventListener('pointerdown', dismiss);
    window.addEventListener('wheel', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('keydown', escape);
      window.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('wheel', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [menu, connecting, nodeId]);

  function removeNode() {
    store.changeNodes([{ id: selected, type: 'remove' }]);
    select('');
    cancelConnection();
  }

  function startConnection() {
    setMenu(null);
    report('');
    setConnecting(true);
  }

  const displayNodes = node
    ? store.nodes.map(item => ({
        ...item,
        className:
          item.id === selected
            ? 'link-origin'
            : destinations.has(item.id)
              ? choosing
                ? 'link-target'
                : 'link-available'
              : choosing
                ? 'link-disabled'
                : undefined
      }))
    : store.nodes;

  async function save(start = false) {
    for (const n of store.nodes) {
      if (n.data.balancePolicy !== 'BY_KEY') continue;
      const keys = store.edges.filter(e => e.source === n.id).map(e => e.data?.routeKey ?? null);
      if (!keys.includes(null) || new Set(keys).size !== keys.length) {
        select(n.id);
        report(n.data.label + ' necesita claves distintas y exactamente una salida sin clave para el resto.');
        return;
      }
    }
    setBusy(true);
    try {
      const data = {
        name,
        config,
        topology: store.graph()
      };
      const saved = await api<Scenario>(
        scenario.id ? '/scenarios/' + scenario.id : '/scenarios',
        scenario.id ? 'PATCH' : 'POST',
        data
      );
      if (start) await simulate(saved);
      else done(saved);
    } catch (e) {
      report((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function connect(a: string, b: string) {
    const error = store.connect(a, b);
    if (!error) {
      setConnecting(false);
      setTarget('');
    }
    report(error ?? 'Conexión añadida');
  }
  return (
    <section className="workspace editor">
      <div className="editor-bar">
        <h1>Editor de escenario</h1>
        <button onClick={back}>Biblioteca</button>
        <button disabled={busy || !name.trim()} onClick={() => save()}>
          Guardar escenario
        </button>{' '}
        <button disabled={busy || !name.trim()} className="primary" onClick={() => save(true)}>
          Guardar y simular
        </button>
      </div>
      <div className="editor-settings">
        <div className="editor-fields">
          <label>
            Nombre
            <input value={name} maxLength={100} onChange={e => setName(e.target.value)} />
          </label>
          <label>
            Semilla
            <input
              type="number"
              min="0"
              value={config.seed}
              onChange={e =>
                setConfig({
                  ...config,
                  seed: +e.target.value
                })
              }
            />
          </label>
          <label>
            Duración (s)
            <input
              type="number"
              min="1"
              max="600"
              value={config.maxSimulationSeconds}
              onChange={e =>
                setConfig({
                  ...config,
                  maxSimulationSeconds: +e.target.value
                })
              }
            />
          </label>
        </div>
        <label>
          <input
            type="checkbox"
            checked={!!config.spikeWindow}
            onChange={e =>
              setConfig({
                ...config,
                spikeWindow: e.target.checked
                  ? { start: 0, end: Math.min(10, config.maxSimulationSeconds) }
                  : null
              })
            }
          />
          Programar el mismo pico de tráfico en cada ejecución
        </label>
        {config.spikeWindow && (
          <div className="actions">
            {(['start', 'end'] as const).map(key => (
              <label key={key}>
                {key === 'start' ? 'Inicio del pico (s)' : 'Fin del pico (s)'}
                <input
                  type="number"
                  value={config.spikeWindow![key]}
                  min={key === 'start' ? 0 : 1}
                  max={config.maxSimulationSeconds}
                  onChange={e =>
                    setConfig({ ...config, spikeWindow: { ...config.spikeWindow!, [key]: +e.target.value } })
                  }
                />
              </label>
            ))}
          </div>
        )}
      </div>
      {!choosing && message && <p role="status">{message}</p>}
      {menu && node && (
        <div ref={menuRef} className="node-menu" role="group" aria-label="Acciones del nodo">
          <strong>{node.data.label}</strong>
          <button disabled={!destinations.size} onClick={startConnection}>
            <Icon name="editor" />
            Conectar
          </button>
          {!destinations.size && <small>Sin destinos válidos en este escenario.</small>}
          <button
            onClick={() => {
              setMenu(null);
              document.querySelector<HTMLInputElement>('.editor .inspector input')?.focus();
            }}
          >
            Editar propiedades
          </button>
          <button onClick={removeNode}>Quitar nodo</button>
        </div>
      )}
      {choosing && node && (
        <div className="link-prompt" role="status">
          <span>
            {message ||
              (destinations.size
                ? 'Desde ' + node.data.label + ' · Elige un destino resaltado'
                : 'Sin destinos válidos')}
          </span>
          <button onClick={cancelConnection}>Cancelar</button>
        </div>
      )}
      <div className="editor-grid">
        {' '}
        <fieldset className="palette">
          <legend>Componentes</legend>

          {(Object.keys(kinds) as Kind[]).map(kind => (
            <button
              key={kind}
              className={node && edgeKind(node.data.kind, kind) ? 'compatible-kind' : undefined}
              disabled={store.nodes.length >= 20}
              draggable={store.nodes.length < 20}
              onDragStart={e => {
                e.dataTransfer.setData('application/resiliolab-node', kind);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => {
                store.add(kind);
                void flow.current?.fitView({ padding: 0.18, maxZoom: 1.15 });
              }}
            >
              <Icon name={kind} />
              {kinds[kind]}
            </button>
          ))}
          <small>
            {node && node.data.kind !== 'database' && node.data.kind !== 'external'
              ? 'En verde, los tipos que puedes añadir como destino.'
              : 'Arrastra o pulsa para añadir.'}
          </small>
        </fieldset>
        <div className="canvas">
          {!store.nodes.length && (
            <div className="blank-hint">
              <Icon name="editor" />
              Añade un generador para empezar
            </div>
          )}
          <QuickLink.Provider
            value={node && !choosing ? { destinations, add: id => connect(node.id, id) } : null}
          >
            <ReactFlow
              onInit={instance => {
                flow.current = instance;
              }}
              onDragOver={e => {
                if (e.dataTransfer.types.includes('application/resiliolab-node')) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                }
              }}
              onDrop={e => {
                e.preventDefault();
                const kind = e.dataTransfer.getData('application/resiliolab-node');
                if (Object.hasOwn(kinds, kind) && flow.current)
                  store.add(kind as Kind, flow.current.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
              }}
              colorMode={theme}
              nodeTypes={nodeTypes}
              nodes={displayNodes}
              edges={store.edges.map(edge => ({
                ...edge,
                ariaLabel: edge.data && edgeNames[edge.data.kind],
                label: edge.selected && edge.data ? edgeNames[edge.data.kind] : undefined,
                markerEnd: { type: MarkerType.ArrowClosed, color: theme === 'dark' ? '#85c7bc' : '#32776f' }
              }))}
              onNodesChange={store.changeNodes}
              onEdgesChange={store.changeEdges}
              onConnectStart={(_, params) => {
                if (params.handleType === 'source' && params.nodeId) select(params.nodeId);
              }}
              onConnect={c => connect(c.source, c.target)}
              nodesConnectable={!choosing}
              onEdgeClick={(_, edge) => inspectLink(edge.id)}
              onNodeContextMenu={(event, item) => {
                event.preventDefault();
                cancelConnection();
                select(item.id);
                setMenu({ x: event.clientX, y: event.clientY });
              }}
              onPaneClick={() => {
                cancelConnection();
                select('');
              }}
              onNodeClick={(_, item) => {
                if (choosing) connect(selected, item.id);
                else select(item.id);
              }}
              fitView
              key={scenario.id ?? 'new'}
            >
              <Controls />
              <Background />
            </ReactFlow>
          </QuickLink.Provider>
        </div>
        {link && origin ? (
          <fieldset className="inspector" key={link.id}>
            <legend>Enlace · {edgeNames[link.data!.kind]}</legend>
            <strong>
              {labelOf(link.source)} → {labelOf(link.target)}
            </strong>
            <label>
              Latencia (ms)
              <input
                type="number"
                min={0}
                max={5000}
                value={link.data?.latencyMs ?? 0}
                onChange={e => store.updateLink(link.id, { latencyMs: +e.target.value })}
              />
            </label>
            <label>
              Probabilidad de fallo (%)
              <input
                type="number"
                min={0}
                max={100}
                step="any"
                value={link.data?.failurePct ?? 0}
                onChange={e => store.updateLink(link.id, { failurePct: +e.target.value })}
              />
            </label>
            <small>
              La latencia se suma al viaje de ida. Si se agotan los 3 s, el paquete no llega al destino.
            </small>
            {policy === 'WEIGHTED' && (
              <label>
                Peso relativo
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={link.data?.weight ?? 1}
                  onChange={e => store.updateLink(link.id, { weight: +e.target.value })}
                />
              </label>
            )}
            {policy === 'BY_KEY' && (
              <label>
                Clave de petición
                <input
                  placeholder="Resto de claves"
                  maxLength={64}
                  value={link.data?.routeKey ?? ''}
                  onChange={e => store.updateLink(link.id, { routeKey: e.target.value.trim() || null })}
                />
              </label>
            )}
            <button onClick={() => select(link.source)}>Editar origen</button>
            <button onClick={() => store.changeEdges([{ id: link.id, type: 'remove' }])}>
              Eliminar enlace
            </button>
          </fieldset>
        ) : node ? (
          <fieldset key={node.id} className="inspector">
            <legend>Propiedades · {kinds[node.data.kind]}</legend>
            {!choosing && (
              <div className="connection-hint">
                {destinations.size ? (
                  <>
                    <small>
                      Pulsa + en un destino en verde para conectarlo. Pulsa el nodo para editarlo.
                    </small>
                    <button onClick={startConnection}>Conectar desde aquí</button>
                  </>
                ) : (
                  <small>
                    {node.data.kind === 'database' || node.data.kind === 'external'
                      ? 'Este nodo solo recibe conexiones.'
                      : store.edges.length >= 40
                        ? 'Has alcanzado el límite de 40 enlaces.'
                        : 'Sin destinos disponibles en el lienzo.'}
                  </small>
                )}
              </div>
            )}
            <details className="node-purpose">
              <summary>¿Para qué sirve este nodo?</summary>
              <p>{nodePurpose[node.data.kind]}</p>
            </details>
            <NodeField field="label">
              <input
                value={node.data.label}
                onChange={e =>
                  store.update(node.id, {
                    label: e.target.value
                  })
                }
              />
            </NodeField>
            {node.data.kind === 'external' && (
              <>
                <NodeField field="apiMode">
                  <select
                    value={node.data.apiMode ?? 'SIMULATED'}
                    onChange={e =>
                      store.update(node.id, { apiMode: e.target.value as FlowNode['data']['apiMode'] })
                    }
                  >
                    <option value="SIMULATED">Simulado</option>
                    <option value="OPEN_METEO">Real · Open-Meteo</option>
                  </select>
                </NodeField>
                {node.data.apiMode === 'OPEN_METEO' && (
                  <>
                    <NodeField field="city">
                      <select
                        value={node.data.city ?? 'bilbao'}
                        onChange={e =>
                          store.update(node.id, { city: e.target.value as FlowNode['data']['city'] })
                        }
                      >
                        <option value="bilbao">Bilbao</option>
                        <option value="madrid">Madrid</option>
                        <option value="vitoria">Vitoria</option>
                      </select>
                    </NodeField>
                    <small>
                      Tiempo real a 1×. El laboratorio permite una consulta cada 5 s entre todas las
                      ejecuciones. Las demás se marcan como limitadas.
                    </small>
                  </>
                )}
              </>
            )}
            {node.data.kind === 'generator' ? (
              <>
                <NodeField field="pattern">
                  <select
                    value={node.data.pattern ?? 'RANDOM'}
                    onChange={e =>
                      store.update(node.id, { pattern: e.target.value as FlowNode['data']['pattern'] })
                    }
                  >
                    <option value="RANDOM">Aleatorio</option>
                    <option value="PERIODIC">Periódico</option>
                  </select>
                </NodeField>
                {node.data.pattern === 'PERIODIC' ? (
                  <NodeField field="intervalSeconds">
                    <input
                      type="number"
                      min={1}
                      max={600}
                      step="any"
                      value={node.data.intervalSeconds ?? 60}
                      onChange={e => store.update(node.id, { intervalSeconds: +e.target.value })}
                    />
                  </NodeField>
                ) : (
                  <NodeField field="requestsPerSecond">
                    <input
                      type="number"
                      min={0.1}
                      max={100}
                      step="any"
                      value={node.data.requestsPerSecond}
                      onChange={e => store.update(node.id, { requestsPerSecond: +e.target.value })}
                    />
                  </NodeField>
                )}
              </>
            ) : (
              (['capacity', 'queueLimit', 'serviceMs'] as const).map(key =>
                key === 'serviceMs' && node.data.apiMode === 'OPEN_METEO' ? null : (
                  <NodeField key={key} field={key}>
                    <input
                      type="number"
                      value={node.data[key]}
                      onChange={e => store.update(node.id, { [key]: +e.target.value })}
                    />
                  </NodeField>
                )
              )
            )}
            {node.data.kind === 'generator' && (
              <NodeField field="requestKeys">
                <input
                  key={node.id}
                  defaultValue={(node.data.requestKeys ?? ['weather']).join(', ')}
                  onBlur={e =>
                    store.update(node.id, { requestKeys: e.target.value.split(',').map(s => s.trim()) })
                  }
                />
              </NodeField>
            )}
            {node.data.kind === 'generator' && (
              <NodeField field="requestPriority">
                <input
                  type="number"
                  min={0}
                  max={9}
                  value={node.data.requestPriority ?? 1}
                  onChange={e => store.update(node.id, { requestPriority: +e.target.value })}
                />
              </NodeField>
            )}
            {node.data.kind !== 'generator' && (
              <NodeField field="queuePolicy">
                <select
                  value={node.data.queuePolicy ?? 'FIFO'}
                  onChange={e =>
                    store.update(node.id, { queuePolicy: e.target.value as 'FIFO' | 'PRIORITY' })
                  }
                >
                  <option>FIFO</option>
                  <option>PRIORITY</option>
                </select>
              </NodeField>
            )}
            {(node.data.kind === 'gateway' || node.data.kind === 'service') && (
              <NodeField field="balancePolicy">
                <select
                  value={node.data.balancePolicy ?? 'ROUND_ROBIN'}
                  onChange={e =>
                    store.update(node.id, {
                      balancePolicy: e.target.value as typeof node.data.balancePolicy
                    })
                  }
                >
                  <option>ROUND_ROBIN</option>
                  <option>LEAST_CONNECTIONS</option>
                  {node.data.kind === 'gateway' && (
                    <>
                      <option value="WEIGHTED">Por pesos</option>
                      <option value="BY_KEY">Por clave</option>
                    </>
                  )}
                </select>
              </NodeField>
            )}
            {node.data.kind === 'gateway' && (
              <>
                {node.data.balancePolicy === 'BY_KEY' && (
                  <small>Asigna una clave del generador a cada salida. Deja una vacía para el resto.</small>
                )}
                {node.data.balancePolicy === 'WEIGHTED' && (
                  <small>La probabilidad de cada salida es su peso dividido entre la suma de pesos.</small>
                )}
                {exits.map(e => (
                  <button key={e.id} onClick={() => inspectLink(e.id)}>
                    Enlace a {labelOf(e.target)}
                    {node.data.balancePolicy === 'WEIGHTED' && ' · peso ' + (e.data?.weight ?? 1)}
                    {node.data.balancePolicy === 'BY_KEY' && ' · ' + (e.data?.routeKey || 'Resto')}
                  </button>
                ))}
              </>
            )}
            {node.data.kind === 'service' && (
              <NodeField field="replicas">
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={node.data.replicas ?? 1}
                  onChange={e => store.update(node.id, { replicas: +e.target.value })}
                />
              </NodeField>
            )}
            {node.data.kind === 'cache' && (
              <>
                <NodeField field="cachePolicy">
                  <select
                    value={node.data.cachePolicy ?? 'LRU'}
                    onChange={e => store.update(node.id, { cachePolicy: e.target.value as 'LRU' | 'FIFO' })}
                  >
                    <option>LRU</option>
                    <option>FIFO</option>
                  </select>
                </NodeField>
                <NodeField field="cacheCapacity">
                  <input
                    type="number"
                    min={1}
                    max={1024}
                    value={node.data.cacheCapacity ?? 8}
                    onChange={e => store.update(node.id, { cacheCapacity: +e.target.value })}
                  />
                </NodeField>
              </>
            )}

            <button onClick={removeNode}>Quitar nodo</button>
          </fieldset>
        ) : (
          <aside className="inspector">
            <h2>Propiedades</h2>
            <small>Selecciona un nodo o una línea para editar sus propiedades.</small>
            <div className="node-index">
              {store.edges.map(e => (
                <button key={e.id} onClick={() => inspectLink(e.id)}>
                  {labelOf(e.source)} → {labelOf(e.target)}
                </button>
              ))}
              {store.nodes.map(n => (
                <button key={n.id} onClick={() => select(n.id)}>
                  <Icon name={n.data.kind} />
                  {n.data.label}
                </button>
              ))}
            </div>
          </aside>
        )}
      </div>
      <div className="actions link-tools">
        <small>
          {store.nodes.length} / 20 nodos · {store.edges.length} / 40 enlaces
        </small>
        <div className="field">
          <label htmlFor="editor-origen">Origen</label>
          <select
            id="editor-origen"
            value={nodeId ?? ''}
            onChange={e => {
              cancelConnection();
              select(e.target.value);
            }}
          >
            <option value="">Seleccionar</option>
            {store.nodes.map(n => (
              <option key={n.id} value={n.id}>
                {n.data.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="editor-destino">Destino</label>
          <select
            id="editor-destino"
            disabled={!destinations.size}
            value={destinations.has(target) ? target : ''}
            onChange={e => setTarget(e.target.value)}
          >
            <option value="">Seleccionar</option>
            {store.nodes
              .filter(n => destinations.has(n.id))
              .map(n => (
                <option key={n.id} value={n.id}>
                  {n.data.label}
                </option>
              ))}
          </select>
        </div>
        <button disabled={!destinations.has(target)} onClick={() => connect(selected, target)}>
          Conectar
        </button>
      </div>
    </section>
  );
}
