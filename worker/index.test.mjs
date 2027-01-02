import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker, { apiOrigin, proxyApi } from './index.js';

const SECRET = 's'.repeat(40);
const env = { API_ORIGIN: 'https://api.example.test', PROXY_SHARED_SECRET: SECRET };

function capture(response = new Response('{"status":"ok"}', { status: 200, headers: { 'content-type': 'application/json' } })) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    return typeof response === 'function' ? response() : response;
  };
  return { calls, impl };
}

test('apiOrigin accepts https (and http only for localhost), rejects the rest', () => {
  assert.equal(apiOrigin({ API_ORIGIN: 'https://api.example.test/ignored/path' }), 'https://api.example.test');
  assert.equal(apiOrigin({ API_ORIGIN: 'http://127.0.0.1:3001' }), 'http://127.0.0.1:3001');
  assert.equal(apiOrigin({ API_ORIGIN: 'http://api.example.test' }), null);
  assert.equal(apiOrigin({ API_ORIGIN: 'not a url' }), null);
  assert.equal(apiOrigin({}), null);
});

test('forwards path and query, sets the visitor IP with the secret, strips spoofable headers', async () => {
  const { calls, impl } = capture();
  const req = new Request('https://filezyro.com/api/v1/health?x=1', {
    headers: {
      'cf-connecting-ip': '198.51.100.7',
      'x-filezyro-client-ip': '1.2.3.4',
      'x-filezyro-proxy-secret': 'guess',
      'x-forwarded-for': '1.2.3.4',
      cookie: 'a=b',
    },
  });
  const res = await proxyApi(req, env, impl);
  assert.equal(res.status, 200);
  assert.equal(calls[0].url, 'https://api.example.test/api/v1/health?x=1');
  const h = calls[0].init.headers;
  assert.equal(h.get('x-filezyro-client-ip'), '198.51.100.7');
  assert.equal(h.get('x-filezyro-proxy-secret'), SECRET);
  assert.equal(h.get('x-forwarded-for'), null);
  assert.equal(h.get('cookie'), null);
  assert.equal(h.get('x-forwarded-host'), 'filezyro.com');
  assert.equal(calls[0].init.redirect, 'manual');
});

test('correlation id: cf-ray is forwarded as X-Request-Id and echoed on Worker errors', async () => {
  const { calls, impl } = capture();
  await proxyApi(new Request('https://filezyro.com/api/v1/health', { headers: { 'cf-ray': '8f1d2c3b4a5e6f70-BOM' } }), env, impl);
  assert.equal(calls[0].init.headers.get('x-request-id'), 'cf-8f1d2c3b4a5e6f70-BOM');
  const origError = console.error; console.error = () => {};
  try {
    const down = await proxyApi(new Request('https://filezyro.com/api/v1/x', { headers: { 'cf-ray': '8f1d2c3b4a5e6f70-BOM' } }), env, async () => { throw new TypeError('down'); });
    const body = await down.json();
    assert.equal(body.requestId, 'cf-8f1d2c3b4a5e6f70-BOM');
    assert.equal(body.path, '/api/v1/x');
    assert.equal(down.headers.get('x-request-id'), 'cf-8f1d2c3b4a5e6f70-BOM');
  } finally { console.error = origError; }
});

test('an unexpected Worker error on /api is a JSON 500, and never affects page requests', async () => {
  const origError = console.error; console.error = () => {};
  try {
    const broken = { API_ORIGIN: 'https://api.example.test', PROXY_SHARED_SECRET: SECRET, ASSETS: { fetch: async () => new Response('page') } };
    Object.defineProperty(broken, 'API_ORIGIN', { get() { throw new Error('boom'); } });
    const res = await worker.fetch(new Request('https://filezyro.com/api/v1/health'), broken);
    assert.equal(res.status, 500);
    assert.equal((await res.json()).errorCode, 'PROXY_ERROR');
    const page = await worker.fetch(new Request('https://filezyro.com/word-counter'), broken);
    assert.equal(await page.text(), 'page');
  } finally { console.error = origError; }
});

test('without a valid secret the visitor-IP headers are not sent', async () => {
  const { calls, impl } = capture();
  const req = new Request('https://filezyro.com/api/v1/health', { headers: { 'cf-connecting-ip': '198.51.100.7' } });
  await proxyApi(req, { API_ORIGIN: env.API_ORIGIN, PROXY_SHARED_SECRET: 'short' }, impl);
  assert.equal(calls[0].init.headers.get('x-filezyro-client-ip'), null);
  assert.equal(calls[0].init.headers.get('x-filezyro-proxy-secret'), null);
});

test('streams a multipart POST body through and keeps API response headers', async () => {
  const { calls, impl } = capture(new Response('jpeg', { status: 201, headers: { 'x-filezyro-metadata': '{"a":1}', 'set-cookie': 'x=y', 'x-powered-by': 'Express' } }));
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array([1, 2, 3])]), 'a.jpg');
  const req = new Request('https://filezyro.com/api/v1/document/passport-photo', { method: 'POST', body: form });
  const res = await proxyApi(req, env, impl);
  assert.equal(res.status, 201);
  assert.equal(calls[0].init.method, 'POST');
  assert.ok(calls[0].init.body);
  assert.equal(res.headers.get('x-filezyro-metadata'), '{"a":1}');
  assert.equal(res.headers.get('set-cookie'), null);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(await res.text(), 'jpeg');
});

test('clear JSON errors: not configured 503, unreachable 502, timeout 504; upstream errors pass through', async () => {
  const req = () => new Request('https://filezyro.com/api/v1/health');
  const notSet = await proxyApi(req(), {}, capture().impl);
  assert.equal(notSet.status, 503);
  assert.equal((await notSet.json()).errorCode, 'API_NOT_CONFIGURED');

  const down = await proxyApi(req(), env, async () => { throw new TypeError('connect failed'); });
  assert.equal(down.status, 502);
  assert.equal((await down.json()).errorCode, 'API_UNREACHABLE');

  const slow = await proxyApi(req(), env, async () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }); });
  assert.equal(slow.status, 504);

  const tooBig = await proxyApi(req(), env, capture(new Response('{"message":"too big"}', { status: 413 })).impl);
  assert.equal(tooBig.status, 413);
});

test('default export sends only /api/* to the API and everything else to static assets', async () => {
  let assetHits = 0;
  const envWithAssets = { ...env, ASSETS: { fetch: async () => { assetHits++; return new Response('page'); } } };
  const page = await worker.fetch(new Request('https://filezyro.com/remove-background'), envWithAssets);
  assert.equal(await page.text(), 'page');
  assert.equal(assetHits, 1);
  // /apiary is a normal path, not the API.
  await worker.fetch(new Request('https://filezyro.com/apiary'), envWithAssets);
  assert.equal(assetHits, 2);
});
