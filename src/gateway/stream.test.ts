import test from 'node:test';
import assert from 'node:assert/strict';
import { consume, type Frame } from './stream.ts';

function stream(parts: string[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const p of parts) controller.enqueue(new TextEncoder().encode(p));
      controller.close();
    }
  });
}

test('conserva IDs y secuencias con fragmentación y reconexión SSE', async () => {
  const first = {
    simulationId: '00112233-4455-6677-8899-aabbccddeeff',
    sequence: 1,
    simulationTime: 1,
    type: 'state',
    payload: { status: 'RUNNING' }
  };
  const second = { ...first, sequence: 5, simulationTime: 2 };
  const a = JSON.stringify(first);
  const events: Frame[] = [];
  await consume(stream([': ping\n\ndata: ' + a.slice(0, 20), a.slice(20) + '\r', '\n\r\ndata: {"sequ']), e =>
    events.push(e)
  );
  await consume(stream(['data: ' + JSON.stringify(second) + '\n\n']), e => events.push(e));
  assert.deepEqual(events, [first, second]);
});

test('descarta tramas inválidas o superiores al límite antes de publicarlas', async () => {
  for (const value of ['{}', ' '.repeat(262145)]) {
    await assert.rejects(
      consume(stream(['data: ' + value + '\n\n']), () => assert.fail()),
      /SSE/
    );
  }
});
