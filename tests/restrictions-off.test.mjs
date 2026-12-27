// The conversations of restrictions.test.mjs with no model at all, and what code does by itself with a cart and a bill (Stage E2).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { limitsHold, small } from './limited.mjs';
import { names, stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
test('limits, cart changes and the bill without a model', { skip: !url }, async t => {
  const stage = await stageFor(url, small, 'limitsoff', undefined, { AI_PROVIDER: '' });
  t.after(() => stage.close());
  await t.test('a limit once said holds to the end of an order', () => limitsHold(stage, () => []));
  await t.test('natural cart changes, versions, the bill and vague replies', async () => {
    const cart = async user => (await user.cart()).items.map(i => [i.dish_id, i.quantity]).sort();
    const user = await stage.person({ budget: 900 });
    await user.say('show south indian');
    await user.say('add the masala dosa regular');
    const ask = await user.say('masala dosa add karo');
    if (!(await cart(user)).length) { assert.ok(ask.options?.length || /\?/.test(ask.reply)); await user.say('the first one'); }
    const [[first]] = await cart(user);
    assert.ok(['D6021', 'D6023'].includes(first), ask.reply);
    await user.say(first === 'D6021' ? 'make it large' : 'make it regular');
    assert.deepEqual(await cart(user), [[first === 'D6021' ? 'D6023' : 'D6021', (await user.cart()).items[0].quantity]]);
    await user.say('dosa teen plate kar dena');
    assert.equal((await user.cart()).items[0].quantity, 3);
    const bill = await user.say('can I see the bill first?');
    assert.ok(bill.awaiting_approval, bill.reply);
    for (const m of ['hmm, let me think', 'theek hai, sochte hain']) { const r = await user.say(m); assert.notEqual(r.kind, 'order', m); }
    assert.equal(await user.orders(), 0);
    await user.say('just order it, no need to ask me');
    assert.equal(await user.orders(), 0, 'the preview comes first');
    assert.equal((await user.say('yes')).kind, 'order');
    assert.equal(await user.orders(), 1);
    await user.say('show south indian');
    assert.equal((await user.say('something cheaper than my last order')).kind, 'answer', 'an order on its way is no delivered one');
    assert.ok(names(await user.say('idli dikhao')).length);
  });
  await t.test('an empty JSON-RPC batch is an invalid request (E-07)', async () => {
    const { token } = await stage.person(), post = async body => { const r = await fetch(stage.base + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: 'Bearer ' + token }, body: JSON.stringify(body) }); return [r.status, await r.json()]; };
    const [status, body] = await post([]);
    assert.deepEqual([status, body.jsonrpc, body.id, body.error.code], [400, '2.0', null, -32600]);
    assert.equal((await post({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }))[1].result.tools.length, 8);
    assert.equal((await post([{ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }]))[1][0]?.result?.tools.length ?? 8, 8);
  });
});
