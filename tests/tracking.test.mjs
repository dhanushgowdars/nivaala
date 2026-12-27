import assert from 'node:assert/strict';
import test from 'node:test';
import { sql } from 'drizzle-orm';
import { catalogue } from '../web/e2e/catalogue.mjs';
import { stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
// Phase 8B: the order as Genie's conversation follows it. Real server, MCP and PostgreSQL. The clock is moved by moving the order.
test('order events reach their owner once, in order, and end with the order', { skip: !url && 'TEST_DATABASE_URL is not set' }, async t => {
  const stage = await stageFor(url, catalogue, 'track_test');
  t.after(() => stage.close());
  const { db } = stage.database;
  const dish = catalogue.dishes[0];
  const post = (user, path, body) => fetch(`${stage.base}/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + user.token }, body: JSON.stringify(body) });
  /** Orders through the conversation, with the model never called. */
  const buy = async user => {
    assert.equal((await post(user, 'cart/items', { dish_id: dish.id })).status, 200);
    await user.say('checkout');
    const placed = await user.say('yes');
    assert.equal(placed.kind, 'order', placed.reply);
    return placed;
  };
  const ahead = (id, s) => db.execute(sql`update orders set placed = placed - make_interval(secs => ${s}), observed = observed - make_interval(secs => ${s}) where id = ${id}`);
  const open = (id, user, seen) => fetch(`${stage.base}/api/orders/${id}/events`, { headers: { ...(user ? { authorization: 'Bearer ' + user.token } : {}), ...(seen ? { 'last-event-id': seen } : {}) } });
  /** Yields each event, and ends when the server closes the stream. */
  async function* events(res) {
    let rest = '';
    for await (const part of res.body.pipeThrough(new TextDecoderStream())) {
      rest += part;
      for (let end; (end = rest.indexOf('\n\n')) >= 0; rest = rest.slice(end + 2)) {
        const line = name => rest.slice(0, end).split('\n').find(l => l.startsWith(name + ': '))?.slice(name.length + 2);
        yield { id: line('id'), name: line('event'), order: JSON.parse(line('data')).order };
      }
    }
  }
  const rows = async () => Number((await db.execute(sql`select count(*) n from orders`)).rows[0].n);
  const revoke = user => db.execute(sql`delete from evaluation_tokens where user_id = ${user}`);

  await t.test('every step once, in order, then the stream closes, and no model or message is involved', async () => {
    const user = await stage.person(), { order } = await buy(user), sent = stage.sent.length;
    const id = order.order_id, chat = (await user.read('chat')).conversations[0].conversation_id, before = await user.read('chat/' + chat), cart = await user.cart();
    const seen = [];
    for await (const e of events(await open(id, user))) {
      seen.push(e);
      assert.deepEqual([e.name, e.id, e.order.order_id, e.order.history.at(-1).status, e.order.history.length], ['status', e.order.status, id, e.id, seen.length]);
      assert.equal(e.order.can_cancel, seen.length < 3);
      if (e.id !== 'DELIVERED') await ahead(id, [15, 20, 25, 30][seen.length - 1]);
    }
    assert.deepEqual(seen.map(e => e.id), ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']);
    assert.equal(stage.sent.length, sent, 'no model call');
    assert.deepEqual(await user.read('chat/' + chat), before, 'the conversation is as it was');
    assert.deepEqual(await user.cart(), cart);
  });

  await t.test('coming back sends what is new, never the same step, and nothing after the end', async () => {
    const user = await stage.person(), { order: { order_id: id } } = await buy(user), n = await rows();
    const first = events(await open(id, user));
    assert.equal((await first.next()).value.id, 'PLACED');
    await first.return();
    // Two steps pass while nobody is connected. The next event holds both.
    await ahead(id, 36);
    const back = events(await open(id, user, 'PLACED'));
    const { value } = await back.next();
    assert.deepEqual([value.id, value.order.history.map(h => h.status)], ['PREPARING', ['PLACED', 'ACCEPTED', 'PREPARING']]);
    await back.return();
    // Nothing has happened since, so nothing is sent until something does.
    const quiet = events(await open(id, user, 'PREPARING')), next = quiet.next();
    assert.equal(await Promise.race([next, new Promise(r => setTimeout(r, 2500, 'quiet'))]), 'quiet');
    await ahead(id, 60);
    assert.equal((await next).value.id, 'DELIVERED');
    assert.equal((await quiet.next()).done, true);
    const over = await open(id, user, 'DELIVERED');
    assert.deepEqual([over.status, await over.text()], [204, ''], 'the browser stops coming back');
    const late = [];
    for await (const e of events(await open(id, user))) late.push(e.id);
    assert.deepEqual(late, ['DELIVERED'], 'a reloaded page is told the end once');
    assert.equal(await rows(), n, 'following an order never places one');
  });

  await t.test('two connections of one person agree, and cancelling reaches both', async () => {
    const user = await stage.person(), { order: { order_id: id } } = await buy(user);
    // Cancelled when both have the first step. One that connects after the end is rightly told only the end.
    let ready = 0, both;
    const connected = new Promise(resolve => { both = resolve; });
    const all = await Promise.all([0, 1].map(async i => {
      const seen = [];
      for await (const e of events(await open(id, user))) { seen.push(e.id); if (seen.length > 1) continue; if (++ready === 2) both(); if (i) continue; await connected; assert.equal((await user.say('cancel my order')).kind, 'cancelled'); }
      return seen;
    }));
    assert.deepEqual(all, [['PLACED', 'CANCELLED'], ['PLACED', 'CANCELLED']]);
    const again = await post(user, `orders/${id}/cancel`, {});
    assert.deepEqual([again.status, (await again.json()).order.history.length], [200, 2], 'asking twice cancels once');
  });

  await t.test('once cooking has started the order goes on, whatever is asked', async () => {
    const user = await stage.person(), { order: { order_id: id } } = await buy(user);
    await ahead(id, 36);
    const refused = await post(user, `orders/${id}/cancel`, {});
    assert.deepEqual([refused.status, (await refused.json()).order.status], [409, 'PREPARING']);
    const stream = events(await open(id, user));
    assert.deepEqual([(await stream.next()).value.order.can_cancel], [false]);
    await stream.return();
  });

  await t.test('nobody else learns anything, and a withdrawn session stops at once', async () => {
    const [user, other] = [await stage.person(), await stage.person()], { order: { order_id: id } } = await buy(user);
    const [mine] = (await db.execute(sql`select user_id from orders where id = ${id}`)).rows;
    for (const seen of [undefined, 'PLACED', 'DELIVERED']) {
      const answers = [await open(id, undefined, seen), await open(id, other, seen), await open(id, { token: 'bad' }, seen), await open(crypto.randomUUID(), other, seen), await open('1', other, seen)];
      assert.deepEqual(answers.map(a => a.status), [401, 404, 401, 404, 404]);
      const [, theirs, , unknown] = await Promise.all(answers.map(a => a.text()));
      assert.equal(theirs, unknown, 'an order of someone else looks like one that does not exist');
    }
    const stream = events(await open(id, user));
    assert.equal((await stream.next()).value.id, 'PLACED');
    await revoke(mine.user_id);
    await ahead(id, 20);
    assert.equal((await stream.next()).done, true, 'the next step is not sent');
  });
});
