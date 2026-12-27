import { and, asc, count, desc, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { z } from 'zod';
import { groupMessages, groupOrders, groupPeople } from '../db/schema.js';

// What the people of one group write to each other (9B). Plain text between members, and nothing more: no tool, no assistant and no order
// reads it, so nothing written here can choose food, approve an order or reach a model. tests/groupchat.test.mjs holds that.
/** The newest messages kept for a group. Older ones are deleted when a new one arrives. All go with the group. */
export const kept = 200, longest = 500, perMinute = 12;
/** Without control marks, and without those that turn the direction of text round and can hide what it says. */
const plain = (text: string) => text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\p{Cc}\p{Cf}]/gu, c => '\n\u200c\u200d'.includes(c) ? c : '').replace(/\n{3,}/g, '\n\n').trim();
export const message = z.strictObject({
  /** Made by the page, so a message that is sent again after a lost answer is not written twice. */ id: z.uuid(),
  text: z.string().max(4000).transform(plain).pipe(z.string().min(1).refine(s => [...s].length <= longest))
});
export const since = z.strictObject({ after: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0) });
const missing = () => ({ code: 'not_found', error: 'Group not found' });

export function groupChat(db: NodePgDatabase, userId: string) {
  /** The person as a member of this group now. Whoever left or was taken out is none, and neither is anybody else. */
  const member = async (tx: NodePgDatabase, id: string) => (await tx.select({ person: groupPeople.id, name: groupPeople.name, host: groupOrders.hostId, status: groupOrders.status }).from(groupPeople)
    .innerJoin(groupOrders, eq(groupOrders.id, groupPeople.groupId)).where(and(eq(groupPeople.groupId, id), eq(groupPeople.userId, userId), isNull(groupPeople.removed))))[0];
  return {
    async list(id: string, after: number) {
      const me = await member(db, id);
      if (!me) return missing();
      const rows = await db.select().from(groupMessages).where(and(eq(groupMessages.groupId, id), gt(groupMessages.seq, after))).orderBy(asc(groupMessages.seq)).limit(kept);
      return { open: me.status !== 'cancelled', messages: rows.map(m => ({ id: m.id, seq: m.seq, name: m.name, host: m.host, mine: m.personId === me.person, text: m.text, at: m.created.toISOString() })) };
    },
    say: (id: string, { id: key, text }: z.output<typeof message>) => db.transaction(async tx => {
      // Locked, so that nobody writes while they are being taken out, and the count below is right with two windows.
      const [row] = await tx.select({ id: groupPeople.id }).from(groupPeople).where(and(eq(groupPeople.groupId, id), eq(groupPeople.userId, userId), isNull(groupPeople.removed))).for('update');
      const me = row && await member(tx, id);
      if (!me) return missing();
      if (me.status === 'cancelled') return { code: 'group_closed', error: 'This group was cancelled. Its messages can still be read.' };
      const [before] = await tx.select({ person: groupMessages.personId, group: groupMessages.groupId }).from(groupMessages).where(eq(groupMessages.id, key));
      if (before) return before.person === me.person && before.group === id ? { sent: true } : { code: 'invalid_input', error: 'Invalid input' };
      const [{ sent }] = await tx.select({ sent: count() }).from(groupMessages).where(and(eq(groupMessages.personId, me.person), gt(groupMessages.created, sql`now() - interval '1 minute'`))) as [{ sent: number }];
      if (sent >= perMinute) return { code: 'rate_limited', error: 'That is a lot of messages at once. Wait a minute, then send it again.' };
      const host = me.host === userId;
      await tx.insert(groupMessages).values({ id: key, groupId: id, personId: me.person, name: me.name ?? (host ? 'Host' : 'Friend'), host, text });
      const [last] = await tx.select({ seq: groupMessages.seq }).from(groupMessages).where(eq(groupMessages.groupId, id)).orderBy(desc(groupMessages.seq)).offset(kept - 1).limit(1);
      if (last) await tx.delete(groupMessages).where(and(eq(groupMessages.groupId, id), lt(groupMessages.seq, last.seq)));
      return { sent: true };
    })
  };
}
