import { useEffect, useState } from 'react';
import { HistoryChart } from './HistoryChart';
import type { Scenario } from './editorStore';
import { api } from './api';

type Experiment = { id: string; name: string; savedAt: string; status: string; seed: number };
type Counts = {throughput: number; generated: number; completed: number; timedOut: number; p95Ms: number | null};
type Sample = {simulationTime: number; metrics: Counts};
type Result = Experiment & {initialSnapshot: Scenario; summary: Counts; metrics: Sample[];
  events: {sequence: number; simulationTime: number; type: string;
          payload: {command?: string; parameters?: Record<string, unknown>}}[];
  observations?: {provider: string; observedAt: string; responseTimeMs: number}[]};

function CountsTable({rows}: {rows: {label: string; counts: Counts}[]}) {
  return <table><thead><tr><th>Serie</th><th>Generadas</th><th>Completadas</th>
    <th>Timeouts</th><th>p95 último segundo (ms)</th></tr></thead>
    <tbody>{rows.map(({label, counts}) => <tr key={label}><th>{label}</th><td>{counts.generated}</td>
      <td>{counts.completed}</td><td>{counts.timedOut}</td><td>{counts.p95Ms?.toFixed(1) ?? '—'}</td></tr>)}</tbody></table>;
}

function differences(a: Result, b: Result) {
  const changes: string[] = [];
  if (a.seed !== b.seed) changes.push(`Semillas: ${a.seed} / ${b.seed}`);
  const left = a.initialSnapshot, right = b.initialSnapshot;
  if (left.config.maxSimulationSeconds !== right.config.maxSimulationSeconds) changes.push('Duraciones distintas');
  const ids = new Set([...left.topology.nodes, ...right.topology.nodes].map(n => n.id));
  for (const id of ids) {
    const first = left.topology.nodes.find(n => n.id === id), second = right.topology.nodes.find(n => n.id === id);
    if (!first || !second) { changes.push(`${id} solo aparece en ${first ? 'A' : 'B'}`); continue; }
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

export function Experiments({back}: {back: () => void}) {
  const [items, setItems] = useState<Experiment[]>([]);
  const [a, setA] = useState(''), [b, setB] = useState('');
  const [results, show] = useState<Result[]>([]), [index, scrub] = useState(0);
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
  const endTime = replay?.events.at(-1)?.simulationTime ?? 0;
  const hasFinalPoint = !!replay && endTime > (replay.metrics.at(-1)?.simulationTime ?? -1);
  const sample = replay?.metrics[index] ?? (replay && hasFinalPoint
    ? {simulationTime: endTime, metrics: replay.summary} : undefined);
  return <section><button onClick={back}>Biblioteca</button><h1>Mis experimentos</h1>
    <button disabled={busy} onClick={() => action(refresh)}>Actualizar</button>
    <p>{items.length} de 10 experimentos guardados</p>
    {items.map(item => <article key={item.id}><div><h2>{item.name}</h2><small>{new Date(item.savedAt).toLocaleString()} · {item.status}</small></div>
      <div className="actions"><button disabled={busy || item.status !== 'FINALIZED'} onClick={() => action(async () => {
        show([await api<Result>('/experiments/' + item.id + '/replay')]); scrub(0);
      })}>Reproducir</button>
      <button disabled={busy || !['FINALIZED','INTERRUPTED'].includes(item.status)} onClick={() => action(async () => {
        if (confirm('¿Eliminar este experimento?')) {
          await api('/experiments/' + item.id, 'DELETE'); show([]); await refresh();
        }
      })}>Eliminar experimento</button></div></article>)}
    {complete.length > 1 && <fieldset><legend>Comparación A/B</legend>
      {([{name:'A',value:a,set:setA},{name:'B',value:b,set:setB}]).map(({name,value,set}) =>
        <label key={name}>Experimento {name}<select value={value} onChange={e => set(e.target.value)}>
          <option value="">Seleccionar</option>{complete.map(i => <option key={i.id} value={i.id}>{i.name} · {i.savedAt}</option>)}
        </select></label>)}
      <button disabled={busy || !a || !b || a === b} onClick={() => action(async () => {
        show(await api<Result[]>('/experiments/compare?a=' + a + '&b=' + b));
      })}>Comparar</button></fieldset>}
    {results.length > 0 && <HistoryChart runs={results} />}
    {results.length === 2 && <><h2>Resultados A/B</h2>
      <ul>{differences(results[0], results[1]).map(d => <li key={d}>{d}</li>)}</ul>
      <CountsTable rows={results.map((r, i) => ({label: (i === 0 ? 'A' : 'B') + ' · ' + r.name + ' · semilla ' + r.seed, counts:r.summary}))} /></>}
    {replay && <><h2>Replay · {replay.name}</h2>
      {sample && <><label>Tiempo simulado · {sample.simulationTime} s<input type="range" min="0" max={replay.metrics.length - 1 + Number(hasFinalPoint)}
        value={index} onChange={e => scrub(+e.target.value)} /></label>
        <CountsTable rows={[{label:sample.simulationTime + ' s', counts:sample.metrics}]} /></>}
      <ol>{replay.events.filter(e => e.simulationTime <= (sample?.simulationTime ?? Infinity)).map(e =>
        <li key={e.sequence}>{e.simulationTime.toFixed(2)} s · {e.payload.command ?? e.type} {e.payload.parameters && JSON.stringify(e.payload.parameters)}</li>)}</ol>
      {replay.observations?.map(o => <p key={o.observedAt}>{o.provider} · {o.observedAt} · {o.responseTimeMs} ms HTTP</p>)}</>}
    <p role="status">{notice}</p></section>;
}
