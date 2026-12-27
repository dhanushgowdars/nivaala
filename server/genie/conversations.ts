import { and, desc, eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { conversations, turns } from '../db/schema.js';
import { none } from './restrictions.js';
import type { ConversationState, PendingApproval, TurnResult } from './types.js';

export type Incoming = { conversation_id?: string, turn_id: string, reply_to?: string, message: string };
export type Run = {
  id: string, lease: string, state: ConversationState, pending: PendingApproval | null,
  history: { message: string, reply: string }[], journal: string[],
  /** This message cancelled a preview that was waiting for approval. */
  cancelled: boolean,
  /** That preview, so a change to it can be told from a change made while browsing. It can no longer be approved. */
  was?: { version: number, expires: string },
  /** The same preview, sealed. Only a message that turns out not to be about food puts it back, unchanged. */
  dropped?: PendingApproval
};
type Begin = { kind: 'run', run: Run } | { kind: 'replay', id: string, result: TurnResult } |
  { kind: 'not_found' | 'busy' | 'turn_conflict' } | { kind: 'stale_reply', last_turn: string | null };

// Longer than a turn may run, so a live turn never loses its lease to a retry.
const lease = sql`now() + interval '90 seconds'`;
const recent = (db: NodePgDatabase, id: string, limit: number, food = false) => db.select().from(turns)
  .where(and(eq(turns.conversationId, id), sql`${turns.result} is not null`, food ? sql`coalesce(${turns.result} ->> 'scope', '') <> 'outside'` : undefined)).orderBy(desc(turns.createdAt)).limit(limit);

/** What past orders say about a person is for them only. The model reads the reply without it, and nothing of it outlives a reset there.
    What the hour did is left out too: at the next message it may be another. */
const forget = ({ reply, memory, daytime }: TurnResult) => [memory, daytime].reduce((text, why) => why ? text.replace(why.says, '').trim() || 'Okay.' : text, reply);

/** A deleted conversation is empty and belongs to nobody's list. Its row stays only while its calls to a model still count, see remove(). */
const there = sql`not (${conversations.state} ? 'deleted')`;

export function conversationStore(db: NodePgDatabase, userId: string) {
  async function begin(input: Incoming, keeps: boolean, retry = true): Promise<Begin> {
    try {
      return await db.transaction(async (tx): Promise<Begin> => {
        const mine = and(eq(turns.userId, userId), eq(turns.id, input.turn_id));
        const [first] = await tx.select({ id: turns.conversationId }).from(turns).where(mine);
        let id = input.conversation_id ?? first?.id;
        if (!id) {
          const [made] = await tx.insert(conversations).values({ userId, state: { restrictions: none(), dishes: [] } })
            .returning({ id: conversations.id });
          id = made!.id;
        }
        const [row] = await tx.select({ state: conversations.state, pending: conversations.pending,
          lastTurn: conversations.lastTurn, busy: sql<boolean>`coalesce(${conversations.leaseUntil} > now(), false)` })
          .from(conversations).where(and(eq(conversations.id, id), eq(conversations.userId, userId), there)).for('update');
        if (!row) return { kind: 'not_found' };
        // Read again under the lock. A parallel copy of this turn may have finished meanwhile.
        const [turn] = await tx.select().from(turns).where(mine);
        // A copy of this first message won the race. Roll back our new conversation and use its one.
        if (turn && !input.conversation_id && turn.conversationId !== id) throw { code: '23505' };
        if (turn && (turn.conversationId !== id || turn.message !== input.message)) return { kind: 'turn_conflict' };
        if (turn?.result) return { kind: 'replay', id, result: turn.result };
        if (row.busy) return { kind: 'busy' };
        // A message must answer the newest reply. Otherwise a second "yes" sent together with the first
        // could approve a challenge the user has not seen.
        if ((input.reply_to ?? null) !== row.lastTurn) return { kind: 'stale_reply', last_turn: row.lastTurn };
        // Anything except a yes, or an "ok" that needs one more question, cancels the preview now, before other work can fail.
        const pending = keeps || row.pending?.placing ? row.pending : null;
        const token = crypto.randomUUID();
        await tx.update(conversations).set({ pending, lease: token, leaseUntil: lease, updatedAt: sql`now()` })
          .where(eq(conversations.id, id));
        if (!turn) await tx.insert(turns).values({ userId, id: input.turn_id, conversationId: id, message: input.message, journal: [] });
        // Questions about other things would push the food out of the four messages the model sees.
        const history = (await recent(tx, id, 4, true)).reverse().map(t => ({ message: t.message, reply: forget(t.result!) }));
        return { kind: 'run', run: { id, lease: token, state: row.state, pending, history, journal: turn?.journal ?? [],
          cancelled: !!row.pending && !pending,
          ...(row.pending && !pending ? { was: { version: row.pending.version, expires: row.pending.expires }, dropped: row.pending } : {}) } };
      });
    } catch (error: any) {
      // Two first messages with one turn_id. The loser rolled back, so look again.
      if (retry && (error?.cause?.code ?? error?.code) === '23505') return begin(input, keeps, false);
      throw error;
    }
  }

  const held = (run: Run) => and(eq(conversations.id, run.id), eq(conversations.lease, run.lease));
  const lost = () => new Error('Conversation lease lost');
  return {
    begin,
    /** Records a write before it is sent, and proves this turn still owns the conversation. */
    async record(run: Run, turnId: string, step: string) {
      await db.transaction(async tx => {
        const kept = await tx.update(conversations).set({ pending: run.pending, leaseUntil: lease }).where(held(run))
          .returning({ id: conversations.id });
        if (!kept.length) throw lost();
        run.journal.push(step);
        await tx.update(turns).set({ journal: run.journal }).where(and(eq(turns.userId, userId), eq(turns.id, turnId)));
      });
    },
    async finish(run: Run, turnId: string, result: TurnResult) {
      await db.transaction(async tx => {
        const kept = await tx.update(conversations).set({ state: run.state, pending: run.pending, lastTurn: turnId,
          lease: null, leaseUntil: null, updatedAt: sql`now()` }).where(held(run)).returning({ id: conversations.id });
        if (!kept.length) throw lost();
        await tx.update(turns).set({ result })
          .where(and(eq(turns.userId, userId), eq(turns.id, turnId)));
      });
    },
    /** Lets the same turn be retried at once after an unexpected failure. */
    async release(run: Run) {
      await db.update(conversations).set({ lease: null, leaseUntil: null }).where(held(run));
    },
    async read(id: string) {
      const [row] = await db.select({ lastTurn: conversations.lastTurn, pending: conversations.pending,
        busy: sql<boolean>`coalesce(${conversations.leaseUntil} > now(), false)` }).from(conversations)
        .where(and(eq(conversations.id, id), eq(conversations.userId, userId), there));
      if (!row) return;
      const items = (await recent(db, id, 50)).reverse();
      return { conversation_id: id, last_turn: row.lastTurn, busy: row.busy,
        awaiting_approval: !!row.pending && Date.parse(row.pending.expires) > Date.now(),
        turns: items.map(({ id, message, createdAt, result }) => {
          // Everything a page draws, as it was then. What the server keeps for itself, the cart of that moment and the technical records stay out.
          const { trace: _, usage: __, cart: ___, awaiting_approval: ____, ...shown } = result!;
          return { turn_id: id, message, at: createdAt, ...shown };
        }) };
    },
    /** Deletes a conversation of this person with everything said in it, and nothing else: the cart, orders, profile and memory are not kept here.
     * spend() counts the calls of the last 24 hours in these rows, so a deletion must not hand out calls that were already used. Rows
     * that still count stay behind without a word of what was said, and go at the next deletion after that. */
    async remove(id: string): Promise<'deleted' | 'not_found' | 'busy'> {
      return db.transaction(async tx => {
        const [row] = await tx.select({ busy: sql<boolean>`coalesce(${conversations.leaseUntil} > now(), false)` }).from(conversations)
          .where(and(eq(conversations.id, id), eq(conversations.userId, userId), there)).for('update');
        if (!row) return 'not_found';
        // The turn that is running would lose its place to write to.
        if (row.busy) return 'busy';
        await tx.delete(turns).where(and(eq(turns.conversationId, id), sql`(${turns.modelCalls} = 0 or ${turns.createdAt} <= now() - interval '24 hours')`));
        await tx.update(turns).set({ message: '', journal: [], result: null }).where(eq(turns.conversationId, id));
        await tx.update(conversations).set({ state: sql`'{"deleted":true}'::jsonb`, pending: null, lastTurn: null, lease: null, leaseUntil: null }).where(eq(conversations.id, id));
        await tx.delete(conversations).where(and(eq(conversations.userId, userId), sql`${conversations.state} ? 'deleted'`,
          sql`not exists (select 1 from ${turns} where ${turns.conversationId} = ${conversations.id} and ${turns.createdAt} > now() - interval '24 hours')`));
        return 'deleted';
      });
    },
    /** Reserves one model call before it is made, so retries, crashes and other processes on this database all count.
     * The window rolls over 24 hours, which holds for providers that refill gradually and for those that reset daily.
     * Calls recorded before providers were told apart count against every provider.
     * fair: one person gets at most `share` of the calls, and the last `kept` ones are left for evaluation users, who have no share of
     * their own because a run of the sample intents needs many calls. This makes use fair between people. It does not stop somebody who
     * makes new identities, for which there are the limits by network in routes/chat.ts and the ceiling itself. */
    async spend(turnId: string, ceiling: number, provider: string, fair?: { share: number, kept: number }): Promise<true | 'limit' | 'share'> {
      return db.transaction(async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(730100)`);
        const calls = sql`${turns.modelCalls} - coalesce((select sum(c.value::int) from jsonb_each_text(${turns.providerCalls}) c where c.key <> ${provider}), 0)`;
        const [used] = await tx.select({ total: sql<number>`coalesce(sum(${calls}), 0)::int`, own: sql<number>`coalesce(sum(${calls}) filter (where ${turns.userId} = ${userId}), 0)::int`,
          evaluation: sql<boolean>`exists(select 1 from users u where u.id = ${userId} and u.evaluation_until is not null)` }).from(turns)
          .where(sql`${turns.createdAt} > now() - interval '24 hours'`);
        if (used!.total >= ceiling) return 'limit';
        if (fair && !used!.evaluation) {
          if (used!.own >= fair.share) return 'share';
          if (used!.total >= ceiling - fair.kept) return 'limit';
        }
        await tx.update(turns).set({ modelCalls: sql`${turns.modelCalls} + 1`,
          providerCalls: sql`${turns.providerCalls} || jsonb_build_object(${provider}::text, coalesce((${turns.providerCalls} ->> ${provider})::int, 0) + 1)` }).where(and(eq(turns.userId, userId), eq(turns.id, turnId)));
        return true;
      });
    },
    /** Newest first, so a reloaded browser can offer recent conversations. */
    async list() {
      const first = sql<string>`(select t.message from turns t where t.conversation_id = conversations.id order by t.created_at limit 1)`;
      const rows = await db.select({ id: conversations.id, title: first, updated: conversations.updatedAt }).from(conversations)
        .where(and(eq(conversations.userId, userId), there)).orderBy(desc(conversations.updatedAt)).limit(20);
      return rows.map(r => ({ conversation_id: r.id, title: (r.title ?? '').slice(0, 80), updated_at: r.updated }));
    }
  };
}
