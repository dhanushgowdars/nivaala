import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import { api, ApiError, getFoods, offline, type Cart, type Dish, type Edit, type Limits, type Memory, type Order, type Profile, type User } from './api.ts';
import { OtherKitchen, OverLimit } from './refused.tsx';
import { useUi } from './ui.tsx';
import { foodName, problem } from './words.ts';

export const client = new QueryClient({ defaultOptions: { queries: {
  staleTime: 20_000, retry: (count, error) => offline(error) && count < 2, refetchOnWindowFocus: true
} } });

/** Someone signed in or out. Nothing read for the previous person is kept. The user entry itself stays, because open components watch it. */
export function become(user: User | null) {
  client.removeQueries({ predicate: query => query.queryKey[0] !== 'user' });
  client.setQueryData(['user'], user);
}
export const useUser = () => useQuery({ queryKey: ['user'], staleTime: 5 * 60_000,
  queryFn: () => api<User>('auth/me').catch(error => { if (error instanceof ApiError && error.status === 401) return null; throw error; }) });
const mine = <T,>(key: string, path: string) => function useMine() {
  const { data: user } = useUser();
  return useQuery({ queryKey: [key], queryFn: () => api<T>(path), enabled: !!user });
};
export const useProfile = mine<Profile>('profile', 'profile');
export const useLimits = mine<Limits>('limits', 'limits');
export const useOrders = mine<{ orders: Order[], total: number }>('orders', 'orders?limit=50');
export const useMemory = mine<Memory>('memory', 'memory');
const useCartQuery = mine<{ cart: Cart }>('cart', 'cart');
export const useCart = () => useCartQuery().data?.cart;
/** Delivered orders the page may draw on for ideas. None while memory is off or unknown, and none from before a reset. */
export function useRemembered() {
  const { data } = useOrders(), { data: memory } = useMemory();
  return memory?.enabled ? (data?.orders ?? []).filter(o => o.status === 'DELIVERED' && (!memory.since || Date.parse(o.placed_at) > Date.parse(memory.since))) : [];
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
    const add = (dish: Pick<Dish, 'id' | 'name' | 'restaurant' | 'price'> & { restaurant_id?: string }): Promise<void> => once(async () => {
      try { await edit({ operation: 'add', dish_id: dish.id, quantity: 1 }); } catch (error) {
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
    return { add, set, swap, replace, busy };
  }, [q, ui, refresh, busy]);
}
