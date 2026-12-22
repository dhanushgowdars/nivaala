import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { blocked, ledger, remaining } from '../scripts/benchmark/quota.mjs';

test('a benchmark stops while production still has quota', async () => {
  const provider = { url: 'https://example.test', key: 'fixture', model: 'm' };
  let sent = 0;
  const answer = (left, status = 200) => async () => { sent++; return new Response('{}', { status, headers: left === undefined ? {} : { 'x-ratelimit-remaining-requests': String(left) } }); };
  assert.match(blocked(await remaining(provider, answer(39)), 40), /39 requests left, 40/);
  assert.equal(blocked(await remaining(provider, answer(40)), 40), '');
  assert.match(blocked(await remaining(provider, answer(undefined, 429)), 40), /refusing/);
  assert.equal(blocked(await remaining(provider, answer(undefined)), 40), '', 'providers without the header use the ledger');
  assert.equal(sent, 4);
  assert.match(blocked(await remaining(provider, async () => { throw new DOMException('slow', 'TimeoutError'); }), 40), /did not answer/);
});

test('daily use adds up across runs and starts again at 00:00 UTC', () => {
  const folder = mkdtempSync(join(tmpdir(), 'quota-'));
  try {
    const file = join(folder, 'use.json');
    ledger(file, new Date('2026-12-22T23:00:00Z')).add('cloudflare', 1500);
    const later = ledger(file, new Date('2026-12-22T23:59:00Z'));
    later.add('cloudflare', 500);
    assert.equal(ledger(file, new Date('2026-12-22T23:59:30Z')).used('cloudflare'), 2000);
    assert.equal(ledger(file, new Date('2026-12-23T00:00:00Z')).used('cloudflare'), 0);
  } finally { rmSync(folder, { recursive: true }); }
});
