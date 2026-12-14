import { lazy, Suspense, useEffect, useLayoutEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api';
import { Study } from './Study';
import { ArchitectureGuide } from './ArchitectureGuide';
import { Icon, LoginNetwork } from './Icons';
import type { Scenario } from './editorStore';
import { darkPreference, savedTheme, ThemeContext, themeKey, type Theme } from './theme';
import './style.css';
// Heavy views (React Flow, editor store) load on demand.
const Editor = lazy(() => import('./Editor').then(m => ({ default: m.Editor })));
const Experiments = lazy(() => import('./Experiments').then(m => ({ default: m.Experiments })));
const Live = lazy(() => import('./Live').then(m => ({ default: m.Live })));
type User = {
  id: string;
  email: string;
};
function App() {
  const [preference, setPreference] = useState(savedTheme);
  const [systemDark, setSystemDark] = useState(darkPreference.matches);
  const theme = preference ?? (systemDark ? 'dark' : 'light');
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    const sync = () => setSystemDark(darkPreference.matches);
    darkPreference.addEventListener('change', sync);
    sync();
    return () => darkPreference.removeEventListener('change', sync);
  }, []);
  function selectTheme(value: Theme) {
    setPreference(value);
    try {
      localStorage.setItem(themeKey, value);
    } catch {
      /* Storage can be disabled. */
    }
  }
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true);
  const [register, setRegister] = useState(false),
    [notice, report] = useState('');
  const [health, setHealth] = useState('Conectando'),
    [items, setItems] = useState<Scenario[]>([]);
  const [draft, setDraft] = useState<Scenario | null>(null),
    [run, setRun] = useState<{ id: string; scenario: Scenario } | null>(null);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState<'library' | 'archive' | 'compare' | 'live' | 'guide' | 'study'>('library');
  const refresh = async () => setItems(await api<Scenario[]>('/scenarios'));
  useEffect(() => {
    api<{
      status: string;
    }>('/health')
      .then(s => setHealth(s.status))
      .catch(() => setHealth('Sin conexión'));
    api<User>('/auth/me')
      .then(setUser)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (user) refresh().catch(e => report(e.message));
  }, [user]);
  async function action(work: () => Promise<unknown>) {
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
  function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void action(async () =>
      setUser(await api<User>('/auth/' + (register ? 'register' : 'login'), 'POST', Object.fromEntries(form)))
    );
  }
  function library() {
    setDraft(null);
    setPage('library');
    report('');
  }
  async function simulate(scenario: Scenario) {
    const result = await api<{ simulationId: string }>('/simulations', 'POST', { scenarioId: scenario.id });
    setRun({ id: result.simulationId, scenario });
    setPage('live');
    setDraft(null);
  }
  function newScenario() {
    return action(async () => {
      const template = await api<Scenario>('/scenarios/template');
      library();
      setDraft(template);
    });
  }
  return (
    <ThemeContext.Provider value={theme}>
      <header>
        <strong className="brand">
          Resilio<span>Lab</span>
        </strong>
        <small>Monitor your architecture in real time.</small>
        <div className="theme-switch" role="group" aria-label="Tema de la interfaz">
          <button type="button" aria-pressed={theme === 'light'} onClick={() => selectTheme('light')}>
            <span aria-hidden="true">☀</span> Claro
          </button>
          <button type="button" aria-pressed={theme === 'dark'} onClick={() => selectTheme('dark')}>
            <span aria-hidden="true">☾</span> Oscuro
          </button>
        </div>
        {user && (
          <button
            disabled={busy}
            onClick={() =>
              action(async () => {
                await api('/auth/logout', 'POST');
                library();
                setRun(null);
                setUser(null);
                setItems([]);
              })
            }
          >
            Cerrar sesión
          </button>
        )}
      </header>
      <div className={user ? 'app-layout' : undefined}>
        {user && (
          <nav className="sidebar" aria-label="Laboratorio">
            {(
              [
                ['library', 'Mis escenarios'],
                ['editor', 'Nuevo escenario'],
                ['archive', 'Mis experimentos'],
                ['live', 'Simulación en directo'],
                ['compare', 'Comparar laboratorios'],
                ['study', 'Estudio'],
                ['guide', 'Guía de arquitecturas']
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                disabled={busy || (key === 'live' && !run)}
                aria-current={(draft ? key === 'editor' : page === key) ? 'page' : undefined}
                onClick={() => {
                  if (key === 'editor') void newScenario();
                  else {
                    library();
                    setPage(key);
                  }
                }}
              >
                <Icon name={key} />
                {label}
              </button>
            ))}
          </nav>
        )}
        <div className="view">
          <Suspense fallback={<p>Cargando…</p>}>
            {loading ? (
              <p>Cargando sesión…</p>
            ) : !user ? (
              <section className="login-layout">
                <LoginNetwork />
                <div className="login">
                  <h1>{register ? 'Crear cuenta' : 'Iniciar sesión'}</h1>
                  <form onSubmit={authenticate}>
                    <label>
                      Correo electrónico
                      <input name="email" type="email" required autoComplete="username" />
                    </label>
                    <label>
                      Contraseña
                      <input
                        name="password"
                        type="password"
                        required
                        minLength={8}
                        maxLength={128}
                        autoComplete={register ? 'new-password' : 'current-password'}
                      />
                    </label>
                    <button className="primary" disabled={busy}>
                      {register ? 'Registrarme' : 'Entrar'}
                    </button>
                  </form>
                  <button
                    onClick={() => {
                      setRegister(!register);
                      report('');
                    }}
                  >
                    {register ? 'Ya tengo cuenta' : 'Crear una cuenta'}
                  </button>
                </div>
              </section>
            ) : page === 'study' ? (
              <Study openGuide={() => setPage('guide')} />
            ) : page === 'guide' ? (
              <ArchitectureGuide
                open={scenario => {
                  library();
                  setDraft(scenario);
                }}
              />
            ) : page === 'archive' || page === 'compare' ? (
              <Experiments key={page} compareMode={page === 'compare'} back={library} />
            ) : draft ? (
              <Editor
                scenario={draft}
                simulate={async saved => {
                  setDraft(saved);
                  setItems(old => [saved, ...old.filter(item => item.id !== saved.id)]);
                  await simulate(saved);
                }}
                back={library}
                done={() => {
                  library();
                  void action(refresh);
                }}
              />
            ) : page === 'live' && run ? (
              <Live
                key={run.id}
                id={run.id}
                scenario={run.scenario}
                back={library}
                repeat={() => action(() => simulate(run.scenario))}
                edit={
                  items.some(s => s.id === run.scenario.id)
                    ? () => action(async () => setDraft(await api<Scenario>('/scenarios/' + run.scenario.id)))
                    : undefined
                }
              />
            ) : (
              <section className="workspace library">
                <div className="heading">
                  <h1>Mis escenarios</h1>
                </div>
                {items.length === 0 && (
                  <p>Tu biblioteca está vacía. Crea un escenario para probar la topología meteorológica.</p>
                )}
                {items.map(s => (
                  <article key={s.id}>
                    <div>
                      <h2>{s.name}</h2>
                      <small>
                        {s.topology.nodes.length} componentes · {s.topology.edges.length} conexiones
                      </small>
                    </div>
                    <div className="actions">
                      <button
                        disabled={busy}
                        onClick={() =>
                          action(async () => setDraft(await api<Scenario>('/scenarios/' + s.id)))
                        }
                      >
                        Editar
                      </button>
                      <button
                        disabled={busy}
                        onClick={() =>
                          action(async () => {
                            await api('/scenarios/' + s.id + '/duplicate', 'POST');
                            await refresh();
                          })
                        }
                      >
                        Duplicar
                      </button>
                      <button
                        disabled={busy}
                        onClick={() =>
                          action(async () => {
                            if (confirm('¿Eliminar ' + s.name + '?')) {
                              await api('/scenarios/' + s.id, 'DELETE');
                              await refresh();
                            }
                          })
                        }
                      >
                        Eliminar
                      </button>
                      <button disabled={busy} onClick={() => action(() => simulate(s))}>
                        Simular
                      </button>
                    </div>
                  </article>
                ))}
              </section>
            )}
          </Suspense>
          <p role="alert">{notice}</p>
        </div>
      </div>
    </ThemeContext.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
