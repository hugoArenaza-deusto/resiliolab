import { useEffect, useState } from 'react';
import { TopologyPreview } from './TopologyPreview';
import { describe, outcome, seconds, type Result } from './experimentData';

type Props = {
  runs: Result[];
  series: { metrics: Result['metrics'] }[];
  reference: number;
  common: boolean;
};

function latest<T extends { simulationTime: number }>(items: T[], time: number): T | undefined {
  let lo = 0,
    hi = items.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (items[mid].simulationTime <= time) lo = mid + 1;
    else hi = mid;
  }
  return items[lo - 1];
}

export function ParallelReplay({ runs, series, reference, common }: Props) {
  const end = Math.max(...series.map(s => s.metrics.at(-1)!.simulationTime));
  const [time, seek] = useState(0);
  const [playing, play] = useState(end > 0);
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = ((now - last) * speed) / 1000;
      last = now;
      seek(t => Math.min(end, t + elapsed));
    }, 100);
    return () => clearInterval(timer);
  }, [playing, speed, end]);
  useEffect(() => {
    if (time >= end) play(false);
  }, [time, end]);

  return (
    <div className="parallel">
      <div className="clock-bar">
        <button
          className="primary"
          disabled={!end}
          onClick={() => {
            if (time >= end) seek(0);
            play(!playing);
          }}
        >
          {playing ? 'Pausar' : time >= end ? 'Repetir' : 'Continuar'}
        </button>
        <button
          onClick={() => {
            play(false);
            seek(0);
          }}
        >
          Al inicio
        </button>
        <strong>
          {seconds(time === end ? end : Math.floor(time * 10) / 10)} / {seconds(end)}
        </strong>
        <input
          type="range"
          min="0"
          max={end}
          step="any"
          value={time}
          aria-label="Tiempo de ambas reproducciones"
          aria-valuetext={seconds(time)}
          onChange={e => {
            play(false);
            seek(Number(e.target.value));
          }}
        />
        <select
          aria-label="Velocidad de reproducción"
          value={speed}
          onChange={e => setSpeed(Number(e.target.value))}
        >
          {[0.5, 1, 2, 4, 8].map(v => (
            <option key={v} value={v}>
              {v.toLocaleString('es-ES')}×
            </option>
          ))}
        </select>
      </div>
      <div className="lanes">
        {runs.map((run, i) => {
          const samples = series[i].metrics;
          const stop = samples.at(-1)!.simulationTime;
          const finished = time >= stop;
          const sample = latest(samples, time);
          const m = sample?.metrics;
          const event = latest(run.events, Math.min(time, stop));
          return (
            <div className="lane" key={run.id}>
              <div className="lane-heading">
                <small>
                  {'AB'[i]} · {i === reference ? 'Referencia' : 'Variante'}
                </small>
                <small>
                  {finished ? (common ? 'Fin del periodo' : 'Finalizado') : 'Muestra'} ·{' '}
                  {sample ? seconds(sample.simulationTime) : '—'}
                </small>
                <h3>{run.name}</h3>
              </div>
              <TopologyPreview
                graph={run.initialSnapshot.topology}
                metrics={m}
                playing={playing && !finished}
              />
              <div className="lane-results">
                <strong>
                  {m ? m.completed + ' de ' + m.generated : '—'} <small>completadas</small>
                </strong>
                <div className="lane-meter">
                  <span style={{ width: (m?.generated ? (m.completed / m.generated) * 100 : 0) + '%' }} />
                </div>
                <dl>
                  <div>
                    <dt>Fallidas</dt>
                    <dd>{m ? outcome(m).lost : '—'}</dd>
                  </div>
                  <div>
                    <dt>En cola</dt>
                    <dd>{m?.queueLength ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>p95</dt>
                    <dd>{m?.p95Ms == null ? '—' : Math.round(m.p95Ms) + ' ms'}</dd>
                  </div>
                </dl>
                <small>
                  {event
                    ? seconds(event.simulationTime) + ' · ' + describe(event, run.initialSnapshot)
                    : 'Esperando el primer evento'}
                </small>
              </div>
            </div>
          );
        })}
      </div>
      <p>
        <small>
          Reproducción sincronizada de datos guardados. Las líneas resaltadas indican tráfico en el último
          segundo de cada muestra.
        </small>
      </p>
    </div>
  );
}
