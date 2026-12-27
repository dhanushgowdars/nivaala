// The conversations of release-gate.test.mjs with no model at all (Stage E3).
import { test } from 'node:test';
import { sql } from 'drizzle-orm';
import { approvalsHold, doubtsHold, small } from './limited.mjs';
import { stageFor } from './talk.mjs';

const url = process.env.TEST_DATABASE_URL;
test('doubts and approvals hold with no model', { skip: !url }, async t => {
  const stage = await stageFor(url, small, 'gateoff', undefined, { AI_PROVIDER: '' });
  t.after(() => stage.close());
  await t.test('an unclear limit stops every choice until it is answered', () => doubtsHold(stage, () => []));
  await t.test('only a clear yes to the current bill orders', () => approvalsHold(stage, () => [], text => stage.database.db.execute(sql.raw(text))));
});
