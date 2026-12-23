import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import { api, ApiError, getFoods, offline, type Cart, type Dish, type Edit, type Limits, type Order, type Profile, type User } from './api.ts';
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
const useCartQuery = mine<{ cart: Cart }>('cart', 'cart');
export const useCart = () => useCartQuery().data?.cart;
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
      else ui.warn(`${problem((error as ApiError).code ?? '', name)}${name ? ' Your order is unchanged.' : ''}`);
    };
    const once = async (work: () => Promise<void>) => {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      try { await work(); } finally { running.current = false; setBusy(false); }
    };
    const lines = (): Amount[] => (q.getQueryData<{ cart: Cart }>(['cart'])?.cart.items ?? []).map(({ dish_id, quantity }) => ({ dish_id, quantity }));
    /** Replaces the whole order in one step on the server. If any dish is refused, or the connection fails, the earlier order is still there. */
    const fill = async (next: Amount[]) => { const before = lines(); await edit({ operation: 'replace', lines: next }); return before; };
    const replace = (next: Amount[], done: string) => once(async () => {
      try {
        const before = await fill(next);
        ui.close();
        ui.say(done, before.length ? () => void once(async () => { await fill(before).catch(explain); }) : undefined);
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
      const before = lines().find(l => l.dish_id === dish_id)?.quantity ?? 1;
      try {
        await edit(quantity ? { operation: 'set', dish_id, quantity } : { operation: 'remove', dish_id });
        if (!quantity) ui.say(`${foodName(name)} removed.`, () => void once(async () => { await edit({ operation: 'add', dish_id, quantity: before }).catch(e => explain(e, foodName(name))); }));
      } catch (error) { explain(error, foodName(name)); }
    });
    const swap = (from: string, to: Pick<Dish, 'id' | 'name'>) => once(async () => {
      try { await edit({ operation: 'swap', dish_id: from, replacement_dish_id: to.id }); ui.close(); ui.say(`Replaced with ${to.name}.`); }
      catch (error) { explain(error, foodName(to.name)); }
    });
    return { add, set, swap, replace, busy };
  }, [q, ui, refresh, busy]);
}
