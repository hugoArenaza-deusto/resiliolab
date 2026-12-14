import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './server.mjs';
test('health informa del estado del integrador', () => {
  handle(
    {
      method: 'GET',
      url: '/health'
    },
    {
      writeHead(status) {
        assert.equal(status, 200);
      },
      end(body) {
        assert.deepEqual(JSON.parse(body), {
          status: 'ok'
        });
      }
    }
  );
});
