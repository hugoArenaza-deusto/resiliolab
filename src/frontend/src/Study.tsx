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

const nodeKinds = Object.keys(kinds) as Kind[];

export function Study({ openGuide }: { openGuide: () => void }) {
  return (
    <section className="workspace study">
      <h1>Estudio de nodos</h1>
      <p>
        Un nodo representa una parte del sistema. Sigue las flechas desde el generador para entender qué
        necesita una petición para completarse.
      </p>
      <div className="study-grid">
        {nodeKinds.map(kind => {
          const destinations = nodeKinds.filter(next => edgeKind(kind, next));
          return (
            <article key={kind}>
              <h2>
                <Icon name={kind} />
                {kinds[kind]}
              </h2>
              <p>{nodePurpose[kind]}</p>
              <div className="study-links">
                {destinations.length ? (
                  <>
                    Puede enviar a <strong>{destinations.map(next => kinds[next]).join(', ')}</strong>
                  </>
                ) : (
                  'Devuelve el resultado al nodo que hizo la consulta.'
                )}
              </div>
              <details>
                <summary>{examples[kind].question}</summary>
                <p>{examples[kind].answer}</p>
              </details>
            </article>
          );
        })}
      </div>
      <button className="primary" onClick={openGuide}>
        Practicar en la guía de arquitecturas
      </button>
    </section>
  );
}
