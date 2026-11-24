import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { createObserver } from './weather.mjs';
const observe = createObserver();
export async function handle(req, res) {
  let status = 200,
    data;
  if (req.method === 'GET' && req.url === '/health') {
    data = {
      status: 'ok'
    };
  } else if (req.method === 'GET' && req.url === '/observation') {
    try {
      data = await observe();
    } catch {
      status = 503;
      data = {
        detail: 'Observación no disponible'
      };
    }
  } else {
    status = 404;
    data = {
      detail: 'Ruta desconocida'
    };
  }
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store'
  });
  res.end(JSON.stringify(data));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  http.createServer(handle).listen(8081, '0.0.0.0');
}
