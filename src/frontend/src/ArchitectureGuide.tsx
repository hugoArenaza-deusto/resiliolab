import type { Graph, GraphNode, Kind, Scenario } from './editorStore';

function node(id: string, label: string, kind: Kind, x: number, y: number, serviceMs: number): GraphNode {
  return {id, label, kind, position: {x, y}, capacity: 1, queueLimit: 12, serviceMs, requestsPerSecond: 8};
}

function edge(source: string, target: string, kind: Graph['edges'][number]['kind']) {
  return {id: source + '-' + target, source, target, kind};
}

const clients = {...node('clients', 'Clientes', 'generator', 0, 100, 1), requestKeys: ['bilbao', 'bilbao', 'madrid']};
const weatherService = node('weather', 'Pronóstico', 'service', 210, 100, 8);
const provider = node('provider', 'Proveedor meteorológico', 'external', 660, 100, 120);
const config = {seed: 2026, maxSimulationSeconds: 60};

const matchConfig = {seed: 42, maxSimulationSeconds: 30, spikeWindow: {start: 10, end: 20}};
const match = {...node('fans', 'Aficionados', 'generator', 0, 100, 1),
  requestsPerSecond: 10, requestKeys: ['derbi', 'final', 'derbi']};

export const lessons: {scenario: Scenario; flow: string; exercise: string}[] = [
  {
    scenario: {name: 'Fútbol · Marcadores en directo', config: matchConfig, topology: {
      nodes: [match, {...node('scores','Marcadores','service',200,100,12), capacity: 4},
        {...node('cache','Resultados recientes','cache',400,100,3), cacheCapacity: 2},
        node('results','Partidos','database',600,100,90)],
      edges: [edge('fans','scores','route'), edge('scores','cache','lookup'), edge('cache','results','dependency')]
    }},
    flow: 'Aficionados → Marcadores → Resultados recientes → Partidos',
    exercise: 'El gol del segundo 10 cuadruplica la demanda durante 10 s. Sigue dos consultas al derbi y observa los aciertos de caché. Repite con la caché desactivada y compara las visitas a Partidos.'
  },
  {
    scenario: {name: 'Comercio · Tienda y almacén', config, topology: {
      nodes: [{...node('buyers','Compradores','generator',0,0,1), requestsPerSecond: 8, requestKeys: ['producto']},
        {...node('staff','Empleados','generator',0,160,1), requestsPerSecond: 2, requestKeys: ['existencias']},
        {...node('shop','Tienda','service',200,0,8), capacity: 4}, node('panel','Panel de almacén','service',200,160,10),
        {...node('stock','Inventario común','service',400,80,40), capacity: 2}, node('db','Existencias','database',600,80,45)],
      edges: [edge('buyers','shop','route'), edge('staff','panel','route'), edge('shop','stock','dependency'),
        edge('panel','stock','dependency'), edge('stock','db','dependency')]
    }},
    flow: 'Tienda y panel de almacén → Inventario común → Existencias',
    exercise: 'Modela las dos aplicaciones de un monorepo. Sigue paquetes de compradores y empleados hasta el inventario compartido. Duplica el escenario y sube solo Compradores de 8 a 32 solicitudes/s. Observa dónde crece la cola.'
  },
  {
    scenario: {name: 'Streaming · Estreno de una serie', config: matchConfig, topology: {
      nodes: [{...node('viewers','Espectadores','generator',0,100,1), requestsPerSecond: 8, requestKeys: ['estreno']},
        {...node('entry','Entrada','gateway',200,100,2), capacity: 16, balancePolicy: 'LEAST_CONNECTIONS'},
        {...node('play','Inicio de reproducción','service',400,100,100), replicas: 2, queueLimit: 5}],
      edges: [edge('viewers','entry','route'), edge('entry','play','route')]
    }},
    flow: 'Espectadores → Entrada → Inicio de reproducción (2 réplicas)',
    exercise: 'El estreno multiplica la demanda entre los segundos 10 y 20. Añade una réplica antes del pico y compara las colas con la ejecución inicial. Cada petición representa el inicio de una reproducción.'
  },
  {
    scenario: {name: 'Reparto · Pedido de comida', config, topology: {
      nodes: [{...node('diners','Clientes','generator',0,100,1), requestsPerSecond: 4, requestKeys: ['pedido']},
        {...node('orders','Pedidos','service',200,100,12), capacity: 4}, node('restaurant','Restaurante','external',430,0,35),
        node('payment','Pagos','external',430,100,80), node('ledger','Registro','database',430,200,20)],
      edges: [edge('diners','orders','route'), edge('orders','restaurant','dependency'),
        edge('orders','payment','dependency'), edge('orders','ledger','dependency')]
    }},
    flow: 'Pedidos consulta al restaurante, solicita el pago y registra el pedido.',
    exercise: 'Inspecciona un pedido completado. Degrada Pagos y sigue otro pedido hasta que agote su tiempo. Comprueba en qué salto se detiene. Restaura la latencia para ver cómo se recupera el registro.'
  },
  {
    scenario: {name: 'Soporte · Incidencias prioritarias', config, topology: {
      nodes: [{...node('normal','Consultas normales','generator',0,0,1), requestsPerSecond: 8, requestPriority: 7, requestKeys: ['normal']},
        {...node('urgent','Incidencias urgentes','generator',0,160,1), requestsPerSecond: 2, requestPriority: 0, requestKeys: ['urgente']},
        {...node('desk','Atención','service',240,80,110), queuePolicy: 'PRIORITY', queueLimit: 16}],
      edges: [edge('normal','desk','route'), edge('urgent','desk','route')]
    }},
    flow: 'Consultas normales (prioridad 7) e incidencias urgentes (prioridad 0) → Atención',
    exercise: 'Comprueba la prioridad en el payload de cada paquete. Cuando hay cola, el siguiente turno es para la prioridad más alta. Duplica el escenario, cambia la cola a FIFO y compara el tiempo de paquetes urgentes con los mismos ID.'
  },
  {
    scenario: {name: 'Pronóstico directo', config, topology: {
      nodes: [clients, weatherService, provider],
      edges: [edge('clients','weather','route'), edge('weather','provider','dependency')]
    }},
    flow: 'Clientes → Pronóstico → Proveedor meteorológico',
    exercise: 'Cada consulta visita el proveedor, incluso si se repite la ciudad. Guarda el experimento y anota la latencia p95 y las solicitudes completadas por segundo.'
  },
  {
    scenario: {name: 'Pronóstico con caché', config, topology: {
      nodes: [clients, weatherService, {...node('cache','Caché por ciudad','cache',420,100,2), cacheCapacity: 2}, provider],
      edges: [edge('clients','weather','route'), edge('weather','cache','lookup'), edge('cache','provider','dependency')]
    }},
    flow: 'Clientes → Pronóstico → Caché por ciudad → Proveedor en caso de fallo de caché',
    exercise: 'Repite la prueba con las mismas ciudades. Inspecciona dos paquetes con la misma clave y comprueba dónde acaba cada recorrido. Después reduce la caché a una entrada y observa los fallos.'
  },
  {
    scenario: {name: 'Compra con dos proveedores', config, topology: {
      nodes: [{...clients, requestKeys: ['pedido']}, node('checkout','Compra','service',210,100,12),
        node('stock','Inventario','external',450,0,45), node('payment','Pasarela de pago','external',450,110,90),
        node('orders','Pedidos','database',450,220,15)],
      edges: [edge('clients','checkout','route'), edge('checkout','stock','dependency'),
        edge('checkout','payment','dependency'), edge('checkout','orders','dependency')]
    }},
    flow: 'Compra consulta inventario, solicita el pago y registra el pedido.',
    exercise: 'Degrada solo la pasarela de pago. Sigue un paquete para ver si llega a Pedidos y observa los timeouts. Inventario y pagos son proveedores simulados con tiempos de servicio independientes.'
  }
];

export function ArchitectureGuide({open}: {open: (scenario: Scenario) => void}) {
  return <section className="workspace guide"><h1>Guía de arquitecturas</h1>
    <h2>¿Qué necesita una solicitud para terminar?</h2>
    <p>Dibuja primero al cliente y al servicio que responde. Añade una dependencia por cada operación que ese servicio necesita. Una base de datos tiene sentido si el servicio lee o guarda información. Una API externa representa una operación que depende de otro sistema.</p>
    <p>Por ejemplo, Clientes → Gateway → Pronóstico → Base de datos sirve para leer un pronóstico ya almacenado. Para pedir datos al proveedor durante la consulta, conecta Pronóstico a una API externa. Añade un gateway si quieres estudiar cómo se reparte la demanda entre servicios.</p>
    <h2>Arquitecturas para probar</h2>
    {lessons.map(({scenario, flow, exercise}) => <article key={scenario.name}><div><h3>{scenario.name}</h3>
      <p className="guide-flow">{flow}</p><p>{exercise}</p>
      <button onClick={() => open(structuredClone(scenario))}>Abrir {scenario.name} en el editor</button></div></article>)}
    <h2>Cómo hacer una comparación justa</h2>
    <p>Las dos prácticas de pronóstico comparten semilla, demanda y duración. Para la primera comparación, deja desactivada la consulta observada de Open-Meteo. Pulsa «Guardar experimento» en cada ejecución y deja que ambas lleguen al final. En «Comparar laboratorios», selecciona primero la ejecución directa como referencia.</p>
    <p>Lee la latencia junto con las solicitudes completadas, los rechazos y los timeouts. Una latencia baja entre las solicitudes que acabaron puede ocultar muchas solicitudes perdidas. Cambia después una sola condición y comprueba si la ventaja se mantiene.</p>
  </section>;
}
