import { useId, useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import type { Kind } from './editorStore';

export const nodePurpose: Record<Kind, string> = {
  generator:
    'Crea la demanda. Usa dos generadores si quieres comparar grupos de usuarios con ritmos o prioridades distintos.',
  gateway:
    'Elige una ruta para cada petición. Úsalo para repartir tráfico entre servicios que pueden resolver la misma consulta.',
  service:
    'Procesa una petición y consulta sus dependencias en orden. Úsalo para representar operaciones como tramitar un pedido.',
  database:
    'Simula una lectura o escritura. Sus plazas y tiempos permiten probar qué ocurre cuando muchos servicios consultan los mismos datos.',
  cache:
    'Recuerda las claves consultadas. Un acierto evita consultar al siguiente nodo. Es útil cuando se repiten las mismas peticiones.',
  external:
    'Representa un proveedor. Simula una pasarela de pago o elige Open-Meteo para hacer una consulta real cuando llegue una petición.'
};

export const fields = {
  pattern: {
    title: 'Patrón de generación',
    meaning:
      'Aleatorio reparte las llegadas con una media. Periódico emite al inicio y después a intervalos fijos.',
    example:
      'Usa aleatorio para visitas de usuarios y periódico para una estación. Los picos afectan a los generadores aleatorios.'
  },
  intervalSeconds: {
    title: 'Intervalo (s)',
    meaning: 'Tiempo simulado entre dos peticiones consecutivas.',
    example:
      'Con 10 segundos se genera una consulta en 0, 10, 20… Elige una duración que deje tiempo para recibir la última respuesta.',
    range: 'De 1 a 600 segundos'
  },
  apiMode: {
    title: 'Modo de API',
    meaning:
      'Simulado usa el tiempo de servicio. Open-Meteo consulta el tiempo real cuando una petición llega al nodo y consigue plaza.',
    example: 'Coloca una caché delante para reutilizar la respuesta por clave. Un acierto evita el GET real.'
  },
  city: {
    title: 'Ubicación',
    meaning: 'El nodo solicita la temperatura, humedad y precipitación de esta ciudad.',
    example:
      'Elige Bilbao para una estación en Bilbao. Las claves del generador identifican consultas de caché y no cambian la ciudad.'
  },
  label: {
    title: 'Etiqueta',
    meaning:
      'Es el nombre que verás en el grafo y al seguir los paquetes. Cambiarlo solo afecta a cómo identificas el nodo.',
    example: 'Si tienes dos API externas, llámalas «Inventario» y «Pagos» para saber cuál estás degradando.'
  },
  requestsPerSecond: {
    title: 'Solicitudes/s',
    meaning:
      'Marca cuántas peticiones genera el grupo por segundo de media. Las llegadas pueden estar más juntas o más separadas.',
    example:
      'Para simular un gol, prueba con 10 solicitudes/s y un pico ×4. Durante el pico llegarán unas 40 por segundo.',
    range: 'De 0,1 a 100 solicitudes/s'
  },
  requestKeys: {
    title: 'Secuencia de claves (separadas por comas)',
    meaning:
      'Cada clave identifica lo que pide un usuario. El generador recorre la lista y vuelve al principio.',
    example:
      'Prueba «derbi, final, derbi». Si el primer resultado sigue guardado, la caché podrá responder a la tercera consulta.',
    range: 'De 1 a 128 claves. Usa de 1 a 64 letras sin tildes, números o guiones (- y _) por clave.'
  },
  requestPriority: {
    title: 'Prioridad (0 es la más alta)',
    meaning:
      'Todas las peticiones del generador llevan este número. Solo influye al esperar en una cola PRIORITY.',
    example:
      'Da prioridad 0 a las urgencias y 7 a las consultas normales. Cuando se libere una plaza, las urgentes en espera pasarán primero.',
    range: 'De 0 a 9'
  },
  capacity: {
    title: 'Plazas',
    meaning:
      'Cuántas peticiones puede atender el nodo al mismo tiempo. En un microservicio, cada réplica tiene sus propias plazas.',
    example:
      'Si ves cola mientras todas las plazas están ocupadas, prueba a pasar de 1 a 2. Ahora dos peticiones pueden avanzar a la vez.',
    range: 'De 1 a 32 plazas'
  },
  queueLimit: {
    title: 'Límite de cola',
    meaning:
      'Cuántas peticiones pueden esperar cuando todas las plazas están ocupadas. Si la cola se llena, se rechaza la siguiente.',
    example:
      'Una cola corta absorbe una ráfaga breve. Con 0, cada petición que no encuentra plaza se rechaza al instante. Compara los rechazos con el tiempo de espera.',
    range: 'De 0 a 128 en espera'
  },
  serviceMs: {
    title: 'Servicio (ms)',
    meaning:
      'Tiempo de trabajo propio por petición en milisegundos. La espera en cola y las consultas posteriores se suman a ese tiempo.',
    example:
      'Para representar un proveedor lento, sube de 50 a 500 ms. Cada consulta lo ocupará medio segundo. La petición completa tiene un plazo de 3 segundos.',
    range: 'De 1 a 5000 ms'
  },
  queuePolicy: {
    title: 'Cola',
    meaning:
      'Decide quién ocupa la siguiente plaza libre. La petición que ya está en curso sigue trabajando.',
    example:
      'Usa FIFO para atender por orden de llegada. Elige PRIORITY si hay urgencias y quieres dar paso al número más bajo entre quienes esperan.'
  },
  balancePolicy: {
    title: 'Balanceo',
    meaning:
      'El gateway elige un servicio y aplica su política al elegir réplica. Cuando se llega directamente al microservicio, este reparte las peticiones entre sus réplicas.',
    example:
      'Usa ROUND_ROBIN para repartir por turnos entre opciones similares. Con tiempos desiguales, prueba LEAST_CONNECTIONS. Elige la opción con menos peticiones activas y en espera.'
  },
  replicas: {
    title: 'Réplicas',
    meaning:
      'Número de copias del mismo microservicio. Cada una atiende su propia cola y comparte las dependencias del grafo.',
    example:
      'Con 2 copias de 3 plazas puedes atender hasta 6 peticiones a la vez. Si la cola crece en la base de datos, añadir copias puede aumentar la espera allí.',
    range: 'De 1 a 16 réplicas'
  },
  cachePolicy: {
    title: 'Política de caché',
    meaning: 'Decide qué clave se elimina para hacer sitio cuando la caché está llena.',
    example:
      'Usa LRU para conservar lo consultado recientemente. FIFO elimina lo que entró primero. Con dos huecos y la secuencia A, B, A, C, LRU retira B y FIFO retira A.'
  },
  cacheCapacity: {
    title: 'Capacidad en claves',
    meaning:
      'Cuántos resultados distintos puede recordar la caché. Las plazas regulan cuántas consultas atiende a la vez.',
    example:
      'Si alternas Bilbao y Madrid con un solo hueco, cada ciudad desplaza a la anterior. Prueba con dos huecos y observa los aciertos.',
    range: 'De 1 a 1024 claves'
  }
};

export function NodeField({ field, children }: { field: keyof typeof fields; children: ReactElement }) {
  const [expanded, setExpanded] = useState(false);
  const helpId = useId();
  const info = fields[field];
  const fieldRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (expanded) fieldRef.current?.scrollIntoView({ block: 'nearest' });
  }, [expanded]);
  return (
    <div ref={fieldRef} className="node-field">
      <label>
        {info.title}
        {children}
      </label>
      <button
        type="button"
        className="field-toggle"
        aria-label={'Ayuda sobre ' + info.title}
        aria-expanded={expanded}
        aria-controls={helpId}
        onClick={() => setExpanded(!expanded)}
      >
        ?
      </button>
      <div id={helpId} hidden={!expanded} className="field-help">
        <p>{info.meaning}</p>
        <p>{info.example}</p>
        {'range' in info && <small>{info.range}</small>}
      </div>
    </div>
  );
}
