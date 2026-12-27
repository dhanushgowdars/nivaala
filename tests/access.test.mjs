// Who reaches what (8E.3A): the first page for every kind of client, fair use of the model, and browser pages that may call MCP.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import express from 'express';
import { openStage } from '../scripts/benchmark/harness.mjs';
import { browserOrigins, mcpRoutes } from '../server/mcp/http.ts';
import { pages, site } from '../server/web.ts';

const listen = app => new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });

test('the site answers a browser, a link checker and HEAD alike, and never stands in for the API', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'site-'));
  writeFileSync(join(folder, 'index.html'), '<h1>Nivaala</h1>');
  const app = express();
  app.use(site(folder));
  app.use((_req, res) => { res.status(404).json({ error: 'Not found' }); });
  const server = await listen(app);
  t.after(() => { server.close(); rmSync(folder, { recursive: true }); });
  // Plain node:http, because fetch adds an Accept of its own.
  const ask = (path, method = 'GET', accept) => new Promise((resolve, reject) => request({ port: server.address().port, host: '127.0.0.1', path, method, headers: accept ? { accept } : {} },
    res => { let body = ''; res.on('data', d => { body += d; }).on('end', () => resolve([res.statusCode, res.headers['content-type']?.split(';')[0], body])); }).on('error', reject).end());
  for (const accept of [undefined, '*/*', 'text/html', 'text/html,application/xhtml+xml,*/*;q=0.8']) for (const path of ['/', '/explore', '/dish/masala-dosa']) {
    assert.deepEqual(await ask(path, 'GET', accept), [200, 'text/html', '<h1>Nivaala</h1>'], `${path} ${accept}`);
    assert.deepEqual(await ask(path, 'HEAD', accept), [200, 'text/html', ''], `HEAD ${path} ${accept}`);
  }
  assert.equal((await ask('/missing', 'GET', 'text/html'))[0], 200, 'a browser gets the page that says so');
  for (const [, path] of readFileSync('web/src/App.tsx', 'utf8').matchAll(/path="\/?([^"*]+)"/g)) assert.match('/' + path, pages);
  for (const [path, method, accept] of [['/api', 'GET', '*/*'], ['/api/nothing', 'GET', '*/*'], ['/api/nothing', 'HEAD', undefined], ['/mcp', 'GET', '*/*'], ['/mcp/x', 'HEAD', undefined], ['/health/x', 'GET', '*/*'], ['/ready/x', 'GET', '*/*'],
    ['/missing.js', 'GET', '*/*'], ['/favicon.png', 'HEAD', undefined], ['/', 'GET', 'application/json'], ['/missing', 'GET', '*/*'], ['/', 'POST', '*/*'], ['/explore', 'DELETE', '*/*']]) assert.equal((await ask(path, method, accept))[0], 404, `${method} ${path} ${accept}`);
});

test('browser pages reach MCP only from the exact origins of the setting, and still need the token', async t => {
  const open = async setting => { const app = express(); app.use('/mcp', mcpRoutes(undefined, { MCP_BROWSER_ORIGINS: setting })); const s = await listen(app); t.after(() => s.close()); return `http://127.0.0.1:${s.address().port}/mcp`; };
  const inspector = 'http://localhost:6274', before = { method: 'OPTIONS', headers: { origin: inspector, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization' } };
  const closed = await open(undefined);
  assert.equal((await fetch(closed, before)).status, 403, 'none by default');
  const opened = await open(`${inspector}, https://client.example`);
  const allowed = await fetch(opened, before);
  assert.deepEqual([allowed.status, allowed.headers.get('access-control-allow-origin'), allowed.headers.get('access-control-allow-credentials')], [204, inspector, null]);
  assert.match(allowed.headers.get('access-control-allow-headers'), /Authorization/);
  const call = await fetch(opened, { method: 'POST', headers: { origin: inspector, 'content-type': 'application/json' }, body: '{}' });
  assert.deepEqual([call.status, call.headers.get('access-control-allow-origin')], [401, inspector]);
  for (const origin of ['http://localhost:6275', 'https://localhost:6274', 'http://localhost:6274.evil.example', 'https://evil.client.example', 'null'])
    assert.deepEqual(await fetch(opened, { ...before, headers: { ...before.headers, origin } }).then(r => [r.status, r.headers.get('access-control-allow-origin')]), [403, null], origin);
  const { error } = console;
  console.error = () => {};
  try { assert.deepEqual([...browserOrigins('*, http://client.example, https://client.example/path, null, https://*.example, https://ok.example, http://127.0.0.1:6274')], ['https://ok.example', 'http://127.0.0.1:6274']); } finally { console.error = error; }
});

const url = process.env.TEST_DATABASE_URL;
test('the calls of the day are shared fairly', { skip: !url }, async t => {
  const stage = await openStage(url, { restaurants: [{ id: 'R801', name: 'One', city: 'Pune', cuisine: 'Chinese', rating: 4, lat: 18.53, lng: 73.85, description: 'x', is_open: true, open_hours: 'Always', price_band: 2 }],
    dishes: [{ id: 'D8001', restaurant_id: 'R801', name: 'Veg Hakka Noodles', price: 100, spice_level: 2, allergens: [], veg_type: 'veg', jain_friendly: false, rating: 4, prep_minutes: 10 }] }, 'fair');
  t.after(() => stage.close());
  const json = { 'content-type': 'application/json', 'X-Nivaala': '1' };
  let sent = 0;
  const send = async () => { sent++; return Response.json({ choices: [{ message: { content: 'Hello.' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }); };
  const http = await stage.serve({ AI_PROVIDER: 'groq', GROQ_API_KEY: 'fixture', AI_DAILY_CALLS: '20', AI_PERSON_DAILY_CALLS: '4', AI_EVALUATION_CALLS: '5' }, { mcp: [] }, send);
  t.after(() => http.close());
  const talker = headers => { let conversation, last; return async message => {
    const body = await (await fetch(http.base + '/api/chat', { method: 'POST', headers, body: JSON.stringify({ turn_id: crypto.randomUUID(), message, ...(conversation ? { conversation_id: conversation, reply_to: last } : {}) }) })).json();
    conversation = body.conversation_id; last = body.turn_id;
    return body;
  }; };
  const guest = async () => talker({ ...json, cookie: (await fetch(http.base + '/api/auth/guest', { method: 'POST', headers: json, body: JSON.stringify({ city: 'Pune', diet: 'veg', allergens: [], budget: 500 }) })).headers.get('set-cookie').split(';')[0] });
  const account = async () => talker({ ...json, cookie: (await fetch(http.base + '/api/auth/signup', { method: 'POST', headers: json, body: JSON.stringify({ email: crypto.randomUUID() + '@example.org', password: crypto.randomUUID(),
    profile: { city: 'Pune', diet: 'veg', allergens: [], budget: 500, address: 'Test' } }) })).headers.get('set-cookie').split(';')[0] });
  const evaluation = async () => talker({ ...json, authorization: 'Bearer ' + (await (await fetch(http.base + '/api/eval/token', { method: 'POST', headers: json, body: JSON.stringify({ city: 'Pune', diet: 'veg', allergens: [], budget: 500 }) })).json()).token });
  // Words that no rule reads, so each message needs the model.
  const question = n => `what do you think about ${['idli', 'dosa', 'paneer', 'biryani', 'noodles', 'dal', 'curry', 'rice', 'salad', 'vada', 'paratha', 'chaat'][n]} today`;
  /** Talks until the model is no longer asked. Returns the calls and the last answer. */
  const until = async (say, most = 12) => { const from = sent; for (let n = 0; n < most; n++) { const before = sent, body = await say(question(n)); assert.ok(body.reply, JSON.stringify(body)); if (sent === before) return [sent - from, body]; } return [sent - from]; };

  const [one, over] = await until(await guest());
  assert.equal(one, 4, 'the share of one person');
  assert.match(over.reply, /share of the assistant for today/);
  const [two] = await until(await guest());
  assert.equal(two, 4, 'somebody else still has theirs');
  const [three, same] = await until(await guest());
  assert.equal(three, 0, 'a third guest from the same network has none left');
  assert.match(same.reply, /share of the assistant/);
  const [own] = await until(await account());
  assert.equal(own, 4, 'an account does not count for the network');
  const [late, reserve] = await until(await account());
  assert.equal(late, 3, 'the last five of twenty are kept');
  assert.match(reserve.reply, /reached its limit for today/);
  const [judged, end] = await until(await evaluation());
  assert.equal(judged, 5, 'for evaluation users, who have no share of their own');
  assert.match(end.reply, /reached its limit for today/);
  assert.equal(sent, 20, 'and never more than the ceiling');
});
