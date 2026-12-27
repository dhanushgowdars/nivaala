import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { api, ApiError, offline, type Group, type GroupMenu } from './api.ts';
import { useRefresh, useUser } from './state.tsx';
import { useUi } from './ui.tsx';

const over = (g?: Group) => g?.status === 'cancelled' || g?.status === 'ordered' && ['DELIVERED', 'CANCELLED'].includes(g.order?.status ?? 'DELIVERED');
/** The group, asked for again every three seconds while something happens and more and more rarely while nothing does, up to every fifteen.
    The server answers with nothing when nothing changed. While the host checks a locked group, and while an order is on its way, it keeps asking at a steady pace,
    so nobody misses a step. A hidden page does not ask, and neither does one about a group that is finished. */
export function useGroup(id?: string) {
  const q = useQueryClient(), { data: user } = useUser(), quiet = useRef(0);
  const key = ['group', id];
  return useQuery({ queryKey: key, enabled: !!id && !!user, staleTime: 2000, retry: (n, error) => offline(error) && n < 2,
    queryFn: async () => {
      const known = q.getQueryData<Group>(key), next = await api<{ group: Group } | undefined>(`groups/${id}${known ? '?since=' + known.stamp : ''}`);
      const now = q.getQueryData<Group>(key);
      quiet.current = next ? 0 : quiet.current + 1;
      // A change made here while this answer was on its way is newer than the answer.
      return !next || now && now.version > next.group.version ? now ?? known! : next.group;
    },
    refetchInterval: query => over(query.state.data) || query.state.error instanceof ApiError && query.state.error.status < 500 && query.state.error.status !== 429 ? false : Math.min({ ordered: 3000, locked: 5000 }[query.state.data?.status as string] ?? 15_000, 3000 + Math.max(0, quiet.current - 10) * 1000) });
}
/** What this person can choose from. Read again when the group or somebody's limits changed, because then other food can fit. */
export const useGroupMenu = (g?: Group) => useQuery({ queryKey: ['group-menu', g?.id, g?.stamp], enabled: g?.status === 'open', placeholderData: keepPreviousData, staleTime: Infinity, gcTime: 60_000, queryFn: () => api<GroupMenu>(`groups/${g!.id}/menu`) });

/** What a member or the host does. The server decides, and a refusal shows its words and the group as it is now. */
export function useGrouping(id: string) {
  const q = useQueryClient(), ui = useUi(), refresh = useRefresh();
  const [busy, setBusy] = useState(false), running = useRef(false);
  const act = useCallback(async <T extends object = object>(path: string, body: object = {}, done?: string, /** Says true when it dealt with a refusal by itself. */ refused?: (error: ApiError) => boolean): Promise<(T & { group?: Group }) | undefined> => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await q.cancelQueries({ queryKey: ['group', id] });
      const data = await api<T & { group?: Group }>(`groups/${id}/${path}`, body);
      if (data.group) { if ('invitation' in data) keep(data.group, String(data.invitation)); q.setQueryData(['group', id], data.group); }
      void refresh('groups');
      if (done) ui.say(done);
      return data;
    } catch (error) {
      const now = error instanceof ApiError ? error.body.group as Group | undefined : undefined;
      if (now) q.setQueryData(['group', id], now); else void refresh('group');
      if (error instanceof ApiError && refused?.(error)) return;
      ui.warn(offline(error) ? 'We could not reach the server. Check the group before you try again.' : (error as ApiError).body.error ?? 'That did not work. Nothing changed.');
    } finally { running.current = false; setBusy(false); }
  }, [q, id, ui, refresh]);
  return { act, busy };
}

/** Links and invitations stay in this tab only. The server keeps no readable copy of a link, so it cannot show one again. */
const store = (key: string) => ({ get: () => { try { return sessionStorage.getItem(key) ?? undefined; } catch { return; } }, set: (value?: string) => { try { if (value) sessionStorage.setItem(key, value); else sessionStorage.removeItem(key); } catch { /* private windows may refuse */ } } });
export const invite = store('nivaala.invite');
const links = (id: string) => store('nivaala.link.' + id);
/** The link that was made in this tab, as long as it is still the one that works. It is replaced when somebody is removed, also on another device. */
export const made = (g: Pick<Group, 'id' | 'invitation'>) => { const [secret, mark] = links(g.id).get()?.split('.') ?? []; return g.invitation && mark === g.invitation.mark ? secret : undefined; };
export const keep = (g: Pick<Group, 'id' | 'invitation'>, secret?: string) => links(g.id).set(secret && g.invitation ? `${secret}.${g.invitation.mark}` : undefined);
/** The part after # is never sent to a server, so the invitation is in no log and no referrer. */
export const address = (invitation: string) => `${location.origin}/join#${invitation}`;
