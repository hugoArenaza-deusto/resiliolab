import { useContext, useEffect, useRef, useState } from 'react';
import { Background, Controls, ReactFlow, type ReactFlowInstance } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ThemeContext } from './theme';
import { Icon } from './Icons';
import { api } from './api';
import { kinds, useEditor, type FlowNode, type Kind, type Scenario } from './editorStore';
export function Editor({
  scenario,
  done, simulate, observeWeather, setObserveWeather,
  back
}: {
  scenario: Scenario;
  observeWeather: boolean;
  setObserveWeather: (value: boolean) => void;
  simulate: (s: Scenario) => Promise<void>;
  done: (s: Scenario) => void;
  back: () => void;
}) {
  const theme = useContext(ThemeContext);
  const store = useEditor();
  const [name, setName] = useState(scenario.name),
    [config, setConfig] = useState(scenario.config);
  const flow = useRef<Pick<ReactFlowInstance<FlowNode>, 'screenToFlowPosition'> | null>(null);
  const [selected, select] = useState('');
  const [source, setSource] = useState(''),
    [target, setTarget] = useState(''),
    [message, report] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    useEditor.getState().load(scenario.topology);
  }, [scenario]);
  const node = store.nodes.find(n => n.id === selected);
  async function save(start = false) {
    setBusy(true);
    try {
      const data = {
        name,
        config,
        topology: store.graph()
      };
      const saved = await api<Scenario>(scenario.id ? '/scenarios/' + scenario.id : '/scenarios', scenario.id ? 'PATCH' : 'POST', data);
      if (start) await simulate(saved);
      else done(saved);
    } catch (e) {
      report((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const connect = (a: string, b: string) => report(store.connect(a, b) ?? 'Conexión añadida');
  return <section className="workspace editor"><button onClick={back}>Biblioteca</button><h1>Editor de escenario</h1>
    <div className="actions"><label>Nombre<input value={name} maxLength={100} onChange={e => setName(e.target.value)} /></label>
    <label>Semilla<input type="number" min="0" value={config.seed} onChange={e => setConfig({
          ...config,
          seed: +e.target.value
        })} /></label>
    <label>Duración (s)<input type="number" min="1" max="600" value={config.maxSimulationSeconds} onChange={e => setConfig({
          ...config,
          maxSimulationSeconds: +e.target.value
        })} /></label></div>
    <label><input type="checkbox" checked={!!config.spikeWindow} onChange={e => setConfig({...config,
      spikeWindow: e.target.checked ? {start: 0, end: Math.min(10, config.maxSimulationSeconds)} : null})} />
      Programar el mismo pico de tráfico en cada ejecución</label>
    {config.spikeWindow && <div className="actions">{(['start', 'end'] as const).map(key =>
      <label key={key}>{key === 'start' ? 'Inicio del pico (s)' : 'Fin del pico (s)'}<input type="number"
        value={config.spikeWindow![key]} min={key === 'start' ? 0 : 1} max={config.maxSimulationSeconds}
        onChange={e => setConfig({...config, spikeWindow: {...config.spikeWindow!, [key]: +e.target.value}})} /></label>)}</div>}
    <fieldset className="palette"><legend>Componentes</legend><small>Arrastra al lienzo o pulsa para añadir.</small>
      {(Object.keys(kinds) as Kind[]).map(kind => <button key={kind} disabled={store.nodes.length >= 20}
        draggable={store.nodes.length < 20} onDragStart={e => { e.dataTransfer.setData('application/resiliolab-node', kind); e.dataTransfer.effectAllowed = 'copy'; }}
        onClick={() => store.add(kind)}><Icon name={kind}/>{kinds[kind]}</button>)}</fieldset>
    <div className="editor-grid"><div className="canvas"><ReactFlow onInit={instance => { flow.current = instance; }}
      onDragOver={e => { if (e.dataTransfer.types.includes('application/resiliolab-node')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }}
      onDrop={e => {
        e.preventDefault();
        const kind = e.dataTransfer.getData('application/resiliolab-node');
        if (Object.hasOwn(kinds, kind) && flow.current) store.add(kind as Kind, flow.current.screenToFlowPosition({x: e.clientX, y: e.clientY}));
      }} colorMode={theme} nodes={store.nodes} edges={store.edges} onNodesChange={store.changeNodes} onEdgesChange={store.changeEdges} onConnect={c => connect(c.source, c.target)} onNodeClick={(_, n) => select(n.id)} fitView key={scenario.id ?? 'new'}><Controls /><Background /></ReactFlow></div>
    {node ? <fieldset className="inspector"><legend>Propiedades · {kinds[node.data.kind]}</legend><label>Etiqueta<input value={node.data.label} onChange={e => store.update(node.id, {
          label: e.target.value
        })} /></label>
    {(node.data.kind === 'generator' ? (['requestsPerSecond'] as const) : (['capacity', 'queueLimit', 'serviceMs'] as const)).map(key => <label key={key}>{{
          requestsPerSecond: 'Solicitudes/s',
          capacity: 'Plazas',
          queueLimit: 'Límite de cola',
          serviceMs: 'Servicio (ms)'
        }[key]}<input type="number" value={node.data[key]} onChange={e => store.update(node.id, {
          [key]: +e.target.value
        })} /></label>)}
    {node.data.kind === 'generator' && <label>Secuencia de claves (separadas por comas)<input
      key={node.id} defaultValue={(node.data.requestKeys ?? ['weather']).join(', ')}
      onBlur={e => store.update(node.id, {requestKeys: e.target.value.split(',').map(s => s.trim())})} /></label>}
    {node.data.kind === 'generator' && <label>Prioridad (0 es la más alta)<input type="number" min={0} max={9}
      value={node.data.requestPriority ?? 1} onChange={e => store.update(node.id, {requestPriority: +e.target.value})}/></label>}
    {node.data.kind !== 'generator' && <label>Cola<select value={node.data.queuePolicy ?? 'FIFO'}
      onChange={e => store.update(node.id, {queuePolicy: e.target.value as 'FIFO' | 'PRIORITY'})}>
      <option>FIFO</option><option>PRIORITY</option></select></label>}
    {(node.data.kind === 'gateway' || node.data.kind === 'service') && <label>Balanceo<select
      value={node.data.balancePolicy ?? 'ROUND_ROBIN'}
      onChange={e => store.update(node.id, {balancePolicy: e.target.value as 'ROUND_ROBIN' | 'LEAST_CONNECTIONS'})}>
      <option>ROUND_ROBIN</option><option>LEAST_CONNECTIONS</option></select></label>}
    {node.data.kind === 'service' && <label>Réplicas<input type="number" min={1} max={16}
      value={node.data.replicas ?? 1} onChange={e => store.update(node.id, {replicas: +e.target.value})}/></label>}
    {node.data.kind === 'cache' && <>
      <label>Política de caché<select value={node.data.cachePolicy ?? 'LRU'}
        onChange={e => store.update(node.id, {cachePolicy: e.target.value as 'LRU' | 'FIFO'})}>
        <option>LRU</option><option>FIFO</option></select></label>
      <label>Capacidad en claves<input type="number" min={1} max={1024} value={node.data.cacheCapacity ?? 8}
        onChange={e => store.update(node.id, {cacheCapacity: +e.target.value})} /></label></>}
    <button onClick={() => store.changeNodes([{
        id: node.id,
        type: 'remove'
      }])}>Quitar nodo</button></fieldset> : <aside className="inspector"><h2>Propiedades</h2><p>Selecciona un nodo del grafo para editar sus propiedades.</p></aside>}</div>
    <div className="actions"><div className="field"><label htmlFor="editor-origen">Origen</label><select id="editor-origen" value={source} onChange={e => setSource(e.target.value)}><option value="">Seleccionar</option>{store.nodes.map(n => <option key={n.id} value={n.id}>{n.data.label}</option>)}</select></div>
    <div className="field"><label htmlFor="editor-destino">Destino</label><select id="editor-destino" value={target} onChange={e => setTarget(e.target.value)}><option value="">Seleccionar</option>{store.nodes.map(n => <option key={n.id} value={n.id}>{n.data.label}</option>)}</select></div>
    <button disabled={!source || !target} onClick={() => connect(source, target)}>Conectar</button></div>

    <label><input type="checkbox" checked={observeWeather} onChange={e => setObserveWeather(e.target.checked)}/>Incluir la consulta de Open-Meteo como paquete #1 (inicio a 0,01×)</label>
    <button className="primary" disabled={busy || !name.trim()} onClick={() => save()}>Guardar escenario</button> <button disabled={busy || !name.trim()} onClick={() => save(true)}>Guardar y simular</button><p role="status">{message}</p>
  </section>;
}
