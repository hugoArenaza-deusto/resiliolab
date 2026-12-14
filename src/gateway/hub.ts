import { sessionCookie } from './access.ts';
import websocket from '@fastify/websocket';
import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import { setTimeout as delay } from 'node:timers/promises';
import { consume, type Frame } from './stream.ts';
export async function mountHub(app: FastifyInstance, backend: string, origin: string) {
  await app.register(websocket, {
    options: {
      maxPayload: 2048
    }
  });
  type Client = {
    cookie: string;
    subscriptions: Set<string>;
    expires: number;
    checking: boolean;
  };
  const clients = new Map<WebSocket, Client>();
  const stop = new AbortController();
  async function session(cookie: string) {
    const res = await fetch(backend + '/internal/session', {
      headers: {
        cookie
      },
      signal: AbortSignal.timeout(3000)
    });
    if (!res.ok) {
      await res.body?.cancel();
      return 0;
    }
    const data = (await res.json()) as {
      expiresAt: string;
    };
    return Date.parse(data.expiresAt);
  }
  app.get(
    '/ws',
    {
      websocket: true,
      preValidation: async (req, reply) => {
        if (req.headers.origin !== origin || !req.headers.cookie) return reply.code(403).send();
        if (clients.size >= 128) return reply.code(503).send();
        if (!(await session(req.headers.cookie))) return reply.code(401).send();
      }
    },
    (socket, req) => {
      const client: Client = {
        cookie: sessionCookie(req.headers.cookie),
        subscriptions: new Set(),
        expires: 0,
        checking: false
      };
      clients.set(socket, client);
      let windowStart = Date.now(),
        count = 0;
      socket.on('close', () => clients.delete(socket));
      socket.on('error', () => clients.delete(socket));
      socket.on('message', async raw => {
        try {
          if (Date.now() - windowStart >= 1000) {
            windowStart = Date.now();
            count = 0;
          }
          if (++count > 8) return socket.close(1008);
          const { type, simulationId } = JSON.parse(raw.toString());
          if (
            type !== 'subscribe' ||
            typeof simulationId !== 'string' ||
            !/^[a-f\d-]{36}$/i.test(simulationId) ||
            client.subscriptions.size >= 4
          )
            return socket.close(1008);
          const expires = await session(client.cookie);
          if (!expires) return socket.close(1008);
          const res = await fetch(backend + '/api/simulations/' + simulationId + '/snapshot', {
            headers: {
              cookie: client.cookie
            },
            signal: AbortSignal.timeout(3000)
          });
          if (!res.ok) {
            await res.body?.cancel();
            socket.send(
              JSON.stringify({
                type: 'error',
                simulationId
              })
            );
            return;
          }
          const state = (await res.json()) as {
            sequence: number;
          };
          if (!client.subscriptions.has(simulationId) && client.subscriptions.size >= 4)
            return socket.close(1008);
          client.expires = expires;
          client.subscriptions.add(simulationId);
          socket.send(
            JSON.stringify({
              type: 'subscribed',
              simulationId,
              sequence: state.sequence
            })
          );
        } catch {
          socket.close(1008);
        }
      });
    }
  );
  function publish(frame: Frame) {
    let message: string | undefined;
    for (const [socket, client] of clients) {
      if (!client.subscriptions.has(frame.simulationId)) continue;
      if (client.expires <= Date.now()) {
        socket.close(1008);
        continue;
      }
      if (socket.bufferedAmount > 262144) {
        socket.close(1013);
        continue;
      }
      if (socket.readyState === 1) socket.send((message ??= JSON.stringify(frame)));
    }
  }
  const recheck = setInterval(() => {
    for (const [socket, client] of clients) {
      if (client.checking) continue;
      client.checking = true;
      session(client.cookie)
        .then(exp => {
          client.expires = exp;
          if (!exp) socket.close(1008);
        })
        .catch(() => socket.close(1011))
        .finally(() => {
          client.checking = false;
        });
    }
  }, 10000);
  app.addHook('onResponse', async (req, reply) => {
    if (req.url.split('?')[0] === '/api/auth/logout' && reply.statusCode < 300) {
      const cookie = sessionCookie(req.headers.cookie);
      for (const [socket, client] of clients)
        if (client.cookie === cookie) {
          clients.delete(socket);
          socket.close(1008);
        }
    }
  });
  async function relay() {
    while (!stop.signal.aborted) {
      try {
        const res = await fetch(backend + '/internal/telemetry/stream', {
          signal: stop.signal
        });
        if (!res.ok || !res.body) throw new Error('Stream SSE no disponible');
        await consume(res.body as ReadableStream<Uint8Array>, publish);
      } catch {
        if (!stop.signal.aborted) app.log.warn('Conexión SSE interrumpida');
      }
      if (!stop.signal.aborted) await delay(500);
    }
  }
  app.addHook('onReady', async () => {
    void relay();
  });
  app.addHook('onClose', async () => {
    stop.abort();
    clearInterval(recheck);
    for (const s of clients.keys()) s.close();
  });
}
