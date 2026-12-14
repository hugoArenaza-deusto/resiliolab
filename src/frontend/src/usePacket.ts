import { useEffect, useState } from 'react';
import { api } from './api';
import type { Packet } from './liveModel';

export function usePacket(
  id: string,
  packetCount: number,
  status: string | undefined,
  pausedSequence: number | undefined
) {
  const [number, selectPacket] = useState(1);
  const [record, setRecord] = useState<Packet | null>(null);
  const [step, setStep] = useState<{ packet: number; index: number } | null>(null);
  const [packetError, setPacketError] = useState('');
  const available = number <= packetCount;
  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const result = await api<Packet>('/simulations/' + id + '/packets/' + number);
        if (closed) return;
        setRecord(result);
        setPacketError('');
        if (result.state !== 'inFlight' || status !== 'RUNNING') return;
      } catch (error) {
        if (closed) return;
        setPacketError((error as Error).message);
        if (status !== 'RUNNING') return;
      }
      timer = setTimeout(read, 300);
    }
    setPacketError('');
    if (available) void read();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [available, id, number, status, pausedSequence]);
  const packet = record?.id === number && available ? record : null;
  return { number, selectPacket, packet, step, setStep, packetError };
}
