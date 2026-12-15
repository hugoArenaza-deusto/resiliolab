import { useEffect, useState } from 'react';
import { Comparison } from './Comparison';
import { Replay } from './Replay';
import { Icon } from './Icons';
import { outcome, samplesFor, seconds, type Result } from './experimentData';
import { api } from './api';

type Experiment = { id: string; name: string; savedAt: string; status: string; seed: number };

export function Experiments({ back, compareMode }: { compareMode: boolean; back: () => void }) {
  const [items, setItems] = useState<Experiment[]>([]);
  const [selection, setSelection] = useState(['', '']);
  const [results, show] = useState<Result[]>([]);
  const [notice, report] = useState(''),
    [busy, setBusy] = useState(false);
  const refresh = async () => {
    const next = await api<Experiment[]>('/experiments');
    setItems(next);
    setSelection(ids =>
      ids.map(id => (next.some(item => item.id === id && item.status === 'FINALIZED') ? id : ''))
    );
  };
  useEffect(() => {
    void refresh().catch(e => report(e.message));
  }, []);
  async function action(work: () => Promise<void>) {
    setBusy(true);
    report('');
    try {
      await work();
    } catch (e) {
      report((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const complete = items.filter(item => item.status === 'FINALIZED');
  const ready = selection.every(Boolean);
  function toggle(id: string) {
    setSelection(ids => {
      const slot = ids.includes(id) ? ids.indexOf(id) : ids.indexOf('');
      return ids.map((current, i) => (i === slot ? (current ? '' : id) : current));
    });
  }
  const replay = results.length === 1 ? results[0] : undefined;
  if (results.length >= 2) return <Comparison runs={results} back={() => show([])} />;
  if (replay) return <Replay run={replay} back={() => show([])} />;
  return (
    <section className="workspace analysis">
      {compareMode && <button onClick={back}>Biblioteca</button>}
      <div className="heading">
        <h1>{compareMode ? 'Comparar laboratorios' : 'Mis experimentos'}</h1>
        <button disabled={busy} onClick={() => action(refresh)}>
          Actualizar
        </button>
      </div>
      {compareMode ? (
        <p>Elige dos experimentos finalizados para reproducirlos a la vez.</p>
      ) : (
        <Archive
          items={items}
          busy={busy}
          play={result => show([result])}
          remove={item =>
            action(async () => {
              if (confirm('¿Eliminar ' + item.name + '?')) {
                await api('/experiments/' + item.id, 'DELETE');
                await refresh();
              }
            })
          }
        />
      )}
      {compareMode && (
        <fieldset className="comparison-picker" disabled={busy} aria-label="Experimentos finalizados">
          <div className="pair-slots">
            {selection.map((id, i) => {
              const item = complete.find(r => r.id === id);
              return (
                <div key={i} className="pair-slot">
                  <b>{'AB'[i]}</b>
                  <div>
                    <small>{i === 0 ? 'Referencia inicial' : 'Variante'}</small>
                    <strong>{item?.name ?? 'Sin seleccionar'}</strong>
                    {item && <small>{new Date(item.savedAt).toLocaleString('es-ES')}</small>}
                  </div>
                  {item && (
                    <button aria-label={'Quitar experimento ' + 'AB'[i]} onClick={() => toggle(id)}>
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <div className="heading">
            <small>
              {complete.length < 2
                ? 'Guarda dos ejecuciones y espera a que terminen.'
                : ready
                  ? 'Para cambiar un experimento, quítalo de la selección.'
                  : 'Para aislar un cambio, usa la misma semilla.'}
            </small>
            <button
              className="primary"
              disabled={!ready}
              onClick={() =>
                action(async () => {
                  show(await Promise.all(selection.map(id => api<Result>('/experiments/' + id + '/replay'))));
                })
              }
            >
              Comparar
            </button>
          </div>
          <div className="pair-list">
            {complete.map(item => {
              const slot = selection.indexOf(item.id);
              return (
                <label key={item.id} data-slot={slot}>
                  <input
                    type="checkbox"
                    value={item.id}
                    disabled={ready && slot < 0}
                    checked={slot >= 0}
                    onChange={() => toggle(item.id)}
                  />
                  <span>{item.name}</span>
                  <small>Semilla {item.seed}</small>
                  <time dateTime={item.savedAt}>{new Date(item.savedAt).toLocaleString('es-ES')}</time>
                  <b>{'AB'[slot]}</b>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      <p role="status">{notice}</p>
    </section>
  );
}

const states: Record<string, string> = {
  FINALIZED: 'Finalizado',
  INTERRUPTED: 'Interrumpido',
  ARCHIVING: 'Guardando',
  RECORDING: 'Grabando',
  SAVE_FAILED: 'Error al guardar'
};

function Archive({
  items,
  busy,
  play,
  remove
}: {
  items: Experiment[];
  busy: boolean;
  play: (r: Result) => void;
  remove: (item: Experiment) => void;
}) {
  const [query, search] = useState('');
  const [oldest, sort] = useState(false);
  const [selected, select] = useState('');
  const [result, load] = useState<Result>();
  const [error, report] = useState('');
  const matches = items.filter(item =>
    item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  );
  if (oldest) matches.reverse();
  const current =
    matches.find(item => item.id === selected) ??
    matches.find(item => item.status === 'FINALIZED') ??
    matches[0];
  const id = current?.status === 'FINALIZED' ? current.id : undefined;
  useEffect(() => {
    let active = true;
    report('');
    load(undefined);
    if (id)
      api<Result>('/experiments/' + id + '/replay')
        .then(r => {
          if (active) load(r);
        })
        .catch(e => {
          if (active) report(e.message);
        });
    return () => {
      active = false;
    };
  }, [id, items]);
  return (
    <>
      <div className="archive-quota">
        <meter min="0" max="10" value={items.length} aria-label="Espacio utilizado" />
        <small>{items.length} de 10 experimentos guardados</small>
      </div>
      {!items.length ? (
        <div className="empty-shelf">
          <Icon name="archive" />
          <h2>Aún no hay grabaciones</h2>
          <p>Pulsa Guardar experimento durante una simulación o al terminarla.</p>
        </div>
      ) : (
        <>
          <div className="shelf-tools">
            <input
              type="search"
              aria-label="Buscar experimento"
              placeholder="Buscar experimento"
              value={query}
              onChange={e => search(e.target.value)}
            />
            <select
              value={oldest ? 'old' : 'new'}
              aria-label="Ordenar por fecha"
              onChange={e => sort(e.target.value === 'old')}
            >
              <option value="new">Más recientes</option>
              <option value="old">Más antiguos</option>
            </select>
          </div>
          {current ? (
            <div className="archive-split">
              <div className="record-list">
                {matches.map(item => (
                  <button
                    key={item.id}
                    aria-current={current.id === item.id ? 'true' : undefined}
                    onClick={() => select(item.id)}
                  >
                    <strong>{item.name}</strong>
                    <small>
                      {new Date(item.savedAt).toLocaleString('es-ES')} · {states[item.status] ?? item.status}
                    </small>
                  </button>
                ))}
              </div>
              <article className="record-preview">
                <small>
                  {new Date(current.savedAt).toLocaleString('es-ES')} · Semilla {current.seed}
                </small>
                <h2>{current.name}</h2>
                {id ? (
                  result?.id === id ? (
                    <>
                      <RecordingPlot run={result} />
                      <button className="primary" onClick={() => play(result)} disabled={busy}>
                        <Icon name="live" /> Reproducir
                      </button>
                    </>
                  ) : (
                    <p role="status">{error || 'Cargando grabación…'}</p>
                  )
                ) : (
                  <p>{states[current.status]}. Solo puedes reproducir experimentos finalizados.</p>
                )}
                {['FINALIZED', 'INTERRUPTED'].includes(current.status) && (
                  <button className="remove-record" disabled={busy} onClick={() => remove(current)}>
                    Eliminar experimento
                  </button>
                )}
              </article>
            </div>
          ) : (
            <p>No hay grabaciones con ese nombre.</p>
          )}
        </>
      )}
    </>
  );
}

function RecordingPlot({ run }: { run: Result }) {
  const samples = samplesFor(run);
  const duration = samples.at(-1)!.simulationTime;
  const peak = Math.max(...samples.map(s => s.metrics.throughput));
  const points = samples
    .map(s =>
      [(s.simulationTime / (duration || 1)) * 400, 92 - (s.metrics.throughput / (peak || 1)) * 84].join(',')
    )
    .join(' ');
  const { rate, lost } = outcome(run.summary);
  return (
    <>
      <div className="record-plot">
        <div className="heading">
          <small>Completadas por segundo</small>
          <small>Máximo · {peak}</small>
        </div>
        <svg
          viewBox="0 0 400 100"
          preserveAspectRatio="none"
          role="img"
          aria-label={'Máximo de ' + peak + ' solicitudes por segundo'}
        >
          <path d="M0 8H400 M0 50H400 M0 92H400" stroke="var(--border)" strokeDasharray="3 4" />
          <polygon
            points={'0,92 ' + points + ' ' + (duration ? 400 : 0) + ',92'}
            fill="currentColor"
            opacity=".12"
          />
          <polyline
            points={points}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div className="heading">
          <small>0 s</small>
          <small>{seconds(duration)}</small>
        </div>
      </div>
      <dl>
        <div>
          <dt>Completadas</dt>
          <dd>
            {rate === null
              ? '—'
              : rate.toLocaleString('es-ES', { style: 'percent', maximumFractionDigits: 1 })}
          </dd>
        </div>
        <div>
          <dt>Fallidas</dt>
          <dd>{lost}</dd>
        </div>
        <div>
          <dt>p95 final</dt>
          <dd>{run.summary.p95Ms == null ? '—' : Math.round(run.summary.p95Ms) + ' ms'}</dd>
        </div>
      </dl>
    </>
  );
}
