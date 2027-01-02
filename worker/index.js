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

function jsonError(status, errorCode, message, requestId, path) {
  // Same shape as the API's own error body, so the site shows one kind of message.
  return new Response(JSON.stringify({ statusCode: status, errorCode, message, timestamp: new Date().toISOString(), path, requestId }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-request-id': requestId },
  });
}

/** Correlation ID shared by Cloudflare logs (cf-ray), this Worker's errors and the API's logs. */
export function requestIdFor(request) {
  const ray = request.headers.get('cf-ray');
  return ray && /^[A-Za-z0-9-]{8,64}$/.test(ray) ? `cf-${ray}` : crypto.randomUUID();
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
  const incoming = new URL(request.url);
  const requestId = requestIdFor(request);
  const origin = apiOrigin(env);
  if (!origin) {
    return jsonError(503, 'API_NOT_CONFIGURED', 'The processing server is not configured yet. Browser-only tools still work.', requestId, incoming.pathname);
  }

  const target = new URL(incoming.pathname + incoming.search, origin);

  const headers = new Headers(request.headers);
  for (const name of DROP_REQUEST_HEADERS) headers.delete(name);
  const visitorIp = request.headers.get('cf-connecting-ip');
  const secret = String(env?.PROXY_SHARED_SECRET ?? '');
  if (visitorIp && secret.length >= 32) {
    headers.set(SECRET_HEADER, secret);
    headers.set(CLIENT_IP_HEADER, visitorIp);
  }
  headers.set('x-request-id', requestId);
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
    console.error(JSON.stringify({ level: 'error', requestId, path: incoming.pathname, time: new Date().toISOString(), error: timedOut ? 'timeout' : String(err?.message ?? err) }));
    return timedOut
      ? jsonError(504, 'API_TIMEOUT', 'The processing server took too long to answer. Please try again with a smaller file.', requestId, incoming.pathname)
      : jsonError(502, 'API_UNREACHABLE', 'The processing server is not reachable right now. Please try again in a minute.', requestId, incoming.pathname);
  }

  const out = new Headers(upstream.headers);
  out.delete('set-cookie'); // the API sets none; never let one leak onto filezyro.com
  out.delete('x-powered-by');
  if (!out.has('x-request-id')) out.set('x-request-id', requestId);
  if (!out.has('cache-control')) out.set('cache-control', 'no-store');
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: out });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      try {
        return await proxyApi(request, env);
      } catch (err) {
        // Never let an unexpected Worker error escape as Cloudflare's generic error page.
        const requestId = requestIdFor(request);
        console.error(JSON.stringify({ level: 'error', requestId, path: pathname, time: new Date().toISOString(), error: String(err?.message ?? err) }));
        return jsonError(500, 'PROXY_ERROR', 'Something went wrong while contacting the processing server. Please try again.', requestId, pathname);
      }
    }
    return env.ASSETS.fetch(request);
  },
};
