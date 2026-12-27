import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import { api, ApiError, getFoods, offline, type GroupBrief, type Cart, type Dish, type Edit, type Limits, type MealPlan, type Memory, type Order, type Profile, type Reply, type User, type Weather } from './api.ts';
import { OtherKitchen, OverLimit } from './refused.tsx';
import { forget } from './trail.tsx';
import { useUi } from './ui.tsx';
import { foodName, inr, problem } from './words.ts';

export const client = new QueryClient({ defaultOptions: { queries: {
  staleTime: 20_000, retry: (count, error) => offline(error) && count < 2, refetchOnWindowFocus: true
} } });

/** Someone signed in or out. Nothing read for the previous person is kept. The user entry itself stays, because open components watch it. */
/** The person signed out themselves. Then the next sign-in starts at home, and does not lead to the page of whoever was here before. */
export let left = false;
export function become(user: User | null) {
  left = !user;
  const id = user?.id ?? null;
  if (owner && owner !== id) forget();
  owner = id;
  client.removeQueries({ predicate: query => query.queryKey[0] !== 'user' });
  client.setQueryData(['user'], user);
  others?.postMessage('changed');
}
/** Whose data this tab holds. All tabs share one sign-in, so another tab can change it. */
let owner: string | null | undefined;
const others = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('nivaala.user');
// Nothing is read from the message: the server is asked who this is.
others?.addEventListener('message', () => { void client.invalidateQueries({ queryKey: ['user'] }); });
async function whoami() {
  const user = await api<User>('auth/me').catch(error => { if (error instanceof ApiError && error.status === 401) return null; throw error; });
  const id = user?.id ?? null;
  if (owner && owner !== id) {
    forget();
    client.removeQueries({ predicate: query => query.queryKey[0] !== 'user' });
    // Someone else's page starts from nothing, so no list, dialog or half-written message of the last person stays on it.
    if (id) location.reload();
  }
  owner = id;
  return user;
}
export const useUser = () => useQuery({ queryKey: ['user'], staleTime: 5 * 60_000, refetchOnWindowFocus: 'always', queryFn: whoami });
const mine = <T,>(key: string, path: string) => function useMine() {
  const { data: user } = useUser();
  return useQuery({ queryKey: [key], queryFn: () => api<T>(path), enabled: !!user });
};
export const useProfile = mine<Profile>('profile', 'profile');
/** The weather where the food goes, or nothing. No page waits for it, a failure looks like unknown weather, and a report is dropped when its time is over. */
/** known: false once the provider was asked and had nothing that is still true. Nothing is made up in its place. */
export function useSkyNow() {
  const city = useProfile().data?.city;
  const { data } = useQuery({ queryKey: ['weather', city], enabled: !!city, staleTime: 4 * 60_000, refetchInterval: 5 * 60_000, retry: false,
    queryFn: () => api<{ city: string, weather: Weather | null }>('weather').catch(() => ({ city: city!, weather: null })) });
  const now = data?.weather;
  const report = now && now.city === city && Date.parse(now.valid_until) > Date.now() ? now : undefined;
  return { report, city, asked: !!data };
}
export const useWeather = () => useSkyNow().report;
export const useLimits = mine<Limits>('limits', 'limits');
export const useOrders = mine<{ orders: Order[], total: number }>('orders', 'orders?limit=50');
export const useMemory = mine<Memory>('memory', 'memory');
/** Groups this person hosts or joined, the newest first. */
export const useGroups = mine<{ groups: GroupBrief[] }>('groups', 'groups');
/** Meals from several kitchens, the open ones first. */
export const usePlans = mine<{ plans: MealPlan[] }>('plans', 'plans');
const useCartQuery = mine<{ cart: Cart }>('cart', 'cart');
export const useCart = () => useCartQuery().data?.cart;
/** Delivered orders the page may draw on for ideas. None while memory is off or unknown, and none from before a reset. */
export function useRemembered() {
  const { data } = useOrders(), { data: memory } = useMemory();
  return memory?.enabled ? (data?.orders ?? []).filter(o => o.status === 'DELIVERED' && !o.group && (!memory.since || Date.parse(o.placed_at) > Date.parse(memory.since))) : [];
}
/** Everything that can be ordered now, within every limit. Shared by the pages that need it. */
export const useFoods = () => { const { data: user } = useUser(); return useQuery({ queryKey: ['food', 'all', {}], queryFn: () => getFoods({}), enabled: !!user }).data?.foods; };

/** After a change of limits, profile or city, everything that depends on them is read again. */
export function useRefresh() {
  const q = useQueryClient();
  return useCallback((...keys: string[]) => Promise.all((keys.length ? keys : ['limits', 'profile', 'cart', 'food', 'orders'])
    .map(key => q.invalidateQueries({ queryKey: [key] }))), [q]);
}

export type Amount = { dish_id: string, quantity: number };
/** Every cart change made by hand. The server decides. A refused change leaves the order as it was. */
export function useOrdering() {
  const q = useQueryClient();
  const ui = useUi();
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  return useMemo(() => {
    const edit = async (change: Edit) => {
      const { cart } = await api<{ cart: Cart }>('cart/items', change);
      q.setQueryData(['cart'], { cart });
      return cart;
    };
    const explain = (error: unknown, name?: string) => {
      if (error instanceof ApiError && error.body.cart) q.setQueryData(['cart'], { cart: error.body.cart });
      if (offline(error)) { void refresh('cart'); ui.warn('We could not reach the server, so check your order before trying again.'); }
      else if (error instanceof ApiError && error.code === 'budget_exceeded' && error.body.proposal && error.body.cart) {
        const { total, excess } = error.body.proposal;
        ui.warn(`That would make ${inr(total)}, ${inr(excess)} over your limit. Your order stays at ${inr(error.body.cart.total)}.`);
      }
      else ui.warn(`${problem((error as ApiError).code ?? '', name)}${name && (error as ApiError).code !== 'stale_version' ? ' Your order is unchanged.' : ''}`);
    };
    const once = async (work: () => Promise<void>) => {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      try { await work(); } finally { running.current = false; setBusy(false); }
    };
    const seen = () => q.getQueryData<{ cart: Cart }>(['cart'])?.cart;
    /** Undo is for the order exactly as it was left. After any later change it does nothing, and the server checks every rule again. */
    const undo = (change: Edit, { version }: Cart) => () => void once(async () => {
      try { await edit({ ...change, expected_version: version }); } catch (error) {
        if (error instanceof ApiError && error.code === 'stale_version') { q.setQueryData(['cart'], { cart: error.body.cart }); ui.warn('Your order changed after that, so it was left as it is.'); }
        else explain(error, 'One of those dishes');
      }
    });
    /** Replaces the whole order in one step on the server. If any dish is refused, the order changed elsewhere, or the connection fails, nothing happens. */
    const replace = (next: Amount[], done: string) => once(async () => {
      try {
        const old = seen();
        const cart = await edit({ operation: 'replace', lines: next, expected_version: old?.version });
        const before = old?.items.map(({ dish_id, quantity }) => ({ dish_id, quantity })) ?? [];
        ui.close();
        ui.say(done, before.length ? undo({ operation: 'replace', lines: before }, cart) : undefined);
      } catch (error) { explain(error, 'One of these dishes'); }
    });
    const add = (dish: Pick<Dish, 'id' | 'name' | 'restaurant' | 'price'> & { restaurant_id?: string }, under?: Reply['looking']): Promise<void> => once(async () => {
      // The amount the dish was found under holds for the order from here on. It only ever tightens, and a refused dish leaves the limits as they were.
      const had = seen()?.order_limits, tight = (['max_total', 'max_dish_price'] as const).filter(k => under?.[k] !== undefined && under[k] < (had?.[k] ?? Infinity));
      const put = (from?: { max_total?: number, max_dish_price?: number }) => api('limits', Object.fromEntries(tight.map(k => [k, from?.[k] ?? null])), 'PATCH');
      try {
        if (tight.length) await put(under);
        await edit({ operation: 'add', dish_id: dish.id, quantity: 1 });
        if (tight.length) void refresh('limits', 'cart', 'food');
      } catch (error) {
        if (tight.length) { await put(had).catch(() => {}); void refresh('limits', 'food'); }
        const cart = error instanceof ApiError ? error.body.cart : undefined;
        if (!(error instanceof ApiError) || !cart?.items.length || !['restaurant_conflict', 'budget_exceeded'].includes(error.code ?? '')) return explain(error, foodName(dish.name));
        q.setQueryData(['cart'], { cart });
        ui.show(error.code === 'restaurant_conflict'
          ? <OtherKitchen dish={dish} cart={cart} close={ui.close} add={d => void add(d)} start={() => { ui.close(); void replace([{ dish_id: dish.id, quantity: 1 }], `Your order is now from ${dish.restaurant}.`); }} />
          : <OverLimit dish={dish} cart={cart} close={ui.close} swap={from => void swap(from, dish)} raise={async () => {
              ui.close();
              try { await api('limits', { max_total: null }, 'PATCH'); await refresh('limits', 'cart', 'food'); } catch { return ui.warn('The limit was not changed. Try again.'); }
              void add(dish);
            }} />);
      }
    });
    const set = (dish_id: string, quantity: number, name: string) => once(async () => {
      const old = seen(), before = old?.items.find(l => l.dish_id === dish_id)?.quantity;
      try {
        const cart = await edit(quantity ? { operation: 'set', dish_id, quantity } : { operation: 'remove', dish_id });
        if (!quantity) ui.say(`${foodName(name)} removed.`, before && cart.version === old!.version + 1 ? undo({ operation: 'add', dish_id, quantity: before }, cart) : undefined);
      } catch (error) { explain(error, foodName(name)); }
    });
    const swap = (from: string, to: Pick<Dish, 'id' | 'name'>) => once(async () => {
      try { await edit({ operation: 'swap', dish_id: from, replacement_dish_id: to.id }); ui.close(); ui.say(`Replaced with ${to.name}.`); }
      catch (error) { explain(error, foodName(to.name)); }
    });
    /** Takes a group's food out of the order. The group itself stays as it is. */
    /** Several dishes of one kitchen in one step, at the prices that were shown. False when nothing was changed. */
    const meal = async (change: Extract<Edit, { operation: 'add_meal' | 'replace_with_meal' }>, done: string) => {
      let changed = false;
      await once(async () => {
        const old = seen(), before = old?.items.map(({ dish_id, quantity }) => ({ dish_id, quantity })) ?? [];
        // The amount of the meal became the limit of the order, so an undo gives back the limit from before as well.
        try { const cart = await edit(change); changed = true; ui.close(); if (change.cap) void refresh('limits', 'food'); ui.say(done, before.length ? undo({ operation: 'replace', lines: before, order_limit: old!.order_limits?.max_total ?? null }, cart) : undefined); }
        catch (error) { explain(error, 'One of these dishes'); }
      });
      return changed;
    };
    return { add, set, swap, replace, meal, busy };
  }, [q, ui, refresh, busy]);
}
