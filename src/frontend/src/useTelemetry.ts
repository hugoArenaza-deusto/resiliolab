import { useEffect, useState } from 'react';
import { api } from './api';
import type { Frame, Snapshot } from './liveModel';

export function useTelemetry(id: string) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [series, setSeries] = useState<
    {
      time: number;
      value: number;
    }[]
  >([]);
  const [expired, setExpired] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let closed = false,
      retry: ReturnType<typeof setTimeout>,
      socket: WebSocket | undefined;
    let sequence = -1,
      terminal = false;
    const refresh = async () => {
      const state = await api<Snapshot>('/simulations/' + id + '/snapshot').catch(error => {
        if (!closed && error.message === 'Simulación desconocida') {
          terminal = true;
          setExpired(true);
          throw new Error(
            'Esta ejecución ya no está en memoria. Si la guardaste, búscala en Mis experimentos.'
          );
        }
        throw error;
      });
      if (!closed && state.sequence >= sequence) {
        sequence = state.sequence;
        terminal = ['STOPPED', 'COMPLETED', 'FAILED'].includes(state.status);
        setSnapshot(state);
      }
    };
    function connect() {
      if (closed || terminal) return;
      socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
      socket.onopen = () =>
        socket?.send(
          JSON.stringify({
            type: 'subscribe',
            simulationId: id
          })
        );
      socket.onmessage = async event => {
        const f = JSON.parse(event.data) as Frame;
        if (f.type === 'error') {
          setNotice('Acceso a la suscripción denegado');
          return;
        }
        if (f.simulationId !== id || closed) return;
        if (f.type === 'subscribed') {
          await refresh()
            .then(() => setNotice(''))
            .catch(e => setNotice(e.message));
          return;
        }
        if (f.sequence <= sequence) return;
        if (sequence >= 0 && f.sequence > sequence + 1) {
          setNotice('Hubo una interrupción en la telemetría. Se ha solicitado el estado actual.');
          setSeries([]);
          await refresh().catch(e => setNotice(e.message));
          if (f.sequence <= sequence || closed) return;
        }
        sequence = f.sequence;
        terminal = ['STOPPED', 'COMPLETED', 'FAILED'].includes(f.payload.status);
        setSnapshot(old => ({
          ...f,
          status: f.payload.status,
          events: f.type === 'metric_update' ? (old?.events ?? []) : [...(old?.events ?? []), f].slice(-32)
        }));
        if (f.payload.metrics && f.type === 'metric_update') {
          const point = {
            time: f.simulationTime,
            value: f.payload.metrics.queueLength
          };
          setSeries(old => [...old.slice(-99), point]);
        }
      };
      socket.onclose = event => {
        if (!closed && !terminal && event.code !== 1008) {
          setSeries([]);
          setNotice('Telemetría interrumpida. Reconectando…');
          retry = setTimeout(connect, 1000);
        }
        if (!closed && event.code === 1008) setNotice('Sesión o suscripción caducada');
      };
    }
    refresh()
      .then(connect)
      .catch(e => {
        if (!closed) setNotice(e.message);
      });
    const heartbeat = setInterval(() => {
      if (!closed) void refresh().catch(e => setNotice(e.message));
    }, 25000);
    return () => {
      clearInterval(heartbeat);
      closed = true;
      clearTimeout(retry);
      socket?.close();
    };
  }, [id]);
  return { snapshot, series, expired, notice, setNotice };
}
