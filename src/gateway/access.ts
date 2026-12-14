const exposed = new Set(['/api/health', '/api/openapi.json', '/api/auth/login', '/api/auth/register']);
export function requiresSession(path: string) {
  return (path === '/api' || path.startsWith('/api/')) && !exposed.has(path);
}
export function validWrite(
  method: string,
  suppliedOrigin: string | undefined,
  header: unknown,
  origin: string
) {
  return ['GET', 'HEAD', 'OPTIONS'].includes(method) || (suppliedOrigin === origin && header === 'spa');
}
export function sessionCookie(value: string | undefined) {
  return (
    value
      ?.split(';')
      .map(c => c.trim())
      .find(c => /^(?:__Host-)?resiliolab_session=[A-Za-z0-9_-]+$/.test(c)) ?? ''
  );
}
export function authLimiter(now = Date.now) {
  const attempts = new Map<
    string,
    {
      start: number;
      count: number;
    }
  >();
  return (ip: string) => {
    const time = now();
    for (const [key, v] of attempts) if (time - v.start >= 60000) attempts.delete(key);
    const record = attempts.get(ip) ?? {
      start: time,
      count: 0
    };
    if (attempts.size >= 1024 && !attempts.has(ip)) return false;
    record.count++;
    attempts.set(ip, record);
    return record.count <= 15;
  };
}
