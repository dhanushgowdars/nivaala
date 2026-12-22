import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { evaluation, patch } from '../server/auth/input.ts';
import { accounts } from '../server/auth/service.ts';
import { sessions, evaluationTokens, users, profiles } from '../server/db/schema.ts';
import { eq } from 'drizzle-orm';

const sample = { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 };
const profile = { ...sample, address: 'Synthetic street', latitude: 12, longitude: 77 };

test('strict profile patches and evaluation input', () => {
  for (const input of [{}, { budget: 0 }, { budget: 1.001 }, { budget: '2' }, { address: ' ' },
    { latitude: 91 }, { longitude: -181 }, { diet: 'vegan' }, { city: 'unknown' },
    { userId: randomUUID() }, { allergens: ['unknown'] }]) {
    assert.equal(patch.safeParse(input).success, false);
  }
  assert.deepEqual(patch.parse({ allergens: ['Moongfali', 'peanut'] }), { allergens: ['peanut'] });
  assert.equal(evaluation.safeParse(profile).success, false);
});

const url = process.env.TEST_DATABASE_URL;
test('disposable PostgreSQL accounts over HTTP', { skip: !url }, async t => {
  if (new URL(url).hostname !== '127.0.0.1' || new URL(url).search) throw Error('Loopback tests only');
  process.env.DATABASE_URL = url;
  process.env.NODE_ENV = 'production';
  const { database } = await import('../server/db/client.ts');
  const { app } = await import('../server/app.ts');
  const db = database.db;
  const service = accounts(db);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { server.close(); await database.close(); });

  async function request(path, status, body, cookie = '', csrf = true) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method: body ? path === 'profile' ? 'PATCH' : 'POST' : 'GET',
      headers: { cookie, 'content-type': 'application/json', ...(csrf ? { 'X-Nivaala': '1' } : {}) },
      body: JSON.stringify(body)
    });
    assert.equal(response.status, status, path);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const header = response.headers.get('set-cookie');
    return { data: status === 204 ? null : await response.json(), cookie: header?.split(';')[0], header };
  }

  await t.test('signup, duplicate, login, isolation, CSRF, revocation and expiry', async () => {
    const credentials = () => ({ email: randomUUID() + '@example.org', password: randomUUID() });
    const a = credentials();
    const first = await request('auth/signup', 201, { ...a, profile });
    assert.deepEqual(Object.keys(first.data).sort(), ['email','id']);
    for (const attribute of ['HttpOnly','Secure','SameSite=Lax','__Host-']) assert.ok(first.header.includes(attribute));
    await request('auth/signup', 409, { ...a, email: a.email.toUpperCase(), profile });
    await request('auth/login', 401, { ...a, password: randomUUID() });
    const signed = await request('auth/login', 200, a);
    assert.deepEqual((await request('auth/me', 200, undefined, signed.cookie)).data, first.data);
    assert.ok(signed.cookie !== first.cookie);
    const second = await request('auth/signup', 201, { ...credentials(), profile });
    await request('profile', 401);
    await request('profile', 403, { budget: 1 }, signed.cookie, false);
    await request('profile', 400, { budget: -1 }, signed.cookie);
    await request('profile', 400, { userId: second.data.id, budget: 1 }, signed.cookie);
    await request('profile', 200, { budget: 123.45 }, signed.cookie);
    assert.deepEqual((await request('profile', 200, undefined, first.cookie)).data, { ...profile, budget: 123.45 });
    assert.deepEqual((await request('profile', 200, undefined, second.cookie)).data, profile);
    await request('auth/logout', 204, {}, signed.cookie);
    await request('auth/me', 401, undefined, signed.cookie);
    await db.update(sessions).set({ expiresAt: new Date(0) }).where(eq(sessions.userId, first.data.id));
    await request('auth/me', 401, undefined, first.cookie);
    const [stored] = await db.select().from(users).where(eq(users.id, first.data.id));
    assert.ok(!stored.passwordHash.includes(a.password));
    assert.ok(!await service.bearer('Bearer ' + second.cookie.split('=')[1]));
  });

  await t.test('login throttle', async () => {
    const unknown = { email: randomUUID() + '@example.org', password: randomUUID() };
    for (let i = 0; i < 5; i++) await request('auth/login', 401, unknown);
    await request('auth/login', 429, unknown);
  });

  await t.test('fresh evaluation identities, hashed expiring tokens and all diets', async () => {
    const ids = new Set();
    await request('eval/token', 400, profile, '', false);
    for (const diet of ['veg','veg','jain','eggetarian','nonveg']) {
      const { data } = await request('eval/token', 200, { ...sample, diet }, '', false);
      assert.deepEqual(Object.keys(data), ['token']);
      const header = 'Bearer ' + data.token;
      const { id } = await service.bearer(header);
      ids.add(id);
      assert.ok(!await service.session(data.token));
      const [row] = await db.select().from(evaluationTokens).where(eq(evaluationTokens.userId, id));
      assert.ok(row.digest !== data.token && row.digest.length === 64);
      const [owner] = await db.select().from(profiles).where(eq(profiles.userId, id));
      assert.equal(owner.diet, diet);
      assert.equal(owner.budgetPaise, 50000);
      assert.equal(owner.latitude, 12.9716);
      await db.update(evaluationTokens).set({ expiresAt: new Date(0) }).where(eq(evaluationTokens.userId, id));
      assert.ok(!await service.bearer(header));
    }
    assert.equal(ids.size, 5);
  });
});
