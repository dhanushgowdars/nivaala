import { Link } from 'react-router';
import { useGroup } from './group.ts';
import { SETTLED, splitSays } from './sharing.tsx';
import { inr, plural } from './words.ts';

/** Who chose what in the group whose food this order holds. A sum to settle among friends, because nobody pays through Nivaala. */
export function Shares({ id, people }: { id: string, people: number }) {
  const { data: g } = useGroup(id);
  return <section className="shares" aria-label="Group order"><h2>Group order, {plural(people, 'person', 'people')}</h2>
    {g && <ul>{g.people.map(p => <li key={p.id}><div><b>{p.name}</b><span className="soft">{[p.items.map(l => `${l.quantity} × ${l.name}`).join(', '), p.shared > 0 && `${inr(p.shared)} shared`].filter(Boolean).join(', ') || 'Nothing chosen'}</span></div><b>{inr(p.total)}</b></li>)}</ul>}
    {g?.shared.map(l => { const { eat, pay } = splitSays(g, l); return <p className="soft" key={l.dish_id}><b>{l.quantity} × {l.name}.</b> {eat}. {pay}.</p>; })}{g && g.settle.mode !== 'individual' && <p className="soft"><b>{SETTLED[g.settle.mode][0]}.</b> The amounts above are what each person pays.</p>}
    <p className="soft small">Nivaala collects no money. These sums are for you to settle. <Link className="link" to={'/group/' + id}>Open the group</Link></p></section>;
}
