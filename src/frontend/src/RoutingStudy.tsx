import { useEffect, useState } from 'react';
import { Icon } from './Icons';

const policies = {
  ROUND_ROBIN: {
    name: 'Por turnos',
    hint: 'Cada envío cambia de salida, incluso si se pierde la petición anterior.',
    labels: ['Primer turno', 'Segundo turno']
  },
  LEAST_CONNECTIONS: {
    name: 'Menor carga',
    hint: 'Se suman las peticiones activas y en cola. En esta instantánea B tiene menos trabajo.',
    labels: ['3 pendientes', '1 pendiente']
  },
  WEIGHTED: {
    name: 'Por pesos',
    hint: 'Con pesos 3 y 1, cada envío tiene un 75 % de probabilidad de ir a A. El reparto exacto puede variar.',
    labels: ['Peso 3 · 75 %', 'Peso 1 · 25 %']
  },
  BY_KEY: {
    name: 'Por clave',
    hint: 'La clave «pagos» coincide con A. Cualquier otra clave usa la salida de reserva B.',
    labels: ['pagos', 'Resto']
  }
};
type Policy = keyof typeof policies;
type Stage = 'idle' | 'incoming' | 'sending' | 'delivered' | 'lost' | 'timeout';

export function RoutingStudy() {
  const [policy, select] = useState<Policy>('ROUND_ROBIN');
  const [key, setKey] = useState('pagos');
  const [latency, setLatency] = useState(0);
  const [loss, setLoss] = useState(0);
  const [attempts, count] = useState([0, 0]);
  const [target, choose] = useState(0);
  const [stage, setStage] = useState<Stage>('idle');
  const busy = stage === 'incoming' || stage === 'sending';
  const failed = stage === 'lost' || stage === 'timeout';
  const destination = target === 0 ? 'A' : 'B';
  const messages = {
    idle: 'Envía una petición y observa qué rama toma.',
    incoming: 'La petición viaja al gateway.',
    sending: 'El gateway intenta enviar la petición a ' + destination + '.',
    delivered: 'La petición llegó a ' + destination + '. Quedan ' + (3000 - latency) + ' ms para procesarla.',
    lost: 'Pérdida en el enlace hacia ' + destination + '. El servicio no recibió la petición.',
    timeout: 'Se agotaron los 3 segundos antes de llegar a ' + destination + '.'
  };

  function send() {
    const next = {
      ROUND_ROBIN: () => (attempts[0] + attempts[1]) % 2,
      LEAST_CONNECTIONS: () => 1,
      WEIGHTED: () => (Math.random() < 0.75 ? 0 : 1),
      BY_KEY: () => (key === 'pagos' ? 0 : 1)
    };
    choose(next[policy]());
    setStage('incoming');
  }

  useEffect(() => {
    if (stage !== 'incoming' && stage !== 'sending') return;
    const timer = setTimeout(
      () => {
        if (stage === 'incoming') {
          count(previous => previous.map((n, i) => n + Number(i === target)));
          setStage('sending');
        } else {
          setStage(latency >= 3000 ? 'timeout' : Math.random() * 100 < loss ? 'lost' : 'delivered');
        }
      },
      stage === 'incoming' ? 550 : 600 + Math.min(latency, 3000) / 2
    );
    return () => clearTimeout(timer);
  }, [stage, target, latency, loss]);

  return (
    <>
      <p>Elige cómo reparte el gateway las peticiones entre dos servicios.</p>
      <div className="study-stage">
        <div className="study-player route-controls">
          <label>
            Reparto del gateway
            <select
              disabled={busy}
              value={policy}
              onChange={e => {
                select(e.target.value as Policy);
                count([0, 0]);
                setStage('idle');
              }}
            >
              {Object.entries(policies).map(([id, p]) => (
                <option value={id} key={id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {policy === 'BY_KEY' && (
            <label>
              Clave de petición
              <select
                disabled={busy}
                value={key}
                onChange={e => {
                  setKey(e.target.value);
                  setStage('idle');
                }}
              >
                <option>pagos</option>
                <option>catalogo</option>
              </select>
            </label>
          )}
          <small>{policies[policy].hint}</small>
        </div>
        <div className="study-map route-map">
          <svg viewBox="0 0 6 4" preserveAspectRatio="none" aria-hidden="true">
            <path
              d="M1 2H3"
              className={
                'preview-link ' + (stage === 'idle' ? '' : stage === 'incoming' ? 'flowing' : 'used')
              }
            />
            {[0, 1].map(i => (
              <path
                key={i}
                d={i ? 'M3 2C4 2 4 3 5 3' : 'M3 2C4 2 4 1 5 1'}
                className={
                  'preview-link ' +
                  (i !== target || stage === 'idle' || stage === 'incoming'
                    ? ''
                    : stage === 'sending'
                      ? 'flowing'
                      : failed
                        ? 'broken'
                        : 'used')
                }
              />
            ))}
          </svg>
          <div>
            <Icon name="generator" />
            Generador
          </div>
          <div>
            <Icon name="gateway" />
            Gateway
          </div>
          {['A', 'B'].map((name, i) => (
            <div key={name} className={stage === 'delivered' && i === target ? 'received' : ''}>
              <Icon name="service" />
              Servicio {name}
              <small>{policies[policy].labels[i]}</small>
              <strong>
                {attempts[i]} {attempts[i] === 1 ? 'intento' : 'intentos'}
              </strong>
            </div>
          ))}
        </div>
        <div className="study-player">
          <button className="primary" disabled={busy} onClick={send}>
            Enviar petición
          </button>
          <small aria-live="polite" className={failed ? 'route-error' : ''}>
            {messages[stage]}
          </small>
        </div>
      </div>
      <div className="study-copy">
        <div>
          <h2>Condiciones de los enlaces</h2>
          <p>
            Ambas salidas comparten estos ajustes. Cada petición dispone de 3 segundos. Primero transcurre la
            latencia y, si queda tiempo, se comprueba la pérdida.
          </p>
          <small>Ejemplo ilustrativo con animación a escala y sin otras esperas.</small>
        </div>
        <div className="route-sliders">
          <label>
            Latencia de ida · {latency} ms
            <input
              disabled={busy}
              type="range"
              min="0"
              max="5000"
              step="100"
              value={latency}
              onChange={e => {
                setLatency(e.target.valueAsNumber);
                setStage('idle');
              }}
            />
          </label>
          <label>
            Pérdida · {loss} %
            <input
              disabled={busy}
              type="range"
              min="0"
              max="100"
              value={loss}
              onChange={e => {
                setLoss(e.target.valueAsNumber);
                setStage('idle');
              }}
            />
          </label>
        </div>
      </div>
    </>
  );
}
