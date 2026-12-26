import { Link } from 'react-router';
import { lastTime, useAgain } from './again.tsx';
import { useOrders } from './state.tsx';
import { Icon, type IconName } from './ui.tsx';

type Way = { icon: IconName, name: string, text: string, to?: string, act?: () => void };
/** The things Nivaala can do beside a single dish, each behind one press and each a working page or question. */
export function Features({ ask, working, small }: { ask: (words: string) => void, working: boolean, small?: boolean }) {
  const { data } = useOrders(), again = useAgain(), last = lastTime(data?.orders);
  const ways: Way[] = [
    { icon: 'pot', name: 'Build a meal', text: 'A whole meal for one or many, from one kitchen', to: '/planner?mode=one' },
    { icon: 'store', name: 'Several kitchens', text: 'Main course here, dessert there, one plan', to: '/planner?mode=several' },
    { icon: 'people', name: 'Order with friends', text: 'Everybody picks, you approve once', to: '/groups' },
    last ? { icon: 'repeat', name: 'Smart repeat', text: `${last.items[0]!.name} from ${last.restaurant.name}, at today’s prices`, act: () => again(last) } : { icon: 'repeat', name: 'Smart repeat', text: 'After your first delivery, order it again in one step', to: '/orders' },
    { icon: 'star', name: 'Surprise me', text: 'Something new to you, within your limits', act: () => ask('Surprise me') },
    { icon: 'compare', name: 'Cheaper or faster', text: 'The same dish at different kitchens, compared', to: '/#same' }];
  return <nav className={'feats' + (small ? ' few' : '')} aria-label="What you can do"><ul>{(small ? ways.slice(0, 5) : ways).map(w => { const body = <><span className="wi"><Icon name={w.icon} size={24} /></span><span><b>{w.name}</b><small>{w.text}</small></span></>;
    return <li key={w.name}>{w.to ? <Link to={w.to}>{body}</Link> : <button disabled={working} onClick={w.act}>{body}</button>}</li>; })}</ul></nav>;
}
