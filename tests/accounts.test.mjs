import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { evaluation, evaluationRequest, locate, origins, patch } from '../server/auth/input.ts';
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

test('evaluation profiles accept known spellings and defaults, never unknown restrictions', () => {
  const read = extra => evaluationRequest.parse({ diet: 'veg', city: 'Pune', ...extra });
  assert.deepEqual(read(), { diet: 'veg', city: 'Pune', allergens: [], budget: 500 });
  assert.deepEqual(read({ allergens: ['Peanuts'], budget: 80 }), { diet: 'veg', city: 'Pune', allergens: ['peanut'], budget: 80 });
  for (const [given, city] of [['bengaluru', 'Bengaluru'], ['Bangalore', 'Bengaluru'], ['BOMBAY', 'Mumbai'], [' New Delhi ', 'Delhi'], ['madras', 'Chennai'], ['poona', 'Pune']]) assert.equal(read({ city: given }).city, city);
  for (const [given, diet] of [['Veg', 'veg'], ['Vegetarian', 'veg'], ['non-veg', 'nonveg'], ['Non Vegetarian', 'nonveg'], ['JAIN', 'jain'], ['Eggetarian', 'eggetarian']]) assert.equal(read({ diet: given }).diet, diet);
  for (const bad of [{ diet: 'vegan' }, { diet: 'constructor' }, { diet: null }, { city: 'Goa' }, { city: '__proto__' }, { allergens: ['nuts'] }, { allergens: ['fish'] }, { allergens: null }, { allergens: 'peanut' },
    { budget: '500 rupees' }, { budget: 0 }, { budget: null }, { extra: 1 }]) assert.equal(evaluationRequest.safeParse({ diet: 'veg', city: 'Pune', ...bad }).success, false, JSON.stringify(bad));
  for (const missing of ['diet', 'city']) assert.equal(evaluationRequest.safeParse({ diet: 'veg', city: 'Pune', [missing]: undefined }).success, false);
  assert.equal(evaluation.safeParse({ diet: 'veg', city: 'Pune' }).success, false, 'the defaults stay with the evaluation endpoint');
});

test('a decimal string is read as the same budget, and nothing else is coerced', () => {
  const read = budget => evaluationRequest.safeParse({ diet: 'veg', city: 'Pune', budget });
  for (const [given, budget] of [['500', 500], ['299.99', 299.99], ['300.5', 300.5], ['0.01', 0.01], ['21474836.47', 21474836.47]]) assert.equal(read(given).data?.budget, budget, given);
  for (const bad of ['', ' ', '0', '0.00', '-5', '+5', '1e3', '0x10', '299.999', '.5', '5.', '1,000', '₹500', '500 ', '21474836.48', '9'.repeat(400), 'NaN', 'Infinity', true, null, [500], { value: 500 }])
    assert.equal(read(bad).success, false, String(bad).slice(0, 20));
  assert.equal(evaluation.safeParse({ ...sample, budget: '500' }).success, false, 'accounts and guests stay strict');
});

test('a location must belong to its city, for every pair of cities', () => {
  for (const [name, [lat, lng]] of Object.entries(origins)) for (const city of Object.keys(origins)) {
    assert.equal(locate(city, lat + 0.02, lng + 0.02) !== undefined, name === city, `${name} for ${city}`);
    assert.deepEqual(locate(city), { latitude: origins[city][0], longitude: origins[city][1] });
  }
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
    assert.deepEqual((await request('profile', 200, undefined, first.cookie)).data, { ...profile, budget: 123.45, budget_from: 'person' });
    assert.deepEqual((await request('profile', 200, undefined, second.cookie)).data, profile);
    await request('auth/logout', 204, {}, signed.cookie);
    await request('auth/me', 401, undefined, signed.cookie);
    await db.update(sessions).set({ expiresAt: new Date(0) }).where(eq(sessions.userId, first.data.id));
    await request('auth/me', 401, undefined, first.cookie);
    const [stored] = await db.select().from(users).where(eq(users.id, first.data.id));
    assert.ok(!stored.passwordHash.includes(a.password));
    assert.ok(!await service.bearer('Bearer ' + second.cookie.split('=')[1]));
  });

  await t.test('a display name is optional, checked, private and changes no order', async () => {
    const credentials = () => ({ email: randomUUID() + '@example.org', password: randomUUID() });
    const named = await request('auth/signup', 201, { ...credentials(), profile: { ...profile, name: '  Anjali   D’Souza ' } });
    const me = named.cookie, read = async () => (await request('profile', 200, undefined, me)).data.name;
    assert.equal(await read(), 'Anjali D’Souza');
    assert.deepEqual(Object.keys((await request('auth/me', 200, undefined, me)).data).sort(), ['email', 'id'], 'sent with the profile only');
    const revision = async () => (await db.select({ r: profiles.revision }).from(profiles).where(eq(profiles.userId, named.data.id)))[0].r, before = await revision();
    for (const name of ['अंजलि', 'Zoë-Marie', 'J. R. Rao', 'O\'Neil 2']) { await request('profile', 200, { name }, me); assert.equal(await read(), name); }
    assert.equal(await revision(), before, 'an open check of an order stays good');
    for (const name of ['', '   ', '<b>x</b>', 'a\nb', 'a\u0000b', 'x\u202Ey', '{{x}}', 'https://x.y', 'x'.repeat(41), 7, ['x']]) await request('profile', 400, { name }, me);
    assert.equal(await read(), 'O\'Neil 2', 'a refused name changes nothing');
    await request('profile', 200, { name: null }, me);
    assert.equal(await read(), undefined);
    // Nobody has to give one, and it is never taken from the email.
    const plain = await request('auth/signup', 201, { ...credentials(), profile });
    assert.equal('name' in (await request('profile', 200, undefined, plain.cookie)).data, false);
    // Programs that ask for a token keep their contract. A name is no part of it.
    await request('eval/token', 200, { diet: 'veg', allergens: [], city: 'Pune', budget: 300 });
    await request('eval/token', 400, { diet: 'veg', allergens: [], city: 'Pune', budget: 300, name: 'x' });
  });

  await t.test('location is optional, follows the city and is never left in another one', async () => {
    const { latitude, longitude, ...plain } = profile;
    const credentials = () => ({ email: randomUUID() + '@example.org', password: randomUUID() });
    const { cookie } = await request('auth/signup', 201, { ...credentials(), profile: plain });
    const at = async () => { const { data } = await request('profile', 200, undefined, cookie); return [data.city, data.latitude, data.longitude]; };
    const names = Object.keys(origins);
    assert.deepEqual(await at(), ['Bengaluru', ...origins.Bengaluru]);
    await request('auth/signup', 400, { ...credentials(), profile: { ...plain, latitude: 12.9 } });
    await request('auth/signup', 400, { ...credentials(), profile: { ...plain, latitude: 19.07, longitude: 72.87 } });
    for (const from of names) for (const to of names.filter(n => n !== from)) {
      const [lat, lng] = origins[from];
      await request('profile', 200, { city: from, latitude: lat + 0.01, longitude: lng }, cookie);
      await request('profile', 200, { city: to }, cookie);
      assert.deepEqual(await at(), [to, ...origins[to]]);
      await request('profile', 400, { latitude: lat + 0.01, longitude: lng }, cookie);
    }
    const [city, lat, lng] = await at();
    await request('profile', 200, { latitude: lat + 0.02, longitude: lng }, cookie);
    await request('profile', 200, { budget: 300 }, cookie);
    assert.deepEqual(await at(), [city, lat + 0.02, lng], 'other edits keep a precise location');
    // A form that resends the old point with a new city, and a new address without a point.
    await request('profile', 200, { city: 'Delhi', latitude: lat + 0.02, longitude: lng }, cookie);
    assert.deepEqual(await at(), ['Delhi', ...origins.Delhi]);
    // The street was in the old city. It never becomes a street in the new one, and one sent along with the move is kept.
    assert.equal((await request('profile', 200, undefined, cookie)).data.address, null);
    await request('profile', 200, { city: 'Pune', address: 'New synthetic street' }, cookie);
    assert.equal((await request('profile', 200, undefined, cookie)).data.address, 'New synthetic street');
    await request('profile', 200, { city: 'Delhi' }, cookie);
    await request('profile', 200, { latitude: 28.6, longitude: 77.2 }, cookie);
    await request('profile', 200, { address: 'Another street' }, cookie);
    assert.deepEqual(await at(), ['Delhi', ...origins.Delhi]);
  });

  await t.test('login throttle', async () => {
    const unknown = { email: randomUUID() + '@example.org', password: randomUUID() };
    for (let i = 0; i < 5; i++) await request('auth/login', 401, unknown);
    await request('auth/login', 429, unknown);
  });

  await t.test('fresh evaluation identities, hashed expiring tokens and all diets', async () => {
    const ids = new Set();
    await request('eval/token', 400, profile, '', false);
    const bare = (await request('eval/token', 200, { diet: 'Non-Veg', city: 'bangalore' }, '', false)).data;
    const [made] = await db.select().from(profiles).where(eq(profiles.userId, (await service.bearer('Bearer ' + bare.token)).id));
    assert.deepEqual([made.diet, made.city, made.allergens, made.budgetPaise], ['nonveg', 'Bengaluru', [], 50000]);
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

  await t.test('a refused evaluation profile names the field and what is accepted, and repeats nothing sent', async () => {
    const refuse = async patch => (await request('eval/token', 400, { ...sample, ...patch }, '', false)).data;
    for (const [patch, field, accepted] of [
      [{ diet: 'vegan' }, 'diet', 'jain'], [{ diet: undefined }, 'diet', 'jain'], [{ city: 'Kolkata' }, 'city', 'Hyderabad'], [{ city: null }, 'city', 'Pune'],
      [{ allergens: ['peanut', 'sesame'] }, 'allergens.1', 'tree_nut'], [{ allergens: 'peanut' }, 'allergens', 'tree_nut'], [{ allergens: null }, 'allergens', 'shellfish'],
      [{ allergens: undefined, allergies: ['peanut'] }, 'allergies', 'allergens'], [{ budget: 0 }, 'budget'], [{ budget: '₹500' }, 'budget'], [{ budget: 299.999 }, 'budget']]) {
      const data = await refuse(patch);
      assert.equal(data.code, 'invalid_input');
      assert.match(data.error, /No token was issued/);
      const issue = data.issues.find(i => i.field === field);
      assert.ok(issue?.message, JSON.stringify([patch, data]));
      if (accepted) assert.ok(issue.accepted.includes(accepted), field);
    }
    const all = await refuse({ diet: 'x', city: 'y', budget: -1 });
    assert.deepEqual(all.issues.map(i => i.field).sort(), ['budget', 'city', 'diet'], 'every problem at once');
    assert.doesNotMatch(JSON.stringify(await refuse({ diet: 'private-value-123', city: 'private-value-123', allergens: ['private-value-123'], budget: 'private-value-123' })), /private-value/);
    assert.ok(JSON.stringify(await refuse({ ['k'.repeat(5000)]: 1 })).length < 1500);
    assert.deepEqual((await request('eval/token', 400, [], '', false)).data.issues[0].field, 'body');
    assert.deepEqual((await request('auth/signup', 400, { email: randomUUID() + '@example.org', password: randomUUID(), profile: { ...profile, diet: 'vegan' } })).data, { error: 'Invalid input' }, 'account validation is as it was');
  });
});
