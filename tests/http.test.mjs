import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { app } from '../server/app.ts';
import { readPort } from '../server/config/env.ts';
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
