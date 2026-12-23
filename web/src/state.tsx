import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import { api, ApiError, offline, type Cart, type Dish, type Edit, type Limits, type Order, type Profile, type User } from './api.ts';
import { foodName, problem } from './words.ts';
import { Dialog, useUi } from './ui.tsx';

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
const useCartQuery = mine<{ cart: Cart }>('cart', 'cart');
export const useCart = () => useCartQuery().data?.cart;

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
      else ui.warn(`${problem((error as ApiError).code ?? '', name)}${name ? ' Your order is unchanged.' : ''}`);
    };
    const once = async (work: () => Promise<void>) => {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      try { await work(); } finally { running.current = false; setBusy(false); }
    };
    const lines = (): Amount[] => (q.getQueryData<{ cart: Cart }>(['cart'])?.cart.items ?? []).map(({ dish_id, quantity }) => ({ dish_id, quantity }));
    /** Replaces the whole order. If any dish is refused, the earlier order is put back. */
    const fill = async (next: Amount[]) => {
      const before = lines();
      const write = async (all: Amount[]) => { await edit({ operation: 'clear' }); for (const line of all) await edit({ operation: 'add', ...line }); };
      try { await write(next); return before; } catch (error) { await write(before).catch(() => {}); throw error; }
    };
    const replace = (next: Amount[], done: string) => once(async () => {
      try {
        const before = await fill(next);
        ui.close();
        ui.say(done, before.length ? () => void once(async () => { await fill(before).catch(explain); }) : undefined);
      } catch (error) { explain(error, 'One of these dishes'); }
    });
    const add = (dish: Pick<Dish, 'id' | 'name' | 'restaurant'>) => once(async () => {
      try { await edit({ operation: 'add', dish_id: dish.id, quantity: 1 }); } catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'restaurant_conflict') return explain(error, foodName(dish.name));
        const from = error.body.cart?.items[0]?.restaurant_name;
        ui.show(<Dialog title="Start a new order?" onClose={ui.close}>
          <p>Your order is from {from}. {foodName(dish.name)} comes from {dish.restaurant}, and one order can only come from one kitchen.</p>
          <div className="two"><button className="btn go" onClick={() => { ui.close(); void replace([{ dish_id: dish.id, quantity: 1 }], 'Started a new order.'); }}>Start new order</button>
            <button className="btn line" onClick={ui.close}>Keep my order</button></div></Dialog>);
      }
    });
    const set = (dish_id: string, quantity: number, name: string) => once(async () => {
      const before = lines().find(l => l.dish_id === dish_id)?.quantity ?? 1;
      try {
        await edit(quantity ? { operation: 'set', dish_id, quantity } : { operation: 'remove', dish_id });
        if (!quantity) ui.say(`${foodName(name)} removed.`, () => void once(async () => { await edit({ operation: 'add', dish_id, quantity: before }).catch(e => explain(e, foodName(name))); }));
      } catch (error) { explain(error, foodName(name)); }
    });
    const swap = (from: string, to: Dish) => once(async () => {
      try { await edit({ operation: 'swap', dish_id: from, replacement_dish_id: to.id }); ui.close(); ui.say(`Replaced with ${to.name}.`); }
      catch (error) { explain(error, foodName(to.name)); }
    });
    return { add, set, swap, replace, busy };
  }, [q, ui, refresh, busy]);
}
