import test from 'node:test';
import assert from 'node:assert/strict';
import { authLimiter, requiresSession, sessionCookie, validWrite } from './access.ts';
test('protege escrituras, mantiene privada la API y normaliza la cookie', () => {
  assert.equal(validWrite('POST', 'http://otro', 'spa', 'http://localhost:8080'), false);
  assert.equal(validWrite('POST', 'http://localhost:8080', undefined, 'http://localhost:8080'), false);
  assert.equal(validWrite('PATCH', 'http://localhost:8080', 'spa', 'http://localhost:8080'), true);
  assert.ok(requiresSession('/api/scenarios'));
  assert.equal(requiresSession('/api/auth/register'), false);
  assert.equal(sessionCookie('theme=dark; resiliolab_session=abc-123'), 'resiliolab_session=abc-123');
});
test('límite de autenticación por IP y minuto', () => {
  let clock = 0;
  const allow = authLimiter(() => clock);
  for (let i = 0; i < 15; i++) assert.ok(allow('local'));
  assert.equal(allow('local'), false);
  clock += 60000;
  assert.ok(allow('local'));
});
