export async function api<T>(path: string, method = 'GET', data?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api' + path, {
    method, signal,
    credentials: 'same-origin',
    headers: {
      'X-ResilioLab': 'spa',
      ...(data !== undefined ? {
        'Content-Type': 'application/json'
      } : {})
    },
    body: data === undefined ? undefined : JSON.stringify(data)
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = Array.isArray(body.detail) ? body.detail.map((e: {
      msg: string;
    }) => e.msg).join('. ') : body.detail;
    throw new Error(typeof detail === 'string' ? detail : 'Solicitud rechazada (' + response.status + ')');
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
