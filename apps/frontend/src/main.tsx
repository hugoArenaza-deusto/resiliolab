import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api';
import { Editor } from './Editor';
import { Experiments } from './Experiments';
import { Live } from './Live';
import type { Scenario } from './editorStore';
import './style.css';
type User = {
  id: string;
  email: string;
};
type Weather = {
  weatherData: {
    temperatureC: number;
    relativeHumidityPercent: number;
    precipitationMm: number;
  };
  observedAt: string;
  responseTimeMs: number;
  stale: boolean;
};
function App() {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true);
  const [register, setRegister] = useState(false),
    [notice, report] = useState('');
  const [health, setHealth] = useState('Conectando'),
    [items, setItems] = useState<Scenario[]>([]);
  const [draft, setDraft] = useState<Scenario | null>(null),
    [run, setRun] = useState('');
  const [weather, setWeather] = useState<Weather | null>(null),
    [busy, setBusy] = useState(false);
  const [archives, setArchives] = useState(false);
  const [observeWeather, setObserveWeather] = useState(false);
  const refresh = async () => setItems(await api<Scenario[]>('/scenarios'));
  useEffect(() => {
    api<{
      status: string;
    }>('/health').then(s => setHealth(s.status)).catch(() => setHealth('Sin conexión'));
    api<User>('/auth/me').then(setUser).catch(() => {}).finally(() => setLoading(false));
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
    void action(async () => setUser(await api<User>('/auth/' + (register ? 'register' : 'login'), 'POST', Object.fromEntries(form))));
  }
  function library() {
    setDraft(null);
    setRun('');
    setArchives(false);
    report('');
  }
  return <><header><strong>Resilio<span>Lab</span></strong><small>Motor · {health}</small>{user && <button disabled={busy} onClick={() => action(async () => {
        await api('/auth/logout', 'POST');
        library();
        setUser(null);
        setItems([]);
        setWeather(null);
      })}>Cerrar sesión</button>}</header>
    {loading ? <p>Cargando sesión…</p> : !user ? <section className="login"><h1>{register ? 'Crear cuenta' : 'Iniciar sesión'}</h1>
    <form onSubmit={authenticate}><label>Correo electrónico<input name="email" type="email" required autoComplete="username" /></label>
    <label>Contraseña<input name="password" type="password" required minLength={8} maxLength={128} autoComplete={register ? 'new-password' : 'current-password'} /></label>
    <button className="primary" disabled={busy}>{register ? 'Registrarme' : 'Entrar'}</button></form><button onClick={() => {
        setRegister(!register);
        report('');
      }}>{register ? 'Ya tengo cuenta' : 'Crear una cuenta'}</button></section> : archives ? <Experiments back={library} /> : draft ? <Editor scenario={draft} back={library} done={() => {
      library();
      void action(refresh);
    }} /> : run ? <Live id={run} back={library} /> : <section><div className="heading"><h1>Mis escenarios</h1><button className="primary" disabled={busy} onClick={() => action(async () => setDraft(await api<Scenario>('/scenarios/template')))}>Nuevo escenario</button></div>
    <button onClick={() => setArchives(true)}>Mis experimentos</button>
    <label><input type="checkbox" checked={observeWeather} onChange={e => setObserveWeather(e.target.checked)} />Usar latencia observada de Open-Meteo al simular</label>
    {items.length === 0 && <p>Tu biblioteca está vacía. Crea un escenario para probar la topología meteorológica.</p>}
    {items.map(s => <article key={s.id}><div><h2>{s.name}</h2><small>{s.topology.nodes.length} componentes · {s.topology.edges.length} conexiones</small></div><div className="actions">
    <button disabled={busy} onClick={() => action(async () => setDraft(await api<Scenario>('/scenarios/' + s.id)))}>Editar</button>
    <button disabled={busy} onClick={() => action(async () => {
            await api('/scenarios/' + s.id + '/duplicate', 'POST');
            await refresh();
          })}>Duplicar</button>
    <button disabled={busy} onClick={() => action(async () => {
            if (confirm('¿Eliminar ' + s.name + '?')) {
              await api('/scenarios/' + s.id, 'DELETE');
              await refresh();
            }
          })}>Eliminar</button>
    <button disabled={busy} onClick={() => action(async () => setRun((await api<{
            simulationId: string;
          }>('/simulations', 'POST', {
            scenarioId: s.id, observeWeather
          })).simulationId))}>Simular</button></div></article>)}
    <aside><h2>Observación meteorológica · Bilbao</h2><button disabled={busy} onClick={() => action(async () => setWeather(await api<Weather>('/integrations/weather/observe', 'POST')))}>Consultar Open-Meteo</button>
    {weather && <p>{weather.weatherData.temperatureC} °C · humedad {weather.weatherData.relativeHumidityPercent} % · {weather.weatherData.precipitationMm} mm · {weather.responseTimeMs} ms HTTP<br />
    {weather.stale ? 'Última observación disponible' : 'Observado'} · {new Date(weather.observedAt).toLocaleString()} · <a href="https://open-meteo.com/">Open-Meteo</a></p>}</aside></section>}
    <p role="alert">{notice}</p></>;
}
createRoot(document.getElementById('root')!).render(<App />);
