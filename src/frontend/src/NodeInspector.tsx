import { Icon } from './Icons';
import { kinds, type GraphNode, type Scenario } from './editorStore';
import { Measure } from './Measure';
import type { Metrics } from './liveModel';

type NodeMetrics = Metrics['nodes'][string];
type Command = (name: string, enabled: boolean, nodeId?: string) => unknown;

export function NodeInspector({
  scenario,
  selected,
  select,
  target,
  n,
  m,
  active,
  finished,
  saved,
  canSave,
  recording,
  real,
  randomTraffic,
  crisis,
  defense
}: {
  scenario: Scenario;
  selected: string;
  select: (id: string) => void;
  target?: GraphNode;
  n?: NodeMetrics;
  m?: Metrics;
  active: boolean;
  finished: boolean;
  saved: boolean;
  canSave: boolean;
  recording: string;
  real: boolean;
  randomTraffic: boolean;
  crisis: Command;
  defense: Command;
}) {
  return (
    <aside className="live-inspector" aria-label="Inspector">
      <label>
        Inspeccionar
        <select value={selected} onChange={event => select(event.target.value)}>
          <option value="">Tráfico global</option>
          {scenario.topology.nodes.map(node => (
            <option key={node.id} value={node.id}>
              {node.label}
            </option>
          ))}
        </select>
      </label>
      {target && (
        <button className="reset-inspector" onClick={() => select('')}>
          ← Tráfico global
        </button>
      )}
      {finished && (
        <p>
          La simulación ha terminado.{' '}
          {saved
            ? 'Puedes reproducirla en Mis experimentos.'
            : canSave && !recording
              ? 'Guarda el experimento antes de salir para conservarlo.'
              : 'Puedes revisar las métricas y los paquetes.'}
        </p>
      )}
      {target && (
        <h2>
          <Icon name={target.kind} />
          {kinds[target.kind]}
        </h2>
      )}
      {target?.kind === 'generator' && (
        <p>
          {target.pattern === 'PERIODIC'
            ? 'Cada ' + target.intervalSeconds + ' s'
            : target.requestsPerSecond + ' solicitudes/s de base'}{' '}
          · prioridad {target.requestPriority ?? 1}
        </p>
      )}
      {target?.apiMode === 'OPEN_METEO' && (
        <p>Open-Meteo · {target.city} · máximo una llamada cada 5 s. Consulta el resultado en Paquetes.</p>
      )}
      {n && (
        <dl className="node-stats">
          <div>
            <dt>En curso</dt>
            <dd>{n.active}</dd>
          </div>
          <div>
            <dt>En cola</dt>
            <dd>{n.queued}</dd>
          </div>
          <div>
            <dt>Visitas</dt>
            <dd>{n.visits}</dd>
          </div>
        </dl>
      )}
      {m && !n && (
        <>
          <p>
            {target
              ? 'Estas medidas afectan a todos los generadores.'
              : 'Selecciona un nodo del grafo para ver su actividad y probar una caída o una defensa.'}
          </p>
          <fieldset disabled={!active || !randomTraffic}>
            <legend>Crisis de tráfico</legend>
            <Measure
              label={m.spike ? 'Retirar pico' : 'Inyectar pico ×4'}
              pressed={m.spike}
              effect={
                m.spike
                  ? 'Restaura el ritmo habitual de los generadores.'
                  : 'Multiplica por cuatro la tasa de los generadores aleatorios. Observa si crecen las colas y la latencia.'
              }
              onClick={() => crisis('TRAFFIC_SPIKE', !m.spike)}
            />
            <Measure
              disabled={real}
              label={m.abusiveTraffic ? 'Retirar tráfico abusivo' : 'Simular tráfico abusivo'}
              pressed={m.abusiveTraffic}
              effect={
                real
                  ? 'El tráfico abusivo está deshabilitado con proveedores reales.'
                  : m.abusiveTraffic
                    ? 'Detiene las nuevas solicitudes abusivas.'
                    : 'Añade solicitudes con la clave abuse al doble de la tasa base. Compiten por los mismos recursos.'
              }
              onClick={() => crisis('ABUSIVE_TRAFFIC', !m.abusiveTraffic)}
            />
          </fieldset>
          <fieldset disabled={!active}>
            <legend>Protección</legend>
            <Measure
              label={m.rateLimit ? 'Retirar límite' : 'Limitar a 8 req/s'}
              pressed={m.rateLimit}
              effect={
                m.rateLimit
                  ? 'Permite que toda la demanda vuelva a entrar al grafo.'
                  : 'Admite ocho solicitudes por segundo de media, con ráfagas de hasta ocho. El exceso se rechaza en origen.'
              }
              onClick={() => defense('RATE_LIMIT', !m.rateLimit)}
            />
          </fieldset>
        </>
      )}
      {n && (
        <div key={selected}>
          <fieldset disabled={!active}>
            <legend>Crisis</legend>
            <Measure
              label={n.down ? 'Recuperar componente' : 'Simular caída'}
              pressed={n.down}
              effect={
                n.down
                  ? 'Vuelve a aceptar nuevas solicitudes.'
                  : 'Interrumpe las solicitudes activas en este nodo y hace fallar las nuevas hasta que lo recuperes.'
              }
              onClick={() => crisis('COMPONENT_FAILURE', !n.down, selected)}
            />
            {['database', 'external'].includes(n.kind) && (
              <Measure
                label={n.degraded ? 'Restaurar latencia' : 'Degradar dependencia'}
                pressed={n.degraded}
                effect={
                  n.degraded
                    ? 'Recupera el tiempo de servicio configurado para las siguientes solicitudes.'
                    : 'Añade tres segundos simulados al servicio. Las solicitudes pueden agotar su tiempo de espera.'
                }
                onClick={() => crisis('DEPENDENCY_DEGRADATION', !n.degraded, selected)}
              />
            )}
          </fieldset>
          {n.kind !== 'gateway' && (
            <fieldset disabled={!active}>
              <legend>Medidas de mitigación</legend>
              {['database', 'external'].includes(n.kind) && (
                <Measure
                  label={n.breaker ? 'Desactivar circuito · ' + n.breaker : 'Activar circuit breaker'}
                  pressed={!!n.breaker}
                  effect={
                    n.breaker
                      ? 'Vuelve a enviar solicitudes a la dependencia aunque acumule fallos.'
                      : 'Si se acumulan fallos, corta temporalmente las llamadas a esta dependencia. Tras dos segundos simulados permite una prueba de recuperación.'
                  }
                  onClick={() => defense('CIRCUIT_BREAKER', !n.breaker, selected)}
                />
              )}
              {n.kind === 'cache' && (
                <>
                  <small>
                    {n.hits} aciertos · {n.misses} fallos de caché
                  </small>
                  <Measure
                    label={n.cacheEnabled ? 'Desactivar caché' : 'Activar caché'}
                    pressed={n.cacheEnabled}
                    effect={
                      n.cacheEnabled
                        ? 'Envía también las claves conocidas a la dependencia.'
                        : 'Responde localmente a las claves almacenadas y evita visitar los nodos posteriores en los aciertos.'
                    }
                    onClick={() => defense('CACHING', !n.cacheEnabled, selected)}
                  />
                </>
              )}
              {n.kind === 'service' && (
                <>
                  <small>
                    {n.replicaAssignments.length} réplicas · {n.draining} en retirada
                  </small>
                  <Measure
                    label="Añadir réplica"
                    disabled={n.replicaAssignments.length + n.draining >= 16}
                    effect="Añade capacidad en paralelo. El balanceador podrá enviar nuevas solicitudes a esa réplica."
                    onClick={() => defense('SCALING', true, selected)}
                  />
                  <Measure
                    label="Retirar réplica"
                    disabled={n.replicaAssignments.length <= 1}
                    effect="La réplica deja de recibir solicitudes nuevas y termina el trabajo que ya tenía asignado."
                    onClick={() => defense('SCALING', false, selected)}
                  />
                </>
              )}
            </fieldset>
          )}
        </div>
      )}
    </aside>
  );
}
