import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { Icon } from './Icons';
import type { Result } from './experimentData';

type Answer = {
  mode: 'local' | 'rag';
  facts: string[];
  explanation: string;
  sources: {title: string; text: string}[];
};
type Turn = Answer & {question: string};

const suggestions = [
  '¿Qué diferencias observas entre los resultados?',
  '¿Dónde se acumularon las colas?',
  '¿Qué cambiarías en la siguiente prueba?'
];

// The server already labels each difference as (mejora) or (empeora). Show that label as a chip in place.
function Fact({text}: {text: string}) {
  return <li>{text.split(/\((mejora|empeora)\)/).map((part, i) => i % 2
    ? <span key={i} className="verdict" data-verdict={part === 'empeora' ? 'worse' : 'better'}>{part}</span>
    : part)}</li>;
}

export function ComparisonTutor({runs, reference, common, open, onClose}: {
  runs: Result[]; reference: number; common: boolean; open: boolean; onClose: () => void;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const task = useRef<AbortController | null>(null);
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => () => task.current?.abort(), []);
  useEffect(() => {
    const div = thread.current;
    if (div) div.scrollTop = div.scrollHeight;
  }, [turns, pending]);
  useEffect(() => {
    if (!open) return;
    input.current?.focus({preventScroll: true});
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open, onClose]);

  function cancel() {
    task.current?.abort();
    task.current = null;
    setPending('');
  }

  async function ask(text: string) {
    const question = text.trim();
    if (!question || task.current) return;
    const controller = new AbortController();
    task.current = controller;
    // The backend already falls back after 100 s. This only guards against a stalled connection.
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 120_000);
    setPending(question);
    setError('');
    try {
      const answer = await api<Answer>('/experiments/explain', 'POST', {
        question, previous: turns.slice(-2).map(t => t.question),
        experimentIds: runs.map(r => r.id), referenceId: runs[reference].id,
        period: common ? 'common' : 'full'
      }, controller.signal);
      if (controller.signal.aborted) return;
      setTurns(old => [...old.slice(-5), {...answer, question}]);
      if (text === draft) setDraft('');
    } catch (e) {
      if (timedOut) setError('El tutor no respondió en dos minutos. Las cifras de la comparación siguen disponibles.');
      else if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      clearTimeout(timer);
      if (task.current === controller) {
        task.current = null;
        setPending('');
      }
    }
  }

  return <aside className="comparison-tutor" aria-label="Tutor de la comparación" hidden={!open}>
    <div className="tutor-head">
      <span className="tutor-avatar"><Icon name="tutor"/></span>
      <div>
        <h2>Tutor de la comparación</h2>
        <small>Responde con los datos de la simulación</small>
      </div>
      <button className="tutor-close" aria-label="Cerrar el tutor" onClick={onClose}>✕</button>
    </div>
    <details className="tutor-scope">
      <summary>Referencia E{reference + 1} · {common ? 'periodo común' : 'ejecuciones completas'}</summary>
      {runs.map((run, i) => <p key={run.id}><b>E{i + 1}</b> · {run.name}</p>)}
      <p>{[...new Map(runs.flatMap(r => r.initialSnapshot.topology.nodes.map(n => [n.id, n.label] as const))).values()]
        .map((label, i) => 'N' + (i + 1) + ' · ' + label).join(' / ')}</p>
      <p>Usa tus dos últimas preguntas como contexto. Al cambiar la referencia o el periodo se empieza de nuevo.</p>
    </details>
    <div className="tutor-thread" ref={thread} role="log" aria-label="Conversación de la comparación">
      {turns.length === 0 && !pending && <p className="tutor-empty">
        Pregunta por qué un experimento atendió más o menos solicitudes, dónde se formaron colas o qué probar después.</p>}
      {turns.map((turn, i) => <div key={i} className="tutor-turn">
        <p className="bubble user">{turn.question}</p>
        <div className="bubble tutor">
          {turn.mode === 'local' && <span className="tutor-tag">Sin modelo · resumen local</span>}
          <details className="tutor-facts">
            <summary>Datos de la simulación</summary>
            <ul>{turn.facts.map(fact => <Fact key={fact} text={fact}/>)}</ul>
          </details>
          <p>{turn.explanation}</p>
          {turn.mode === 'rag' && <small>Interpretación de un modelo local. Puede equivocarse.</small>}
          {turn.sources.length > 0 && <div className="tutor-sources" aria-label="Fichas consultadas">
            {turn.sources.map(source => <span key={source.title} title={source.text}>{source.title}</span>)}
          </div>}
        </div>
      </div>)}
      {pending && <div className="tutor-turn">
        <p className="bubble user">{pending}</p>
        <p className="bubble tutor thinking" role="status">Pensando<span aria-hidden="true">…</span>
          <small>El modelo local puede tardar hasta un minuto.</small></p>
      </div>}
    </div>
    {error && <p role="alert">{error}</p>}
    <form className="tutor-compose" onSubmit={e => { e.preventDefault(); void ask(draft); }}>
      {turns.length === 0 && !pending && <div className="tutor-suggestions">{suggestions.map(q =>
        <button type="button" key={q} onClick={() => ask(q)}>{q}</button>)}</div>}
      <label>Tu pregunta
        <textarea ref={input} rows={2} value={draft} maxLength={450} disabled={!!pending}
          placeholder="¿Por qué E2 completó menos solicitudes?" onChange={e => setDraft(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void ask(draft); }
          }}/>
      </label>
      <div className="tutor-buttons">
        {turns.length > 0 && !pending && <button type="button" onClick={() => {
          cancel(); setTurns([]); setError(''); setDraft('');
        }}>Borrar conversación</button>}
        {pending
          ? <button type="button" onClick={cancel}>Cancelar</button>
          : <button className="primary" disabled={!draft.trim()}>Enviar</button>}
      </div>
    </form>
  </aside>;
}
