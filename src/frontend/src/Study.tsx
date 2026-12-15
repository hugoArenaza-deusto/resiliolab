import { useState, useEffect } from 'react';
import { edgeKind, kinds, type Kind } from './editorStore';
import { RoutingStudy } from './RoutingStudy';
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
      'En Streaming, Entrada usa LEAST_CONNECTIONS. Si una réplica tiene tres solicitudes entre activas y en espera y la otra tiene una, elige la segunda. Con ROUND_ROBIN repartiría las peticiones por turnos. En Rutas y enlaces puedes probar también el reparto por pesos y por clave.'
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

const multipleOutputs: Partial<Record<Kind, string>> = {
  generator:
    'Con varias salidas, el generador reparte las peticiones por turnos de forma predeterminada. Con dos salidas, la primera petición va a una y la segunda a la otra. Cada petición sigue una sola ruta.',
  gateway:
    'El gateway elige un destino por petición. Usa turnos, carga o pesos para repartir trabajo equivalente y claves para separar operaciones como pagos y catálogo. Si la ruta falla, no prueba otra automáticamente.',
  service:
    'El microservicio consulta sus destinos en orden. Si primero comprueba el inventario y después cobra, un fallo en inventario impide el cobro. Todas las esperas consumen el mismo plazo de 3 segundos.',
  cache:
    'Si encuentra la clave, la caché responde directamente. Si falta, consulta sus destinos en orden y guarda el resultado solo si todos responden con éxito. Un fallo detiene la secuencia.'
};

const useCases: Partial<Record<Kind, Partial<Record<Kind, string>>>> = {
  generator: {
    external:
      'Imagina una página que consulta el tiempo directamente en Open-Meteo. Conecta el generador a la API para observar cuánto tarda esa consulta sin pasar por tu aplicación. Si tu servidor prepara la respuesta, coloca un microservicio entre el generador y la API.',
    gateway:
      'Para estudiar un pico de visitas a una tienda, envía todo el tráfico a la entrada común. Así puedes observar cómo el gateway distribuye las peticiones entre dos versiones de la tienda.',
    service:
      'Para averiguar cuántos pedidos soporta un servicio, envíale tráfico directamente y observa cuándo empieza a crecer su cola. Después añade un gateway para medir el efecto del reparto.'
  },
  gateway: {
    gateway:
      'Una entrada general puede enviar las peticiones de pagos a otro gateway. El segundo reparte solo los pagos entre las versiones estable y nueva.',
    service:
      'En una tienda, dirige la clave «pagos» al servicio de cobro y el resto al catálogo. Si solo falla el cobro, los usuarios todavía pueden consultar productos.',
    cache:
      'Envía las lecturas de marcadores a una caché compartida. Si ya tiene el resultado, responde sin ocupar una plaza del servicio de partidos.',
    external:
      'Si solo quieres reenviar las consultas del tiempo a un proveedor, dirige esa clave a la API externa. Las demás consultas pueden seguir en tus servicios.'
  },
  service: {
    service:
      'Pedidos necesita que Inventario confirme las existencias antes de continuar. Conéctalos para observar cómo una espera en Inventario también ocupa una plaza en Pedidos.',
    database:
      'Conecta Reservas a su base de datos para ver cómo se acumulan las escrituras cuando muchas personas intentan reservar a la vez.',
    cache:
      'Si muchos usuarios consultan el mismo producto, conecta Catálogo a una caché y la caché a la base de datos. Una conexión directa adicional de Catálogo a la base de datos haría que la consultara incluso con un acierto.',
    external:
      'Si un pedido debe validarse antes de cobrar, conecta Pedidos al proveedor de pagos. Así puedes ver cuánto tiempo queda para el cobro después de la validación.'
  },
  cache: {
    database:
      'Guarda los marcadores recientes. La primera consulta de un partido lee la base de datos y las siguientes pueden reutilizar el resultado.',
    service:
      'Si calcular una recomendación es costoso, coloca la caché delante del servicio que la calcula. Solo tendrá que trabajar cuando falte la clave.',
    external:
      'Si muchos usuarios piden el tiempo de la misma ciudad, reutiliza la respuesta de Open-Meteo para reducir consultas al proveedor. Repite la misma clave para comprobar los aciertos.'
  }
};

function ConnectionExamples({ origin, destinations }: { origin: Kind; destinations: Kind[] }) {
  const [target, selectTarget] = useState<Kind>(origin === 'generator' ? 'external' : destinations[0]);
  return (
    <>
      <h3>¿Cuándo conviene cada conexión?</h3>
      <div className="study-destinations" role="group" aria-label="Destino del ejemplo">
        {destinations.map(n => (
          <button key={n} aria-pressed={target === n} onClick={() => selectTarget(n)}>
            {n === origin ? 'Otro ' + kinds[n].toLowerCase() : kinds[n]}
          </button>
        ))}
      </div>
      <p aria-live="polite">{useCases[origin]?.[target]}</p>
    </>
  );
}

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
  ['generator', 'service', 'M1 1C1 -0.15 1 0.18 3 0.18S5 -0.15 5 1'],
  ['generator', 'external', 'M1 1C1 2.4 5 1.6 5 3'],
  ['gateway', 'cache', 'M3 1V3'],
  ['gateway', 'external', 'M3 1C3 2.3 5 1.7 5 3'],
  ['service', 'database', 'M5 1C5 2.4 1 1.6 1 3'],
  ['cache', 'external', 'M3 3H5'],
  ['cache', 'service', 'M3 3C3 1.7 5 2.3 5 1'],
  ['gateway', 'service', 'M3 1H5'],
  ['service', 'cache', 'M5 1C5 2.3 3 1.7 3 3'],
  ['cache', 'database', 'M3 3H1'],
  ['service', 'external', 'M5 1V3']
];

export function Study({ openGuide }: { openGuide: () => void }) {
  const [routing, showRouting] = useState(false);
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
  const exploring = step === null;
  const destinationNames = destinations.map(n => (n === kind ? 'otro ' + kinds[n].toLowerCase() : kinds[n]));
  return (
    <section className="workspace study">
      <h1>Estudio de nodos</h1>
      <div className="switch-layout study-switch">
        <button aria-pressed={!routing} onClick={() => showRouting(false)}>
          Nodos y recorridos
        </button>
        <button
          aria-pressed={routing}
          onClick={() => {
            move(null);
            showRouting(true);
          }}
        >
          Rutas y enlaces
        </button>
      </div>
      {routing ? (
        <RoutingStudy />
      ) : (
        <>
          <p>Selecciona un origen para ver a qué nodos puede enviar peticiones.</p>
          <div className="study-stage">
            <div className="study-map">
              <svg viewBox="0 0 6 4" preserveAspectRatio="none" aria-hidden="true">
                {wires.map(([a, b, path]) => {
                  if (exploring) {
                    if (a !== kind || !destinations.includes(b)) return null;
                    return (
                      <path
                        key={path}
                        d={path}
                        vectorEffect="non-scaling-stroke"
                        className="preview-link possible"
                      />
                    );
                  }
                  const index = steps.findIndex(n => n === a);
                  if (index < 0 || steps[index + 1] !== b) return null;
                  const used = index <= step;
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
                  className={
                    !exploring || n === kind
                      ? undefined
                      : destinations.includes(n)
                        ? 'study-target'
                        : 'study-muted'
                  }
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
                  ? destinations.length
                    ? 'Destinos de ' + kinds[kind] + ' · ' + destinationNames.join(', ')
                    : kinds[kind] + ' devuelve la respuesta y no inicia más consultas.'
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
              {exploring && multipleOutputs[kind] && <p>{multipleOutputs[kind]}</p>}
              {destinations.includes(kind) && (
                <small>
                  La conexión entre nodos del mismo tipo requiere dos nodos distintos y no puede formar un
                  ciclo.
                </small>
              )}
            </div>
            <div>
              {exploring && destinations.length > 0 ? (
                <>
                  <ConnectionExamples key={kind} origin={kind} destinations={destinations} />
                  <details>
                    <summary>{examples[kind].question}</summary>
                    <p>{examples[kind].answer}</p>
                  </details>
                </>
              ) : (
                <>
                  <h3>{examples[kind].question}</h3>
                  <p>{examples[kind].answer}</p>
                </>
              )}
            </div>
          </div>
        </>
      )}
      <button onClick={openGuide}>Practicar en la guía de arquitecturas</button>
    </section>
  );
}
