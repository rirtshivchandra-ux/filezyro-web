/**
 * FileZyro edge Worker.
 *
 * Static pages are served straight from Workers static assets; this script runs only for
 * /api/* (see run_worker_first in wrangler.jsonc) and forwards those requests to the existing
 * NestJS server, so the site and the API share one origin: https://filezyro.com/api/v1/...
 *
 * Settings (Cloudflare dashboard or `wrangler secret put`):
 *   API_ORIGIN           e.g. https://your-api-host.example  (no path; the /api/... path is kept)
 *   PROXY_SHARED_SECRET  32+ random characters, the same value as the API's PROXY_SHARED_SECRET
 */

const SECRET_HEADER = 'x-filezyro-proxy-secret';
const CLIENT_IP_HEADER = 'x-filezyro-client-ip';
const TIMEOUT_MS = 120_000;

// Hop-by-hop headers and anything a visitor could use to impersonate the proxy.
const DROP_REQUEST_HEADERS = [
  'connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer',
  'host', 'cookie', SECRET_HEADER, CLIENT_IP_HEADER,
  'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'forwarded',
];

function jsonError(status, errorCode, message) {
  return new Response(JSON.stringify({ statusCode: status, errorCode, message }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/** Returns the configured origin (scheme + host) or null when missing or not https (http allowed for localhost). */
export function apiOrigin(env) {
  const raw = String(env?.API_ORIGIN ?? '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export async function proxyApi(request, env, fetchImpl = fetch) {
  const origin = apiOrigin(env);
  if (!origin) {
    return jsonError(503, 'API_NOT_CONFIGURED', 'The processing server is not configured yet. Browser-only tools still work.');
  }

  const incoming = new URL(request.url);
  const target = new URL(incoming.pathname + incoming.search, origin);

  const headers = new Headers(request.headers);
  for (const name of DROP_REQUEST_HEADERS) headers.delete(name);
  const visitorIp = request.headers.get('cf-connecting-ip');
  const secret = String(env?.PROXY_SHARED_SECRET ?? '');
  if (visitorIp && secret.length >= 32) {
    headers.set(SECRET_HEADER, secret);
    headers.set(CLIENT_IP_HEADER, visitorIp);
  }
  headers.set('x-forwarded-host', incoming.host);
  headers.set('x-forwarded-proto', incoming.protocol.replace(':', ''));

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  let upstream;
  try {
    upstream = await fetchImpl(target.toString(), {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(hasBody ? { duplex: 'half' } : {}),
    });
  } catch (err) {
    const timedOut = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return timedOut
      ? jsonError(504, 'API_TIMEOUT', 'The processing server took too long to answer. Please try again with a smaller file.')
      : jsonError(502, 'API_UNREACHABLE', 'The processing server is not reachable right now. Please try again in a minute.');
  }

  const out = new Headers(upstream.headers);
  out.delete('set-cookie'); // the API sets none; never let one leak onto filezyro.com
  out.delete('x-powered-by');
  if (!out.has('cache-control')) out.set('cache-control', 'no-store');
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: out });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/')) return proxyApi(request, env);
    return env.ASSETS.fetch(request);
  },
};
