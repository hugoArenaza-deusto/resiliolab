import { useEffect, useMemo, useRef, useState } from 'react';
import { ParallelReplay } from './ParallelReplay';
import { HistoryChart } from './HistoryChart';
import { kinds } from './editorStore';
import { fields } from './NodeField';
import { describe, outcome, samplesFor, seconds, type Result } from './experimentData';

const names: Record<string, string> = {
  BY_KEY: 'Por clave',
  WEIGHTED: 'Por pesos',
  RANDOM: 'Aleatorio',
  PERIODIC: 'Periódico',
  SIMULATED: 'Simulado',
  OPEN_METEO: 'Open-Meteo',
  FIFO: 'Por orden de llegada',
  PRIORITY: 'Por prioridad',
  ROUND_ROBIN: 'Por turnos',
  LEAST_CONNECTIONS: 'Menor carga',
  LRU: 'Se retira la clave que lleva más tiempo sin usarse'
};

function display(value: unknown) {
  if (Array.isArray(value)) return value.join(', ');
  if (value == null) return 'Por defecto';
  return Object.hasOwn(names, String(value)) ? names[String(value)] : String(value);
}

type Change = [string, string, string];

function changes(a: Result, b: Result) {
  const left = a.initialSnapshot,
    right = b.initialSnapshot;
  const settings: Change[] = [];
  if (a.seed !== b.seed) settings.push(['Semilla', String(a.seed), String(b.seed)]);
  const spike = (s: typeof left) =>
    s.config.spikeWindow
      ? seconds(s.config.spikeWindow.start) + ' a ' + seconds(s.config.spikeWindow.end)
      : 'Sin pico';
  if (spike(left) !== spike(right)) settings.push(['Pico programado', spike(left), spike(right)]);
  if (left.config.maxSimulationSeconds !== right.config.maxSimulationSeconds)
    settings.push([
      'Duración prevista',
      seconds(left.config.maxSimulationSeconds),
      seconds(right.config.maxSimulationSeconds)
    ]);

  const nodes: Change[] = [];
  const [first, second] = [left, right].map(s => new Map(s.topology.nodes.map(n => [n.id, n])));
  const onlyA = [...first.values()].filter(n => !second.has(n.id));
  const onlyB = [...second.values()].filter(n => !first.has(n.id));
  if (onlyA.length || onlyB.length)
    nodes.push([
      'Nodos exclusivos',
      onlyA.map(n => n.label).join(', ') || '—',
      onlyB.map(n => n.label).join(', ') || '—'
    ]);
  for (const [id, x] of first) {
    const y = second.get(id);
    if (!y) continue;
    const label = x.label === y.label ? x.label : x.label + ' / ' + y.label;
    if (x.kind !== y.kind) nodes.push([label + ' · Tipo', kinds[x.kind], kinds[y.kind]]);
    for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
      if (JSON.stringify(x[key]) !== JSON.stringify(y[key]))
        nodes.push([label + ' · ' + fields[key].title, display(x[key]), display(y[key])]);
    }
  }
  for (const a of left.topology.edges) {
    const b = right.topology.edges.find(e => e.source === a.source && e.target === a.target);
    if (!b) continue;
    const label = first.get(a.source)?.label + ' → ' + first.get(a.target)?.label;
    const compare = (field: string, x: string | number, y: string | number) => {
      if (x !== y) nodes.push([label + ' · ' + field, String(x), String(y)]);
    };
    compare('Latencia (ms)', a.latencyMs ?? 0, b.latencyMs ?? 0);
    compare('Fallo (%)', a.failurePct ?? 0, b.failurePct ?? 0);
    compare('Peso', a.weight ?? 1, b.weight ?? 1);
    compare('Clave', a.routeKey ?? 'Resto', b.routeKey ?? 'Resto');
  }
  const routes = (s: typeof left) => s.topology.edges.map(e => [e.source, e.target, e.kind]);
  const wiring = JSON.stringify(routes(left)) !== JSON.stringify(routes(right));
  return { settings, nodes, wiring };
}

function actions(run: Result, until: number) {
  return run.events
    .filter(
      e =>
        e.simulationTime <= until &&
        e.type !== 'COMMAND_REJECTED' &&
        (e.payload.parameters?.crisis || e.payload.parameters?.defense)
    )
    .map(e => ({ time: e.simulationTime, label: describe(e, run.initialSnapshot) }));
}

function Differences({ runs, reference, ends }: { runs: Result[]; reference: number; ends: number[] }) {
  const { settings, nodes, wiring } = changes(runs[0], runs[1]);
  const events = runs.map((r, i) => actions(r, ends[i]));
  const differentEvents = JSON.stringify(events[0]) !== JSON.stringify(events[1]);
  if (!settings.length && !nodes.length && !wiring && !differentEvents)
    return <p>Coinciden los ajustes, la arquitectura y las intervenciones del periodo.</p>;

  const headers = runs.map((r, i) => (
    <th key={r.id} scope="col">
      {'AB'[i]}
      {i === reference && ' · Referencia'}
    </th>
  ));
  function group(title: string, rows: Change[], connections = false) {
    if (!rows.length && !connections) return null;
    return (
      <details name="differences">
        <summary>
          {title}
          <small>
            {rows.length === 1
              ? rows[0][0]
              : rows.length
                ? rows.length + ' diferencias'
                : 'Conexiones distintas'}
          </small>
        </summary>
        {!!rows.length && (
          <table>
            <thead>
              <tr>
                <th scope="col">Propiedad</th>
                {headers}
              </tr>
            </thead>
            <tbody>
              {rows.map(([key, a, b], i) => (
                <tr key={i}>
                  <th scope="row">{key}</th>
                  <td>{a}</td>
                  <td>{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {connections && <p>Cambiaron las conexiones o su orden.</p>}
      </details>
    );
  }
  return (
    <div className="compare-changes">
      {group('Configuración', settings)}
      {group('Arquitectura', nodes, wiring)}
      {differentEvents && (
        <details name="differences">
          <summary>
            Intervenciones
            <small>
              A · {events[0].length} &nbsp; B · {events[1].length}
            </small>
          </summary>
          <div className="event-columns">
            {events.map((list, i) => (
              <div key={runs[i].id}>
                <strong>
                  {'AB'[i]} · {runs[i].name}
                </strong>
                {list.length ? (
                  <ol>
                    {list.map((event, j) => (
                      <li key={j}>
                        <span>{seconds(event.time)}</span>
                        {event.label}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p>Sin intervenciones.</p>
                )}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

const percent = (rate: number | null) =>
  rate === null
    ? 'Sin tráfico'
    : rate.toLocaleString('es-ES', { style: 'percent', maximumFractionDigits: 2 });

function difference(base: number | null, rate: number | null) {
  if (base === null || rate === null) return 'Faltan solicitudes para calcular la diferencia';
  const delta = (rate - base) * 100;
  if (!delta) return 'Mismo porcentaje de completadas';
  const amount =
    Math.abs(delta) < 0.01
      ? 'Menos de 0,01'
      : Math.abs(delta).toLocaleString('es-ES', { maximumFractionDigits: 2 });
  return (
    amount +
    (amount === '1' ? ' punto porcentual' : ' puntos porcentuales') +
    (delta > 0 ? ' más' : ' menos') +
    ' que la referencia'
  );
}

export function Comparison({ runs, back }: { runs: Result[]; back: () => void }) {
  const [reference, select] = useState(0);
  const [common, limit] = useState(false);
  const [metric, choose] = useState<'throughput' | 'p95Ms'>('throughput');
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.scrollIntoView();
  }, []);
  const full = useMemo(() => runs.map(samplesFor), [runs]);
  const ends = full.map(samples => samples.at(-1)!.simulationTime);
  const unequal = new Set(ends).size > 1;
  // Only compare actual, shared samples. Never interpolate counters at a fractional stop.
  const cutoff = useMemo(() => {
    const times = full.map(samples => new Set(samples.map(s => s.simulationTime)));
    return full[0].reduce(
      (last, s) => (times.every(t => t.has(s.simulationTime)) ? s.simulationTime : last),
      0
    );
  }, [full]);
  const series = useMemo(
    () =>
      runs.map((r, i) => ({
        name: r.name,
        metrics: common ? full[i].filter(s => s.simulationTime <= cutoff) : full[i]
      })),
    [runs, full, common, cutoff]
  );
  const rows = series.map(({ metrics }) => {
    const { simulationTime, metrics: counts } = metrics.at(-1)!;
    const peak = metrics.reduce((a, b) => (a.metrics.queueLength < b.metrics.queueLength ? b : a));
    return { counts, simulationTime, peak, ...outcome(counts) };
  });
  const differentLoad = rows.some(row => row.counts.generated !== rows[reference].counts.generated);
  const real = runs.some(run => run.initialSnapshot.topology.nodes.some(n => n.apiMode === 'OPEN_METEO'));

  return (
    <section ref={panel} className="workspace comparison">
      <button onClick={back}>← Cambiar selección</button>
      <h1>Resultados de la comparación</h1>
      <div className="compare-controls">
        <label>
          Experimento de referencia
          <select value={reference} onChange={e => select(Number(e.target.value))}>
            {runs.map((r, i) => (
              <option key={r.id} value={i}>
                {'AB'[i]} · {r.name} · {new Date(r.savedAt).toLocaleString('es-ES')}
              </option>
            ))}
          </select>
        </label>
        {unequal && (
          <label>
            Periodo que se compara
            <select value={common ? 'common' : 'full'} onChange={e => limit(e.target.value === 'common')}>
              <option value="full">Cada ejecución hasta su final</option>
              {cutoff > 0 && <option value="common">Todas hasta los {seconds(cutoff)}</option>}
            </select>
          </label>
        )}
      </div>
      <ParallelReplay
        key={String(common)}
        runs={runs}
        series={series}
        reference={reference}
        common={common}
      />
      <h2>Balance del periodo seleccionado</h2>
      <p>
        El porcentaje indica cuántas solicitudes se completaron de todas las generadas. Pasar del 80 % al 85 %
        supone ganar 5 puntos porcentuales.
      </p>
      {unequal && (
        <p className="compare-tip">
          {common
            ? 'Todas las series se cortan en la última muestra común. Las solicitudes en curso aún podían terminar después.'
            : 'Las ejecuciones duraron tiempos distintos. ' +
              (cutoff > 0
                ? 'Elige el mismo periodo para comparar el mismo tiempo de actividad.'
                : 'No hay una muestra común después del inicio. Prueba con ejecuciones más largas.')}
        </p>
      )}
      <div className="compare-rows">
        {runs.map((run, i) => {
          const { counts, simulationTime, rate, lost, pending, losses, peak } = rows[i];
          const isBase = i === reference;
          return (
            <article key={run.id} className={isBase ? 'reference' : ''}>
              <div className="heading">
                <h3>
                  {'AB'[i]} · {run.name}
                </h3>
                <strong>{percent(rate)}</strong>
              </div>
              <small>
                {new Date(run.savedAt).toLocaleString('es-ES')} · Semilla {run.seed} ·{' '}
                {seconds(simulationTime)}
                {common && ' de ' + seconds(ends[i])}
              </small>
              <div className="distribution" aria-hidden="true">
                <span style={{ flex: counts.completed }} />
                <span style={{ flex: lost }} />
                <span style={{ flex: pending }} />
              </div>
              <div className="breakdown">
                <span>
                  {counts.completed} de {counts.generated} completadas
                </span>
                <span>{lost} fallidas o rechazadas</span>
                <span>{pending} en curso</span>
              </div>
              <b>{isBase ? 'Referencia' : difference(rows[reference].rate, rate)}</b>
              <details>
                <summary>Ver fallos, colas y tiempo de respuesta</summary>
                {lost ? (
                  <ul>
                    {losses.map(([key, text]) => (
                      <li key={key}>
                        {counts[key]} {text}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No se registraron fallos ni rechazos.</p>
                )}
                <p>
                  {peak.metrics.queueLength
                    ? 'Mayor cola observada en el sistema · ' +
                      peak.metrics.queueLength +
                      ' solicitudes a los ' +
                      seconds(peak.simulationTime)
                    : 'No hubo cola en las muestras guardadas.'}
                </p>
                <p>
                  {counts.p95Ms == null
                    ? 'Sin respuestas en el último segundo para calcular el p95.'
                    : 'En el último segundo, al menos el 95 % de las respuestas tardó ' +
                      counts.p95Ms.toLocaleString('es-ES') +
                      ' ms o menos.'}
                </p>
              </details>
            </article>
          );
        })}
      </div>
      <h2>¿Qué cambió respecto a la referencia?</h2>
      <Differences runs={runs} reference={reference} ends={rows.map(row => row.simulationTime)} />
      {(differentLoad || real) && (
        <p>
          <small>
            {differentLoad &&
              'La demanda fue distinta. Para aislar el efecto de un ajuste, mantén la misma carga. '}
            {real && 'El tiempo de respuesta de Open-Meteo puede variar incluso con la misma semilla.'}
          </small>
        </p>
      )}
      <h2>¿Cuándo se separaron los resultados?</h2>
      <figure>
        <div className="actions">
          <button aria-pressed={metric === 'throughput'} onClick={() => choose('throughput')}>
            Completadas por segundo
          </button>
          <button aria-pressed={metric === 'p95Ms'} onClick={() => choose('p95Ms')}>
            Tiempo de respuesta
          </button>
        </div>
        <figcaption>
          {metric === 'throughput'
            ? 'Cada punto cuenta las solicitudes completadas en el segundo anterior. Una línea más alta también puede deberse a una mayor demanda.'
            : 'Cada punto muestra el p95 del último segundo. Si marca 200 ms, al menos el 95 % de las respuestas tardó 200 ms o menos. Un hueco dentro de una serie indica que no hubo respuestas.'}
        </figcaption>
        <HistoryChart runs={series} metric={metric} />
        <small>
          Pulsa un nombre de la leyenda para ocultar o mostrar su línea. Dos series idénticas se superponen.
        </small>
      </figure>
    </section>
  );
}
