import { useEffect, useState } from 'react';
import { HistoryChart } from './HistoryChart';
import { Replay, type Result } from './Replay';
import type { Metrics } from './Live';
import { api } from './api';

type Experiment = { id: string; name: string; savedAt: string; status: string; seed: number };
function CountsTable({rows}: {rows: {label: string; counts: Metrics}[]}) {
  return <div className="table-scroll"><table><thead><tr><th>Serie</th><th>Generadas</th><th>Completadas</th>
    <th>Timeouts</th><th>p95 último segundo (ms)</th></tr></thead>
    <tbody>{rows.map(({label, counts}) => <tr key={label}><th>{label}</th><td>{counts.generated}</td>
      <td>{counts.completed}</td><td>{counts.timedOut}</td><td>{counts.p95Ms?.toFixed(1) ?? '—'}</td></tr>)}</tbody></table></div>;
}

function differences(a: Result, b: Result) {
  const changes: string[] = [];
  if (a.seed !== b.seed) changes.push(`Semillas: ${a.seed} / ${b.seed}`);
  const left = a.initialSnapshot, right = b.initialSnapshot;
  if (left.config.maxSimulationSeconds !== right.config.maxSimulationSeconds) changes.push('Duraciones distintas');
  const ids = new Set([...left.topology.nodes, ...right.topology.nodes].map(n => n.id));
  for (const id of ids) {
    const first = left.topology.nodes.find(n => n.id === id), second = right.topology.nodes.find(n => n.id === id);
    if (!first || !second) { changes.push(`${id} solo aparece en ${first ? a.name : b.name}`); continue; }
    for (const field of Object.keys(first) as (keyof typeof first)[]) {
      if (field === 'position' || field === 'label') continue;
      if (JSON.stringify(first[field]) !== JSON.stringify(second[field])) {
        changes.push(`${first.label} · ${field}: ${first[field]} / ${second[field]}`);
      }
    }
  }
  if (JSON.stringify(left.topology.edges) !== JSON.stringify(right.topology.edges)) changes.push('Conexiones distintas');
  const interventions = (r: Result) => r.events.filter(e => ['COMMAND_APPLIED','state'].includes(e.type) && e.payload.parameters &&
    ('crisis' in e.payload.parameters || 'defense' in e.payload.parameters))
    .map(e => [e.simulationTime, e.payload.parameters]);
  if (JSON.stringify(interventions(a)) !== JSON.stringify(interventions(b))) changes.push('Las intervenciones o sus instantes difieren');
  return changes.length ? changes : ['Misma configuración e intervenciones'];
}

export function Experiments({back, compareMode}: {compareMode: boolean; back: () => void}) {
  const [items, setItems] = useState<Experiment[]>([]);
  const [selection, setSelection] = useState<string[]>([]);
  const [results, show] = useState<Result[]>([]);
  const [notice, report] = useState(''), [busy, setBusy] = useState(false);
  const refresh = async () => setItems(await api<Experiment[]>('/experiments'));
  useEffect(() => { void refresh().catch(e => report(e.message)); }, []);
  async function action(work: () => Promise<void>) {
    setBusy(true);
    report('');
    try { await work(); } catch (e) { report((e as Error).message); } finally { setBusy(false); }
  }
  const complete = items.filter(item => item.status === 'FINALIZED');
  const replay = results.length === 1 ? results[0] : undefined;
  if (replay) return <Replay run={replay} back={() => show([])} />;
  return <section className="workspace analysis"><button onClick={back}>Biblioteca</button><h1>{compareMode ? 'Comparar laboratorios' : 'Mis experimentos'}</h1>
    <button disabled={busy} onClick={() => action(refresh)}>Actualizar</button>
    <p>{items.length} de 10 experimentos guardados</p>
    {!compareMode && items.map(item => <article key={item.id}><div><h2>{item.name}</h2><small>{new Date(item.savedAt).toLocaleString()} · {item.status}</small></div>
      <div className="actions"><button disabled={busy || item.status !== 'FINALIZED'} onClick={() => action(async () => {
        show([await api<Result>('/experiments/' + item.id + '/replay')]);
      })}>Reproducir</button>
      <button disabled={busy || !['FINALIZED','INTERRUPTED'].includes(item.status)} onClick={() => action(async () => {
        if (confirm('¿Eliminar este experimento?')) {
          await api('/experiments/' + item.id, 'DELETE'); show([]); await refresh();
        }
      })}>Eliminar experimento</button></div></article>)}
    {compareMode && <fieldset className="comparison-picker" disabled={busy}><legend>Experimentos finalizados</legend>
      <small>Selecciona al menos dos ejecuciones guardadas. La primera será la referencia.</small>
      {complete.map(item => <label key={item.id}><input type="checkbox" value={item.id} checked={selection.includes(item.id)}
        onChange={e => { setSelection(e.target.checked ? [...selection, item.id] : selection.filter(id => id !== item.id)); show([]); }}/>
        {item.name} · {new Date(item.savedAt).toLocaleString()}</label>)}
      <button className="primary" disabled={selection.length < 2} onClick={() => action(async () => {
        show(await Promise.all(selection.map(id => api<Result>('/experiments/' + id + '/replay'))));
      })}>Comparar</button></fieldset>}
    <div>
    {results.length > 0 && <figure><figcaption>Solicitudes completadas por segundo</figcaption><HistoryChart runs={results} metric="throughput" /></figure>}
    {results.length >= 2 && <><figure><figcaption>Latencia p95</figcaption><HistoryChart runs={results} metric="p95Ms" /></figure><h2>Resultados de la comparación</h2>
      {results.slice(1).map((r, i) => <div key={r.id}><h3>1 · {results[0].name} frente a {i + 2} · {r.name}</h3>
        <ul>{differences(results[0], r).map(d => <li key={d}>{d}</li>)}</ul></div>)}
      <CountsTable rows={results.map((r, i) => ({label: (i + 1) + ' · ' + r.name + ' · semilla ' + r.seed, counts:r.summary}))} /></>}
    </div>
    <p role="status">{notice}</p></section>;
}
