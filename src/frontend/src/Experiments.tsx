import { useEffect, useState } from 'react';
import { Comparison } from './Comparison';
import { Replay } from './Replay';
import type { Result } from './experimentData';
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
      <button onClick={back}>Biblioteca</button>
      <h1>{compareMode ? 'Comparar laboratorios' : 'Mis experimentos'}</h1>
      <div className="heading">
        {compareMode ? (
          <p>Elige dos experimentos finalizados para reproducirlos a la vez.</p>
        ) : (
          <p>{items.length} de 10 experimentos guardados</p>
        )}
        <button disabled={busy} onClick={() => action(refresh)}>
          Actualizar
        </button>
      </div>
      {!compareMode &&
        items.map(item => (
          <article key={item.id}>
            <div>
              <h2>{item.name}</h2>
              <small>
                {new Date(item.savedAt).toLocaleString()} · {item.status}
              </small>
            </div>
            <div className="actions">
              <button
                disabled={busy || item.status !== 'FINALIZED'}
                onClick={() =>
                  action(async () => {
                    show([await api<Result>('/experiments/' + item.id + '/replay')]);
                  })
                }
              >
                Reproducir
              </button>
              <button
                disabled={busy || !['FINALIZED', 'INTERRUPTED'].includes(item.status)}
                onClick={() =>
                  action(async () => {
                    if (confirm('¿Eliminar este experimento?')) {
                      await api('/experiments/' + item.id, 'DELETE');
                      show([]);
                      await refresh();
                    }
                  })
                }
              >
                Eliminar experimento
              </button>
            </div>
          </article>
        ))}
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
