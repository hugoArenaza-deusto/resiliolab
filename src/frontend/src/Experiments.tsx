import { useEffect, useState } from 'react';
import { Comparison } from './Comparison';
import { Replay } from './Replay';
import type { Result } from './experimentData';
import { api } from './api';

type Experiment = { id: string; name: string; savedAt: string; status: string; seed: number };

export function Experiments({ back, compareMode }: { compareMode: boolean; back: () => void }) {
  const [items, setItems] = useState<Experiment[]>([]);
  const [selection, setSelection] = useState<string[]>([]);
  const [results, show] = useState<Result[]>([]);
  const [notice, report] = useState(''),
    [busy, setBusy] = useState(false);
  const refresh = async () => {
    const next = await api<Experiment[]>('/experiments');
    setItems(next);
    setSelection(ids => ids.filter(id => next.some(item => item.id === id && item.status === 'FINALIZED')));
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
  const replay = results.length === 1 ? results[0] : undefined;
  if (results.length >= 2) return <Comparison runs={results} back={() => show([])} />;
  if (replay) return <Replay run={replay} back={() => show([])} />;
  return (
    <section className="workspace analysis">
      <button onClick={back}>Biblioteca</button>
      <h1>{compareMode ? 'Comparar laboratorios' : 'Mis experimentos'}</h1>
      <button disabled={busy} onClick={() => action(refresh)}>
        Actualizar
      </button>
      <p>{items.length} de 10 experimentos guardados</p>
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
        <fieldset className="comparison-picker" disabled={busy}>
          <legend>Experimentos finalizados</legend>
          <small>
            Selecciona dos o más ejecuciones. La primera será la referencia. Para probar una mejora, usa la
            misma semilla y cambia una sola propiedad.
          </small>
          {complete.length < 2 && (
            <p>
              Necesitas dos experimentos finalizados. Guarda una ejecución, duplica el escenario y prueba, por
              ejemplo, con una réplica más.
            </p>
          )}
          <small>
            {selection.length} {selection.length === 1 ? 'seleccionado' : 'seleccionados'}
          </small>
          {complete.map(item => (
            <label key={item.id}>
              <input
                type="checkbox"
                value={item.id}
                checked={selection.includes(item.id)}
                onChange={e => {
                  setSelection(
                    e.target.checked ? [...selection, item.id] : selection.filter(id => id !== item.id)
                  );
                  show([]);
                }}
              />
              <span>
                {item.name}
                <small>
                  {new Date(item.savedAt).toLocaleString('es-ES')} · Semilla {item.seed}
                </small>
              </span>
              {selection.includes(item.id) && (
                <b>
                  {selection.indexOf(item.id) + 1}
                  {selection[0] === item.id && ' · Referencia'}
                </b>
              )}
            </label>
          ))}
          <button
            className="primary"
            disabled={selection.length < 2}
            onClick={() =>
              action(async () => {
                show(await Promise.all(selection.map(id => api<Result>('/experiments/' + id + '/replay'))));
              })
            }
          >
            Comparar
          </button>
        </fieldset>
      )}
      <p role="status">{notice}</p>
    </section>
  );
}
