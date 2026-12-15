export type Metrics = {
  links?: Record<string, { attempts: number; failed: number; timeouts: number }>;
  linkFailed?: number;
  packetCount?: number;
  weatherPacket?: number | null;
  traffic?: Record<string, string[]>;
  generated: number;
  admitted: number;
  completed: number;
  rateLimited: number;
  queueRejected: number;
  timedOut: number;
  queueLength: number;
  p95Ms: number | null;
  avgMs: number | null;
  throughput: number;
  abusiveTraffic: boolean;
  componentFailed: number;
  circuitOpen: number;
  nodes: Record<
    string,
    {
      kind: string;
      active: number;
      queued: number;
      visits: number;
      down: boolean;
      degraded: boolean;
      cacheEnabled: boolean;
      hits?: number;
      misses?: number;
      breaker: string | null;
      draining: number;
      replicaAssignments: number[];
    }
  >;
  spike: boolean;
  rateLimit: boolean;
};
export type Payload = {
  status: string;
  speed: number;
  metrics?: Metrics;
  command?: string;
  parameters?: { crisis?: string; defense?: string; nodeId?: string; enabled?: boolean; speed?: number };
};
export type Packet = {
  id: number;
  source: string;
  node: string;
  started: number;
  updated: number;
  state: string;
  hops: string[];
  transfers?: { source: string; target: string; result: 'delivered' | 'timedOut' | 'linkFailed' }[];
  payload: {
    key: string;
    priority: number;
    weather?: {
      nodeId: string;
      city: string;
      cacheId?: string;
      error?: string;
      cached: boolean;
      stale: boolean;
      observedAt: string;
      httpStatus: number;
      responseTimeMs: number;
      exchange?: { method: string; url: string; body: null; response: unknown };
    }[];
  };
};
export const packetStates: Record<string, string> = {
  inFlight: 'En curso',
  completed: 'Completado',
  rateLimited: 'Rechazado por límite',
  linkFailed: 'Fallo de enlace',
  componentFailed: 'Fallo de componente',
  queueRejected: 'Cola llena',
  circuitOpen: 'Circuito abierto',
  timedOut: 'Tiempo agotado'
};
export type Frame = {
  simulationId: string;
  sequence: number;
  simulationTime: number;
  type: string;
  payload: Payload;
};
export type Snapshot = Frame & {
  status: string;
  events: Frame[];
};
export const states: Record<string, string> = {
  QUEUED: 'En espera',
  RUNNING: 'En curso',
  PAUSED: 'En pausa',
  COMPLETED: 'Completada',
  STOPPED: 'Finalizada',
  FAILED: 'Error'
};
export const operations: Record<string, string> = {
  OPEN_METEO: 'Respuesta real de Open-Meteo',
  TRAFFIC_SPIKE: 'Pico de tráfico',
  ABUSIVE_TRAFFIC: 'Tráfico abusivo',
  RATE_LIMIT: 'Límite de tráfico',
  COMPONENT_FAILURE: 'Caída',
  DEPENDENCY_DEGRADATION: 'Degradación',
  CIRCUIT_BREAKER: 'Circuit breaker',
  CACHING: 'Caché',
  SCALING: 'Escalado',
  STEP: 'Avance de un evento',
  SPEED: 'Velocidad',
  PAUSE: 'Pausa',
  RESUME: 'Reanudación',
  STOP: 'Fin manual'
};

export function eventText(frame: Frame, nodeName: (id: string) => string) {
  const { command, parameters, status } = frame.payload;
  if (!command) return states[status] ?? status;
  const action = parameters?.crisis ?? parameters?.defense ?? command;
  const details = [operations[action] ?? action];
  if (parameters?.nodeId) details.push(nodeName(parameters.nodeId));
  if (frame.type === 'COMMAND_REJECTED') details.push('Orden rechazada');
  else if (action === 'SCALING') details.push(parameters?.enabled ? '+1 réplica' : '−1 réplica');
  else if (parameters?.enabled !== undefined)
    details.push(parameters.enabled ? 'Activación' : 'Desactivación');
  else if (parameters?.speed) details.push(parameters.speed + '×');
  return details.join(' · ');
}
