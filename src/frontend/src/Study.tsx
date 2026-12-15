import { useState, useEffect } from 'react';
import { edgeKind, kinds, type Kind } from './editorStore';
import { Icon } from './Icons';
import { nodePurpose } from './NodeField';

const examples: Record<Kind, { question: string; answer: string }> = {
  generator: {
    question: '¿Cuánto tráfico genera un gol?',
    answer:
      'En Fútbol, Aficionados genera 10 consultas por segundo de media. El pico multiplica ese ritmo por cuatro durante 10 segundos. En ese tramo puedes esperar unas 400 consultas, aunque las llegadas se distribuyen de forma aleatoria.'
  },
  gateway: {
    question: '¿A qué réplica se envía la siguiente petición?',
    answer:
      'En Streaming, Entrada usa LEAST_CONNECTIONS. Si una réplica tiene tres solicitudes entre activas y en espera y la otra tiene una, elige la segunda. Con ROUND_ROBIN repartiría las peticiones por turnos.'
  },
  service: {
    question: '¿Por qué se atasca la tienda si el inventario va lento?',
    answer:
      'En Comercio, cada petición ocupa una plaza en Tienda mientras espera a Inventario común. Si las cuatro plazas están ocupadas, los siguientes compradores hacen cola. Selecciona ambos nodos para localizar la espera.'
  },
  database: {
    question: '¿Qué pasa cuando dos lecturas coinciden?',
    answer:
      'En Fútbol, Partidos tiene una plaza y tarda 90 ms por lectura. Si llegan dos consultas juntas a la base de datos vacía, la segunda espera su turno y termina unos 180 ms después de llegar.'
  },
  cache: {
    question: '¿Por qué dos consultas pueden seguir rutas distintas?',
    answer:
      'En Fútbol, la primera consulta al derbi busca el marcador en Partidos. Una vez guardada la clave, la siguiente consulta al derbi puede terminar en Resultados recientes. Comprueba los saltos en Paquetes.'
  },
  external: {
    question: '¿Se registra un pedido si el pago tarda demasiado?',
    answer:
      'En Reparto, degradar Pagos añade tres segundos de espera. Como el pedido completo dispone de tres segundos, agota el plazo antes de llegar a Registro. Restaura la latencia y sigue el siguiente pedido.'
  }
};

const order: Kind[] = ['generator', 'gateway', 'service', 'database', 'cache', 'external'];
const routes = {
  miss: {
    name: 'Primera consulta',
    steps: ['generator', 'gateway', 'service', 'cache', 'database'],
    note: 'La caché aún no conoce la clave. Consulta la base de datos y guarda el resultado.'
  },
  hit: {
    name: 'Consulta repetida',
    steps: ['generator', 'gateway', 'service', 'cache'],
    note: 'La caché ya tiene la respuesta. Esta vez no se consulta la base de datos.'
  },
  api: {
    name: 'Consulta externa',
    steps: ['generator', 'gateway', 'service', 'external'],
    note: 'El servicio necesita un dato de otro proveedor y espera su respuesta.'
  }
} as const;
const wires: [Kind, Kind, string][] = [
  ['generator', 'gateway', 'M1 1H3'],
  ['gateway', 'service', 'M3 1H5'],
  ['service', 'cache', 'M5 1C5 2.3 3 1.7 3 3'],
  ['cache', 'database', 'M3 3H1'],
  ['service', 'external', 'M5 1V3']
];

export function Study({ openGuide }: { openGuide: () => void }) {
  const [kind, pick] = useState<Kind>('generator');
  const [route, choose] = useState<keyof typeof routes>('miss');
  const [step, move] = useState<number | null>(null);
  const { steps, note } = routes[route];
  const playing = step !== null && step < steps.length - 1;
  useEffect(() => {
    if (step === null || !playing) return;
    const timer = setTimeout(() => {
      pick(steps[step + 1]);
      move(step + 1);
    }, 1150);
    return () => clearTimeout(timer);
  }, [step, steps, playing]);
  const destinations = order.filter(next => edgeKind(kind, next));
  return (
    <section className="workspace study">
      <h1>Estudio de nodos</h1>
      <p>Selecciona un nodo para entender su función o sigue una petición paso a paso.</p>
      <div className="study-stage">
        <div className="study-map">
          <svg viewBox="0 0 6 4" preserveAspectRatio="none" aria-hidden="true">
            {wires.map(([a, b, path]) => {
              const index = steps.findIndex(n => n === a);
              const used = step !== null && index >= 0 && steps[index + 1] === b && index <= step;
              return (
                <path
                  key={path}
                  d={path}
                  vectorEffect="non-scaling-stroke"
                  className={
                    'preview-link' + (used ? (index === step && playing ? ' flowing' : ' used') : '')
                  }
                />
              );
            })}
          </svg>
          {order.map(n => (
            <button
              key={n}
              aria-pressed={kind === n}
              onClick={() => {
                move(null);
                pick(n);
              }}
            >
              <Icon name={n} />
              {kinds[n]}
            </button>
          ))}
        </div>
        <div className="study-player">
          <select
            aria-label="Ejemplo de petición"
            value={route}
            onChange={e => {
              choose(e.target.value as keyof typeof routes);
              move(null);
              pick('generator');
            }}
          >
            {Object.entries(routes).map(([id, r]) => (
              <option key={id} value={id}>
                {r.name}
              </option>
            ))}
          </select>
          <button
            className="primary"
            onClick={() => {
              if (playing) {
                move(null);
                return;
              }
              pick(steps[0]);
              move(0);
            }}
          >
            {playing ? 'Detener' : 'Seguir petición'}
          </button>
          <small aria-live="polite">
            {step === null
              ? 'Ejemplo ilustrativo'
              : playing
                ? 'Paso ' + (step + 1) + ' de ' + steps.length + ' · ' + kinds[kind]
                : note}
          </small>
        </div>
      </div>
      <div className="study-copy">
        <div>
          <h2>
            <Icon name={kind} />
            {kinds[kind]}
          </h2>
          <p>{nodePurpose[kind]}</p>
          <small>
            {destinations.length
              ? 'Puede enviar a ' + destinations.map(n => kinds[n]).join(', ') + '.'
              : 'Devuelve el resultado al nodo que hizo la consulta.'}
          </small>
        </div>
        <div>
          <h3>{examples[kind].question}</h3>
          <p>{examples[kind].answer}</p>
        </div>
      </div>
      <button onClick={openGuide}>Practicar en la guía de arquitecturas</button>
    </section>
  );
}
