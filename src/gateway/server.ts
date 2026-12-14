import Fastify from 'fastify';
import { authLimiter, requiresSession, sessionCookie, validWrite } from './access.ts';
import proxy from '@fastify/http-proxy';
import { mountHub } from './hub.ts';
const backend = process.env.SIMULATION_URL ?? 'http://simulation:8000';
const frontend = process.env.FRONTEND_URL ?? 'http://frontend:80';
const origin = process.env.PUBLIC_ORIGIN ?? 'http://localhost:8080';
const gateway = Fastify({
  logger: true,
  bodyLimit: 131072
});
const allowAuth = authLimiter();
gateway.addHook('onRequest', async (req, reply) => {
  const path = req.url.split('?')[0];
  if (
    path.startsWith('/api/') &&
    !validWrite(req.method, req.headers.origin, req.headers['x-resiliolab'], origin)
  )
    return reply.code(403).send({
      detail: 'Origen o cabecera CSRF incorrectos'
    });
  if (['/api/auth/login', '/api/auth/register'].includes(path) && !allowAuth(req.ip))
    return reply.code(429).send({
      detail: 'Demasiados intentos'
    });
  if (requiresSession(path)) {
    const cookie = sessionCookie(req.headers.cookie);
    if (!cookie)
      return reply.code(401).send({
        detail: 'Sesión requerida'
      });
    const auth = await fetch(backend + '/internal/session', {
      headers: {
        cookie
      },
      signal: AbortSignal.timeout(3000)
    });
    await auth.body?.cancel();
    if (!auth.ok)
      return reply.code(auth.status === 401 ? 401 : 503).send({
        detail: 'Sesión no disponible'
      });
  }
});
await mountHub(gateway, backend, origin);
await gateway.register(proxy, {
  upstream: backend,
  prefix: '/api',
  rewritePrefix: '/api',
  proxyPayloads: false
});
await gateway.register(proxy, {
  upstream: frontend,
  prefix: '/',
  httpMethods: ['GET', 'HEAD']
});
await gateway.listen({
  host: '0.0.0.0',
  port: 8080
});
