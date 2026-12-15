import { LinkStats } from './LinkStats';
import { useEffect, useMemo, useState } from 'react';
import { HistoryChart } from './HistoryChart';
import { describe, outcome, samplesFor, seconds, type Result } from './experimentData';

export function Replay({ run, back }: { run: Result; back: () => void }) {
  const series = useMemo(() => [{ name: run.name, metrics: samplesFor(run) }], [run]);
  const samples = series[0].metrics;
  const last = samples.length - 1;
  const [index, setIndex] = useState(last);
  const [playing, play] = useState(false);
  const [metric, choose] = useState<'throughput' | 'p95Ms'>('throughput');
  const { simulationTime: time, metrics: m } = samples[index];
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    if (!playing) return;
    if (index === last) {
      play(false);
      return;
    }
    const timer = setTimeout(() => setIndex(index + 1), (samples[index + 1].simulationTime - time) * 1000);
    return () => clearTimeout(timer);
  }, [playing, index, last, samples, time]);
  function seek(i: number) {
    play(false);
    setIndex(i);
  }

  const total = run.summary;
  const { losses, lost, pending } = outcome(total);
  const peak = samples.reduce(
    (best, s, i) => (s.metrics.queueLength > samples[best].metrics.queueLength ? i : best),
    0
  );
  const peakQueue = samples[peak].metrics.queueLength;
  const nodes = run.initialSnapshot.topology.nodes.filter(n => m.nodes?.[n.id]);
  const waiting = nodes
    .filter(n => m.nodes[n.id].queued > 0)
    .sort((a, b) => m.nodes[b.id].queued - m.nodes[a.id].queued);
  const endLabel =
    run.finishReason === 'COMPLETED'
      ? 'Duración prevista alcanzada'
      : run.finishReason === 'CLIENT_DISCONNECTED'
        ? 'Fin por desconexión'
        : 'Fin manual';

  return (
    <section className="workspace playback">
      <button onClick={back}>← Mis experimentos</button>
      <h1>{run.name}</h1>
      <small>
        {new Date(run.savedAt).toLocaleString('es-ES')} · {endLabel} · {seconds(samples[last].simulationTime)}{' '}
        simulados · Semilla {run.seed}
      </small>
      <div className="outcome">
        <h2>Resultado final</h2>
        <strong>
          {total.generated
            ? `Se completaron ${total.completed} de ${total.generated} solicitudes`
            : 'No se generaron solicitudes'}
        </strong>
        {total.generated > 0 && (
          <>
            <div className="distribution" aria-hidden="true">
              <span style={{ flex: total.completed }} />
              <span style={{ flex: lost }} />
              <span style={{ flex: pending }} />
            </div>
            <div className="breakdown">
              <span>
                {total.completed} completadas (
                {(total.completed / total.generated).toLocaleString('es-ES', {
                  style: 'percent',
                  maximumFractionDigits: 1
                })}
                )
              </span>
              <span>{lost} fallidas o rechazadas</span>
              <span>{pending} en curso al finalizar</span>
            </div>
            {lost > 0 && (
              <ul>
                {losses.map(([key, text]) => (
                  <li key={key}>
                    <b>{total[key]}</b> {text}
                  </li>
                ))}
              </ul>
            )}
            {pending > 0 && (
              <small>
                Las solicitudes en curso seguían esperando o procesándose cuando terminó la ejecución.
              </small>
            )}
          </>
        )}
      </div>
      <div className="heading">
        <h2>Explorar la ejecución</h2>
        {peakQueue > 0 && (
          <button onClick={() => seek(peak)}>
            Mayor cola observada · {peakQueue} en espera a los {seconds(samples[peak].simulationTime)}
          </button>
        )}
      </div>
      <div className="transport">
        <button
          className="primary"
          disabled={!last}
          onClick={() => {
            if (index === last) setIndex(0);
            play(!playing);
          }}
        >
          {playing ? 'Pausar' : index === last ? 'Desde el inicio' : 'Continuar'}
        </button>
        <label>
          Tiempo simulado · {seconds(time)}
          <input
            type="range"
            min="0"
            max={last}
            value={index}
            aria-valuetext={seconds(time)}
            onChange={e => seek(+e.target.value)}
          />
        </label>
        <button onClick={() => seek(last)} disabled={index === last}>
          Ir al final
        </button>
      </div>
      <div className="replay-grid">
        <figure>
          <figcaption>La línea vertical marca el instante seleccionado.</figcaption>
          <div className="actions">
            <button aria-pressed={metric === 'throughput'} onClick={() => choose('throughput')}>
              Completadas por segundo
            </button>
            <button aria-pressed={metric === 'p95Ms'} onClick={() => choose('p95Ms')}>
              Tiempo de respuesta
            </button>
          </div>
          <HistoryChart runs={series} metric={metric} time={time} />
        </figure>
        <aside>
          <h2>A los {seconds(time)}</h2>
          <p>
            Hasta aquí se completaron{' '}
            <b>
              {m.completed} de {m.generated}
            </b>{' '}
            solicitudes.
          </p>
          <p>
            En el último segundo se completaron <b>{m.throughput}</b>.
          </p>
          <p>
            {m.p95Ms == null ? (
              'Sin respuestas para calcular la latencia en ese intervalo.'
            ) : (
              <>
                Al menos el 95 % de esas respuestas tardó{' '}
                <b>{m.p95Ms.toLocaleString('es-ES', { maximumFractionDigits: 2 })} ms</b> o menos. Ese umbral
                se llama p95.
              </>
            )}
          </p>
          <p>
            {waiting.length ? (
              <>
                En cola · <b>{m.queueLength}</b>. El nodo con más solicitudes en espera es{' '}
                <b>{waiting[0].label}</b> ({m.nodes[waiting[0].id].queued}).
              </>
            ) : (
              'No hay solicitudes en cola.'
            )}
          </p>
        </aside>
      </div>
      {nodes.length > 0 && (
        <details>
          <summary>Actividad de cada nodo a los {seconds(time)}</summary>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Nodo</th>
                  <th>Estado</th>
                  <th>Procesando</th>
                  <th>En cola</th>
                  <th>Visitas acumuladas</th>
                </tr>
              </thead>
              <tbody>
                {nodes.map(n => {
                  const node = m.nodes[n.id];
                  return (
                    <tr key={n.id}>
                      <th>{n.label}</th>
                      <td data-label="Estado">
                        {node.down ? 'Caído' : node.degraded ? 'Con retraso' : 'Disponible'}
                      </td>
                      <td data-label="Procesando">{node.active}</td>
                      <td data-label="En cola">{node.queued}</td>
                      <td data-label="Visitas acumuladas">{node.visits}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <h2>Cronología de eventos</h2>
      <small>Elige un evento para ver la primera muestra guardada a partir de ese momento.</small>
      <ol>
        {run.events.map(e => (
          <li key={e.sequence}>
            <button onClick={() => seek(samples.findIndex(s => s.simulationTime >= e.simulationTime))}>
              <b>{seconds(e.simulationTime)}</b> {describe(e, run.initialSnapshot)}
            </button>
          </li>
        ))}
      </ol>
      {!!run.observations?.length && (
        <details>
          <summary>Consultas de Open-Meteo · {run.observations.length}</summary>
          {run.observations.map((o, i) => (
            <p key={i}>
              {new Date(o.observedAt).toLocaleString('es-ES')} ·{' '}
              {o.cached ? 'En caché' : 'Consulta al proveedor'} · HTTP {o.httpStatus} · {o.responseTimeMs} ms
            </p>
          ))}
        </details>
      )}
      {m.links && (
        <details>
          <summary>Actividad de los enlaces</summary>
          <LinkStats graph={run.initialSnapshot.topology} metrics={m} />
        </details>
      )}
    </section>
  );
}
