import { useRef, useState } from 'react';
import { TopologyPreview } from './TopologyPreview';
import { Icon } from './Icons';
import { kinds, type Graph, type GraphNode, type Kind, type Scenario } from './editorStore';

function node(id: string, label: string, kind: Kind, x: number, y: number, serviceMs: number): GraphNode {
  return {
    id,
    label,
    kind,
    position: { x, y },
    capacity: 1,
    queueLimit: 12,
    serviceMs,
    requestsPerSecond: 8
  };
}

function edge(source: string, target: string, kind: Graph['edges'][number]['kind']) {
  return { id: source + '-' + target, source, target, kind };
}

const clients = {
  ...node('clients', 'Clientes', 'generator', 0, 100, 1),
  requestKeys: ['bilbao', 'bilbao', 'madrid']
};
const weatherService = node('weather', 'Pronóstico', 'service', 210, 100, 8);
const provider = node('provider', 'Proveedor meteorológico', 'external', 660, 100, 120);
const config = { seed: 2026, maxSimulationSeconds: 60 };

const matchConfig = { seed: 42, maxSimulationSeconds: 30, spikeWindow: { start: 10, end: 20 } };
const match = {
  ...node('fans', 'Aficionados', 'generator', 0, 100, 1),
  requestsPerSecond: 10,
  requestKeys: ['derbi', 'final', 'derbi']
};

const realProvider: GraphNode = { ...provider, label: 'Open-Meteo', apiMode: 'OPEN_METEO', city: 'bilbao' };
const topics = [
  'Open-Meteo en tiempo real',
  'Caché y consultas repetidas',
  'Capacidad y reparto de carga',
  'Fallos en cadena',
  'Rutas y enlaces'
] as const;
type Lesson = {
  scenario: Scenario;
  topic: (typeof topics)[number];
  question: string;
  flow: string;
  roles: Record<string, string>;
  exercise: string;
};
export const lessons: Lesson[] = [
  {
    scenario: {
      name: 'Tiempo bajo demanda',
      config: { seed: 42, maxSimulationSeconds: 30 },
      topology: {
        nodes: [
          { ...clients, requestsPerSecond: 1, requestKeys: ['bilbao'] },
          node('gateway', 'Entrada', 'gateway', 200, 100, 2),
          { ...weatherService, position: { x: 400, y: 100 } },
          node('cache', 'Tiempo reciente', 'cache', 600, 100, 2),
          { ...realProvider, position: { x: 800, y: 100 } }
        ],
        edges: [
          edge('clients', 'gateway', 'route'),
          edge('gateway', 'weather', 'route'),
          edge('weather', 'cache', 'lookup'),
          edge('cache', 'provider', 'dependency')
        ]
      }
    },
    topic: 'Open-Meteo en tiempo real',
    question: '¿Cuántas consultas reales necesita una app para mostrar el tiempo a varios usuarios?',
    flow: 'Clientes → Entrada → Pronóstico → Tiempo reciente → Open-Meteo si falta la clave',
    roles: {
      clients: 'Simula visitas aleatorias a la misma previsión.',
      gateway: 'Envía cada consulta al servicio de pronóstico.',
      weather: 'Pide el resultado de Bilbao y espera a que vuelva.',
      cache: 'Guarda el JSON recibido. Las siguientes consultas con la misma clave terminan aquí.',
      provider:
        'Hace un GET real al llegar la primera consulta. El integrador limita las salidas a una cada 5 s.'
    },
    exercise:
      'Abre Paquetes y compara las dos primeras peticiones. Busca el GET original y el nombre de la caché en la segunda. Desactiva la caché para ver qué ocurre con las consultas seguidas.'
  },
  {
    scenario: {
      name: 'Estación meteorológica',
      config: { seed: 42, maxSimulationSeconds: 35 },
      topology: {
        nodes: [
          { ...clients, label: 'Reloj', pattern: 'PERIODIC', intervalSeconds: 10, requestKeys: ['bilbao'] },
          { ...weatherService, label: 'Monitor' },
          { ...realProvider, position: { x: 440, y: 25 } },
          node('readings', 'Mediciones', 'database', 440, 175, 12)
        ],
        edges: [
          edge('clients', 'weather', 'route'),
          edge('weather', 'provider', 'dependency'),
          edge('weather', 'readings', 'dependency')
        ]
      }
    },
    topic: 'Open-Meteo en tiempo real',
    question: '¿Cómo tomar una lectura cada diez segundos sin esperar a que entre un usuario?',
    flow: 'Reloj → Monitor. Primero consulta Open-Meteo y después simula la escritura en Mediciones.',
    roles: {
      clients: 'Emite al inicio y cada 10 segundos.',
      weather: 'Coordina la consulta y la escritura en ese orden.',
      provider: 'Obtiene una medición real en la ubicación elegida.',
      readings:
        'Simula el tiempo de escritura si la consulta tuvo éxito. Guarda el experimento para conservar las observaciones reales.'
    },
    exercise:
      'Compara los instantes de creación de los paquetes y sus latencias HTTP. Prueba otra ubicación desde el nodo Open-Meteo.'
  },
  {
    scenario: {
      name: 'Fútbol · Marcadores en directo',
      config: matchConfig,
      topology: {
        nodes: [
          match,
          { ...node('scores', 'Marcadores', 'service', 200, 100, 12), capacity: 4 },
          { ...node('cache', 'Resultados recientes', 'cache', 400, 100, 3), cacheCapacity: 2 },
          node('results', 'Partidos', 'database', 600, 100, 90)
        ],
        edges: [
          edge('fans', 'scores', 'route'),
          edge('scores', 'cache', 'lookup'),
          edge('cache', 'results', 'dependency')
        ]
      }
    },
    topic: 'Caché y consultas repetidas',
    question: '¿Cómo responder a todos los aficionados cuando hay un gol?',
    roles: {
      fans: 'Alterna consultas al derbi y a la final. Durante el pico pasa de 10 a 40 solicitudes/s de media.',
      scores: 'Mantiene ocupada una plaza por consulta mientras espera el marcador.',
      cache:
        'Busca por partido. Si encuentra la clave, responde aquí. Si falta, consulta Partidos y guarda la clave al recibir la respuesta.',
      results: 'Simula una lectura del marcador. Con una plaza, las lecturas simultáneas esperan turno.'
    },
    flow: 'Aficionados → Marcadores → Resultados recientes → Partidos',
    exercise:
      'El gol del segundo 10 cuadruplica la demanda durante 10 s. Sigue dos consultas al derbi y observa los aciertos de caché. Repite con la caché desactivada y compara las visitas a Partidos.'
  },
  {
    scenario: {
      name: 'Comercio · Tienda y almacén',
      config,
      topology: {
        nodes: [
          {
            ...node('buyers', 'Compradores', 'generator', 0, 0, 1),
            requestsPerSecond: 8,
            requestKeys: ['producto']
          },
          {
            ...node('staff', 'Empleados', 'generator', 0, 160, 1),
            requestsPerSecond: 2,
            requestKeys: ['existencias']
          },
          { ...node('shop', 'Tienda', 'service', 200, 0, 8), capacity: 4 },
          node('panel', 'Panel de almacén', 'service', 200, 160, 10),
          { ...node('stock', 'Inventario común', 'service', 400, 80, 40), capacity: 2 },
          node('db', 'Existencias', 'database', 600, 80, 45)
        ],
        edges: [
          edge('buyers', 'shop', 'route'),
          edge('staff', 'panel', 'route'),
          edge('shop', 'stock', 'dependency'),
          edge('panel', 'stock', 'dependency'),
          edge('stock', 'db', 'dependency')
        ]
      }
    },
    topic: 'Capacidad y reparto de carga',
    question: '¿Puede una avalancha de compradores ralentizar el panel de los empleados?',
    roles: {
      buyers: 'Genera consultas de producto desde el escaparate.',
      staff: 'Simula a empleados que revisan las existencias con una demanda independiente.',
      shop: 'Atiende al comprador y solicita la disponibilidad al inventario.',
      panel: 'Envía las consultas internas al mismo inventario que usa la tienda.',
      stock:
        'Ambas aplicaciones compiten por sus dos plazas. Cada consulta mantiene una plaza hasta que responde la base de datos.',
      db: 'Procesa una lectura a la vez. Aumentar las plazas de la tienda puede trasladar la espera hasta aquí.'
    },
    flow: 'Tienda y panel de almacén → Inventario común → Existencias',
    exercise:
      'Modela las dos aplicaciones de un monorepo. Sigue paquetes de compradores y empleados hasta el inventario compartido. Duplica el escenario y sube solo Compradores de 8 a 32 solicitudes/s. Observa dónde crece la cola.'
  },
  {
    scenario: {
      name: 'Streaming · Estreno de una serie',
      config: matchConfig,
      topology: {
        nodes: [
          {
            ...node('viewers', 'Espectadores', 'generator', 0, 100, 1),
            requestsPerSecond: 8,
            requestKeys: ['estreno']
          },
          {
            ...node('entry', 'Entrada', 'gateway', 200, 100, 2),
            capacity: 16,
            balancePolicy: 'LEAST_CONNECTIONS'
          },
          { ...node('play', 'Inicio de reproducción', 'service', 400, 100, 100), replicas: 2, queueLimit: 5 }
        ],
        edges: [edge('viewers', 'entry', 'route'), edge('entry', 'play', 'route')]
      }
    },
    topic: 'Capacidad y reparto de carga',
    question: '¿Cuántas reproducciones pueden empezar a la vez durante un estreno?',
    roles: {
      viewers: 'Cada petición inicia una reproducción. El pico lleva la demanda media a 32 inicios/s.',
      entry: 'Usa LEAST_CONNECTIONS para elegir la réplica con menos peticiones activas y en espera.',
      play: 'Cada réplica procesa un inicio en 100 ms. Dos réplicas admiten unas 20 operaciones/s en condiciones ideales. Al llenarse sus colas empiezan los rechazos.'
    },
    flow: 'Espectadores → Entrada → Inicio de reproducción (2 réplicas)',
    exercise:
      'El estreno multiplica la demanda entre los segundos 10 y 20. Añade una réplica antes del pico y compara las colas con la ejecución inicial. Cada petición representa el inicio de una reproducción.'
  },
  {
    scenario: {
      name: 'Reparto · Pedido de comida',
      config,
      topology: {
        nodes: [
          {
            ...node('diners', 'Clientes', 'generator', 0, 100, 1),
            requestsPerSecond: 4,
            requestKeys: ['pedido']
          },
          { ...node('orders', 'Pedidos', 'service', 200, 100, 12), capacity: 4 },
          node('restaurant', 'Restaurante', 'external', 430, 0, 35),
          node('payment', 'Pagos', 'external', 430, 100, 80),
          node('ledger', 'Registro', 'database', 430, 200, 20)
        ],
        edges: [
          edge('diners', 'orders', 'route'),
          edge('orders', 'restaurant', 'dependency'),
          edge('orders', 'payment', 'dependency'),
          edge('orders', 'ledger', 'dependency')
        ]
      }
    },
    topic: 'Fallos en cadena',
    question: '¿Se registra el pedido si la pasarela de pago tarda demasiado?',
    roles: {
      diners: 'Genera pedidos de comida independientes.',
      orders:
        'Coordina las tres operaciones en orden. Una petición dispone de 3 s para todo el recorrido. Si una operación falla, se detiene.',
      restaurant: 'Simula la confirmación del restaurante antes del cobro.',
      payment: 'Simula la autorización del pago. Degradar esta API añade 3 s y agota el plazo.',
      ledger: 'Representa la escritura final. Solo recibe los pedidos que superan ambos pasos anteriores.'
    },
    flow: 'Pedidos consulta al restaurante, solicita el pago y registra el pedido.',
    exercise:
      'Inspecciona un pedido completado. Degrada Pagos y sigue otro pedido hasta que agote su tiempo. Comprueba en qué salto se detiene. Restaura la latencia para ver cómo se recupera el registro.'
  },
  {
    scenario: {
      name: 'Soporte · Incidencias prioritarias',
      config,
      topology: {
        nodes: [
          {
            ...node('normal', 'Consultas normales', 'generator', 0, 0, 1),
            requestsPerSecond: 8,
            requestPriority: 7,
            requestKeys: ['normal']
          },
          {
            ...node('urgent', 'Incidencias urgentes', 'generator', 0, 160, 1),
            requestsPerSecond: 2,
            requestPriority: 0,
            requestKeys: ['urgente']
          },
          { ...node('desk', 'Atención', 'service', 240, 80, 110), queuePolicy: 'PRIORITY', queueLimit: 16 }
        ],
        edges: [edge('normal', 'desk', 'route'), edge('urgent', 'desk', 'route')]
      }
    },
    topic: 'Capacidad y reparto de carga',
    question: '¿Qué pasa con una incidencia urgente cuando ya hay clientes esperando?',
    roles: {
      normal: 'Envía consultas frecuentes con prioridad 7.',
      urgent: 'Envía incidencias con prioridad 0, la más alta.',
      desk: 'Cuando se libera la plaza, PRIORITY elige el número más bajo entre quienes esperan. El trabajo en curso continúa. FIFO atiende por orden de llegada.'
    },
    flow: 'Consultas normales (prioridad 7) e incidencias urgentes (prioridad 0) → Atención',
    exercise:
      'Comprueba la prioridad en el payload de cada paquete. Cuando hay cola, el siguiente turno es para la prioridad más alta. Duplica el escenario, cambia la cola a FIFO y compara el tiempo de paquetes urgentes con los mismos ID.'
  },
  {
    scenario: {
      name: 'Pronóstico directo',
      config,
      topology: {
        nodes: [clients, weatherService, provider],
        edges: [edge('clients', 'weather', 'route'), edge('weather', 'provider', 'dependency')]
      }
    },
    topic: 'Caché y consultas repetidas',
    question: '¿Cuánto cuesta consultar al proveedor en cada petición?',
    roles: {
      clients: 'Repite Bilbao dos veces antes de pedir Madrid. Cada ciudad es una clave.',
      weather: 'Prepara la consulta y espera la respuesta antes de liberar su plaza.',
      provider:
        'Añade la espera de una API simulada en cada petición. Con el servicio anterior, cada recorrido sin cola tarda 128 ms.'
    },
    flow: 'Clientes → Pronóstico → Proveedor meteorológico',
    exercise:
      'Cada consulta visita el proveedor, incluso si se repite la ciudad. Guarda el experimento y anota la latencia p95 y las solicitudes completadas por segundo.'
  },
  {
    scenario: {
      name: 'Pronóstico con caché',
      config,
      topology: {
        nodes: [
          clients,
          weatherService,
          { ...node('cache', 'Caché por ciudad', 'cache', 420, 100, 2), cacheCapacity: 2 },
          provider
        ],
        edges: [
          edge('clients', 'weather', 'route'),
          edge('weather', 'cache', 'lookup'),
          edge('cache', 'provider', 'dependency')
        ]
      }
    },
    topic: 'Caché y consultas repetidas',
    question: '¿Cuántos accesos al proveedor ahorra guardar dos ciudades?',
    roles: {
      clients: 'Reproduce la misma secuencia y demanda que Pronóstico directo.',
      weather: 'Busca la ciudad en la caché antes de recurrir al proveedor.',
      cache:
        'Puede guardar ambas ciudades. Si necesita espacio, LRU expulsa la clave que lleva más tiempo sin consultarse.',
      provider:
        'Solo atiende consultas que atraviesan la caché. Un acierto reduce el recorrido sin cola de 130 a 10 ms.'
    },
    flow: 'Clientes → Pronóstico → Caché por ciudad → Proveedor en caso de fallo de caché',
    exercise:
      'Repite la prueba con las mismas ciudades. Inspecciona dos paquetes con la misma clave y comprueba dónde acaba cada recorrido. Después reduce la caché a una entrada y observa los fallos.'
  },
  {
    scenario: {
      name: 'Compra con dos proveedores',
      config,
      topology: {
        nodes: [
          { ...clients, requestKeys: ['pedido'] },
          node('checkout', 'Compra', 'service', 210, 100, 12),
          node('stock', 'Inventario', 'external', 450, 0, 45),
          node('payment', 'Pasarela de pago', 'external', 450, 110, 90),
          node('orders', 'Pedidos', 'database', 450, 220, 15)
        ],
        edges: [
          edge('clients', 'checkout', 'route'),
          edge('checkout', 'stock', 'dependency'),
          edge('checkout', 'payment', 'dependency'),
          edge('checkout', 'orders', 'dependency')
        ]
      }
    },
    topic: 'Fallos en cadena',
    question: '¿Cómo afecta una caída externa a la compra completa?',
    roles: {
      clients: 'Inicia compras con la clave pedido.',
      checkout:
        'Ejecuta cada dependencia en el orden de las conexiones. Mientras espera, su única plaza sigue ocupada.',
      stock: 'Comprueba la disponibilidad antes de intentar el cobro.',
      payment:
        'Simula el cobro. Al activar el circuit breaker, los fallos repetidos abren el circuito y las nuevas llamadas se rechazan temporalmente.',
      orders:
        'Simula la escritura de una compra confirmada. Compara sus visitas con las de Inventario para localizar dónde se interrumpe el flujo.'
    },
    flow: 'Compra consulta inventario, solicita el pago y registra el pedido.',
    exercise:
      'Degrada solo la pasarela de pago. Sigue un paquete para ver si llega a Pedidos y observa los timeouts. Inventario y pagos son proveedores simulados con tiempos de servicio independientes.'
  },
  {
    scenario: {
      name: 'Tienda · Rutas por clave',
      config: { seed: 42, maxSimulationSeconds: 30 },
      topology: {
        nodes: [
          { ...clients, requestKeys: ['catalogo', 'catalogo', 'pago'] },
          { ...node('entry', 'Entrada', 'gateway', 200, 100, 2), balancePolicy: 'BY_KEY' },
          node('cache', 'Catálogo reciente', 'cache', 400, 20, 2),
          node('products', 'Productos', 'service', 600, 20, 45),
          node('pay', 'Pagos', 'external', 400, 180, 90)
        ],
        edges: [
          edge('clients', 'entry', 'route'),
          { ...edge('entry', 'cache', 'route'), routeKey: 'catalogo' },
          edge('cache', 'products', 'dependency'),
          { ...edge('entry', 'pay', 'route'), latencyMs: 60, failurePct: 10 }
        ]
      }
    },
    topic: 'Rutas y enlaces',
    question: '¿Puede seguir funcionando el catálogo cuando falla el enlace de pagos?',
    flow: 'Entrada dirige catalogo a la caché. El resto de claves van a Pagos.',
    roles: {
      clients: 'Alterna dos consultas de catálogo con un pago.',
      entry: 'Selecciona una salida según la clave.',
      cache: 'Atiende consultas repetidas sin llamar a Productos.',
      products: 'Responde cuando la clave no está en caché.',
      pay: 'Proveedor simulado. El enlace añade 60 ms y tiene un 10 % de probabilidad de fallo.'
    },
    exercise:
      'Sube al 100 % el fallo del enlace a Pagos. En Enlaces compara las dos rutas y en Paquetes comprueba dónde termina la tercera petición.'
  },
  {
    scenario: {
      name: 'Despliegue gradual',
      config: { seed: 42, maxSimulationSeconds: 30 },
      topology: {
        nodes: [
          { ...clients, requestsPerSecond: 12, requestKeys: ['buscar'] },
          { ...node('entry', 'Entrada', 'gateway', 200, 100, 1), balancePolicy: 'WEIGHTED' },
          node('stable', 'Versión estable', 'service', 420, 20, 15),
          node('trial', 'Nueva versión', 'service', 420, 180, 25)
        ],
        edges: [
          edge('clients', 'entry', 'route'),
          { ...edge('entry', 'stable', 'route'), weight: 9 },
          { ...edge('entry', 'trial', 'route'), weight: 1, latencyMs: 20 }
        ]
      }
    },
    topic: 'Rutas y enlaces',
    question: '¿Cómo probar una versión nueva con una parte del tráfico?',
    flow: 'Entrada reparte las consultas entre dos versiones del buscador.',
    roles: {
      clients: 'Genera consultas de búsqueda.',
      entry: 'Sortea cada destino con pesos 9 y 1.',
      stable: 'Tiene un 90 % de probabilidad de recibir cada consulta.',
      trial: 'Recibe aproximadamente una de cada diez consultas. Su enlace añade 20 ms.'
    },
    exercise:
      'Consulta el reparto observado en Enlaces. Cambia ambos pesos a 1 y compara el rendimiento con la misma semilla.'
  }
];

function settings(node: GraphNode) {
  if (node.kind === 'generator') {
    return [
      node.pattern === 'PERIODIC'
        ? 'Cada ' + node.intervalSeconds + ' s'
        : node.requestsPerSecond + ' solicitudes/s',
      'Prioridad ' + (node.requestPriority ?? 1),
      'Claves en orden ' + node.requestKeys?.join(' → ')
    ].join(' · ');
  }
  const values = [
    node.apiMode === 'OPEN_METEO' ? 'Real · ' + node.city : node.serviceMs + ' ms',
    node.capacity === 1 ? '1 plaza' : node.capacity + ' plazas',
    'Cola ' + (node.queuePolicy ?? 'FIFO') + ' de ' + node.queueLimit
  ];
  if (node.kind === 'cache')
    values.push((node.cachePolicy ?? 'LRU') + ' · ' + (node.cacheCapacity ?? 8) + ' claves');
  if (node.kind === 'gateway') values.push(node.balancePolicy ?? 'ROUND_ROBIN');
  if (node.replicas) values.push(node.replicas + ' réplicas');
  return values.join(' · ');
}

export function ArchitectureGuide({ open }: { open: (scenario: Scenario) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState<Lesson | null>(null);
  function expand(lesson: Lesson) {
    select(lesson);
    dialog.current?.showModal();
  }
  const [filter, setFilter] = useState<string>('Todas');
  const visible = lessons.filter(l => filter === 'Todas' || l.topic === filter);
  return (
    <section className="workspace guide">
      <h1>Guía de arquitecturas</h1>
      <p>Explora el recorrido de las solicitudes y abre una práctica para probar tus cambios.</p>
      <details className="guide-basics">
        <summary>Cómo leer una arquitectura</summary>
        <p>
          Un generador crea peticiones. El gateway elige una ruta. Un microservicio atiende la petición y
          consulta sus dependencias en orden. Una caché puede acortar el recorrido si ya conoce la clave.
        </p>
        <p>
          Las plazas indican cuántas peticiones se atienden a la vez. Cuando se ocupan, las siguientes esperan
          en cola. Si se llena, el nodo rechaza la siguiente petición. Los milisegundos indican el trabajo
          propio de cada nodo. Las esperas y las dependencias se suman al recorrido.
        </p>
        <p>
          Las API externas empiezan en modo simulado. Si eliges Open-Meteo, el escenario funciona a 1×. En
          Paquetes puedes distinguir una llamada real de una respuesta recuperada de la caché del grafo.
        </p>
      </details>
      <div className="lesson-filters" role="group" aria-label="Filtrar por tema">
        {['Todas', ...topics].map(topic => (
          <button key={topic} aria-pressed={filter === topic} onClick={() => setFilter(topic)}>
            {topic}
          </button>
        ))}
      </div>
      <div className="lesson-grid">
        {visible.map(lesson => {
          const { scenario, topic, question } = lesson;
          const { maxSimulationSeconds } = scenario.config;
          return (
            <article key={scenario.name}>
              <div className="lesson-cover">
                <TopologyPreview graph={scenario.topology} />
              </div>
              <div className="lesson-heading">
                <div className="lesson-meta">
                  <small>{topic}</small>
                  <time dateTime={'PT' + maxSimulationSeconds + 'S'}>{maxSimulationSeconds} s</time>
                </div>
                <h2>{scenario.name}</h2>
                <p>{question}</p>
              </div>
              <button className="lesson-zoom" aria-haspopup="dialog" onClick={() => expand(lesson)}>
                Ver recorrido · {scenario.topology.nodes.length} nodos <span aria-hidden="true">⤢</span>
              </button>
              <button
                className="lesson-open"
                aria-label={'Abrir ' + scenario.name + ' en el editor'}
                onClick={() => open(structuredClone(scenario))}
              >
                Abrir en el editor
              </button>
            </article>
          );
        })}
      </div>
      <dialog
        className="lesson-dialog"
        ref={dialog}
        onClose={() => select(null)}
        aria-labelledby="lesson-title"
        onClick={e => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="lesson-titlebar">
          <h2 id="lesson-title">{selected?.scenario.name}</h2>
          <button aria-label="Cerrar recorrido" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </div>
        {selected && <LessonTour key={selected.scenario.name} lesson={selected} />}
        <div className="lesson-footer">
          <button
            className="primary"
            onClick={() => {
              dialog.current?.close();
              if (selected) open(structuredClone(selected.scenario));
            }}
          >
            Abrir en el editor
          </button>
        </div>
      </dialog>
      <details className="guide-basics">
        <summary>Cómo comparar dos ejecuciones</summary>
        <p>
          Empieza por Pronóstico directo y Pronóstico con caché. Comparten semilla, demanda y duración. Deja
          Open-Meteo desactivado, pulsa Guardar experimento durante cada ejecución y deja que ambas terminen.
          En Comparar laboratorios selecciona primero la ejecución directa como referencia.
        </p>
        <p>
          El p95 indica el tiempo en el que terminó al menos el 95 % de las solicitudes completadas de la
          muestra. Comprueba también cuántas se completaron, cuántas se rechazaron y cuántas agotaron el
          tiempo. Repite cambiando una sola condición.
        </p>
      </details>
    </section>
  );
}

function LessonTour({ lesson }: { lesson: Lesson }) {
  const { scenario, topic, question, flow, roles, exercise } = lesson;
  const { seed, maxSimulationSeconds, spikeWindow } = scenario.config;
  return (
    <div className="lesson-tour">
      <div className="tour-map">
        <small>{topic}</small>
        <h3>{question}</h3>
        <TopologyPreview graph={scenario.topology} numbered />
        <p className="guide-flow">{flow}</p>
        <small>
          Semilla {seed} · {maxSimulationSeconds} s
          {spikeWindow && ' · Pico ×4 de ' + spikeWindow.start + ' a ' + spikeWindow.end + ' s'}
        </small>
        <h4>Prueba en el laboratorio</h4>
        <p>{exercise}</p>
      </div>
      <ul>
        {scenario.topology.nodes.map((item, i) => (
          <li key={item.id}>
            <div className="tour-number">{i + 1}</div>
            <div>
              <strong>
                <Icon name={item.kind} /> {item.label}
              </strong>{' '}
              · {kinds[item.kind]}
              <p>{roles[item.id]}</p>
              <small>{settings(item)}</small>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
