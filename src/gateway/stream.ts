export type Frame = {
  simulationId: string;
  sequence: number;
  simulationTime: number;
  type: string;
  payload: Record<string, unknown>;
};
const eventTypes = new Set(['state', 'metric_update', 'COMMAND_APPLIED', 'COMMAND_REJECTED']);
function parseFrame(data: string): Frame {
  const frame = JSON.parse(data);
  if (
    !frame ||
    typeof frame.simulationId !== 'string' ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(frame.simulationId) ||
    !Number.isSafeInteger(frame.sequence) ||
    frame.sequence < 0 ||
    !Number.isFinite(frame.simulationTime) ||
    frame.simulationTime < 0 ||
    !eventTypes.has(frame.type) ||
    !frame.payload ||
    Array.isArray(frame.payload) ||
    typeof frame.payload !== 'object'
  )
    throw new Error('Telemetría SSE inválida');
  return frame;
}

export async function consume(body: ReadableStream<Uint8Array>, publish: (frame: Frame) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer = (buffer + decoder.decode(value, { stream: true })).replaceAll('\r\n', '\n');
      let boundary;
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        if (boundary > 262144) throw new Error('Trama SSE demasiado grande');
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const data = block
          .split('\n')
          .filter(line => line.startsWith('data:'))
          .map(line => line.slice(5).trimStart())
          .join('\n');
        if (data) publish(parseFrame(data));
      }
      if (buffer.length > 262144) throw new Error('Trama SSE demasiado grande');
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}
