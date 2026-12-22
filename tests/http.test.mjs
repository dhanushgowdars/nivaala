import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { app } from '../server/app.ts';
import { readPort } from '../server/config/env.ts';
import { correlate } from '../server/log.ts';
import { handleError } from '../server/middleware/errors.ts';

async function listen(t, application) {
  const server = application.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

test('GET /health reports liveness as JSON', async t => {
  const previous = process.env.RENDER_GIT_COMMIT;
  t.after(() => {
    if (previous === undefined) delete process.env.RENDER_GIT_COMMIT;
    else process.env.RENDER_GIT_COMMIT = previous;
  });
  process.env.RENDER_GIT_COMMIT = 'a'.repeat(40);
  const base = await listen(t, app);
  const response = await fetch(`${base}/health`);
  assert.equal(response.headers.get('x-release-commit'), 'a'.repeat(40));
  process.env.RENDER_GIT_COMMIT = 'invalid';
  assert.equal((await fetch(`${base}/health`)).headers.get('x-release-commit'), null);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^application\/json/);
  assert.deepEqual(await response.json(), { status: 'ok' });
});

test('unknown routes return a JSON 404', async t => {
  const base = await listen(t, app);
  const response = await fetch(`${base}/missing`);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'Not found' });
});

test('unexpected route failures return a generic JSON 500', async t => {
  const fixture = express();
  fixture.get('/', () => { throw new Error('private fixture detail'); });
  fixture.use(handleError);
  const response = await fetch(await listen(t, fixture));
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'Internal server error' });
});

test('PORT defaults to 3000 and accepts both TCP port boundaries', () => {
  assert.equal(readPort({}), 3000);
  assert.equal(readPort({ PORT: '1' }), 1);
  assert.equal(readPort({ PORT: '65535' }), 65535);
});

test('invalid PORT fails validation before startup', () => {
  for (const PORT of ['', ' ', '0', '-1', '3000.5', '65536', 'abc', '1e3']) {
    assert.throws(() => readPort({ PORT }), { message: 'PORT must be an integer between 1 and 65535.' });
  }
});

test('unexpected failures are logged with a request ID and without their content', async t => {
  const web = express();
  web.use(correlate);
  web.get('/api/orders/:id', () => { throw new Error('address 12 Hidden Street, Bearer abc123'); });
  web.use(handleError);
  const base = await listen(t, web);
  const lines = [];
  t.mock.method(console, 'error', text => lines.push(String(text)));
  const get = id => fetch(`${base}/api/orders/${crypto.randomUUID()}?token=abc`, { headers: { 'x-request-id': id } });
  const given = crypto.randomUUID();
  const res = await get(given);
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'Internal server error' });
  assert.equal(res.headers.get('x-request-id'), given);
  const line = JSON.parse(lines[0]);
  assert.deepEqual([line.event, line.request_id, line.path, line.method], ['request_failed', given, '/api/orders/:id', 'GET']);
  assert.ok(line.ms >= 0);
  // Whole words, because a random ID can contain any short run of hex letters.
  assert.doesNotMatch(lines[0], /Hidden|Bearer|token/);
  // Only a UUID is taken from a client, so nothing else can be written into the log.
  assert.match((await get('forged value')).headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
});
