import type { Metrics } from './liveModel';
import type { Scenario } from './editorStore';

type Sample = { simulationTime: number; metrics: Metrics };
type Event = {
  sequence: number;
  simulationTime: number;
  type: string;
  payload: { command?: string; parameters?: Record<string, unknown>; scheduled?: boolean; status?: string };
};
export type Result = {
  id: string;
  name: string;
  seed: number;
  savedAt: string;
  finishReason: string;
  initialSnapshot: Scenario;
  summary: Metrics;
  metrics: Sample[];
  events: Event[];
  observations?: { observedAt: string; responseTimeMs: number; httpStatus: number; cached: boolean }[];
};

const reasons = [
  ['rateLimited', 'bloqueadas en la entrada por el límite de tráfico o la protección del proveedor'],
  ['queueRejected', 'rechazadas porque la cola estaba llena'],
  ['timedOut', 'sin respuesta dentro del plazo de 3 segundos'],
  ['linkFailed', 'perdidas por un fallo de enlace'],
  ['componentFailed', 'fallidas por un problema en un componente'],
  ['circuitOpen', 'bloqueadas por el circuito de protección de una dependencia']
] as const;

const interventions: Record<string, [string, string]> = {
  TRAFFIC_SPIKE: ['Comenzó el pico de tráfico', 'Terminó el pico de tráfico'],
  ABUSIVE_TRAFFIC: ['Comenzó el tráfico abusivo', 'Terminó el tráfico abusivo'],
  COMPONENT_FAILURE: ['Caída del nodo', 'Recuperación del nodo'],
  DEPENDENCY_DEGRADATION: ['Se añadió retraso', 'Se retiró el retraso'],
  RATE_LIMIT: ['Se limitó la entrada de peticiones', 'Se retiró el límite de entrada'],
  CIRCUIT_BREAKER: ['Se activó la protección ante fallos', 'Se desactivó la protección ante fallos'],
  CACHING: ['Se activó la caché', 'Se desactivó la caché'],
  SCALING: ['Se añadió una réplica', 'Se retiró una réplica']
};

export function describe(event: Event, scenario: Scenario) {
  const { command, parameters: p, scheduled, status } = event.payload;
  const target = scenario.topology.nodes.find(n => n.id === p?.nodeId);
  const action = interventions[String(p?.crisis ?? p?.defense)];
  if (event.type === 'COMMAND_REJECTED') return 'La orden no se pudo aplicar';
  if (action)
    return (
      action[p?.enabled ? 0 : 1] + (target ? ' · ' + target.label : '') + (scheduled ? ' (programado)' : '')
    );
  const labels: Record<string, string> = {
    PAUSE: 'Pausa',
    RESUME: 'Se reanudó la simulación',
    STOP: 'Fin manual',
    STEP: 'Avance de un evento',
    SPEED: 'Velocidad de simulación ×' + p?.speed,
    OPEN_METEO: 'Respuesta de Open-Meteo',
    RUNNING: 'Inicio de la simulación',
    COMPLETED: 'Fin del tiempo previsto',
    STOPPED: 'Simulación detenida'
  };
  return labels[command ?? status ?? ''] ?? 'Cambio de estado';
}

export const seconds = (t: number) => t.toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' s';

export function outcome(total: Metrics) {
  const losses = reasons
    .filter(([key]) => (total[key] ?? 0) > 0)
    .sort(([a], [b]) => (total[b] ?? 0) - (total[a] ?? 0));
  const lost = losses.reduce((sum, [key]) => sum + (total[key] ?? 0), 0);
  const pending = total.generated - total.completed - lost;
  return { losses, lost, pending, rate: total.generated ? total.completed / total.generated : null };
}

export function samplesFor(run: Result) {
  const end = Math.max(run.events.at(-1)?.simulationTime ?? 0, run.metrics.at(-1)?.simulationTime ?? 0);
  // A manual stop can fall between samples. At an equal timestamp the final result takes precedence.
  return [...run.metrics.filter(s => s.simulationTime < end), { simulationTime: end, metrics: run.summary }];
}
