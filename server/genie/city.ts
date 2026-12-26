import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { accounts } from '../auth/service.js';
import { discoveryFilters } from '../commerce/input.js';
import { limitService } from '../commerce/limits.js';
import { catalogue } from '../commerce/search.js';
import type { CityDish } from './plan.js';

// Every dish of the person's city at once, with the reason for each one they cannot have now (9B). A comparison of kitchens reads this
// in place of a few menus, so it never says that something is not there when it only did not look. The rules are those of the search.

const reasons: Record<string, CityDish['by'][number]> = { closed: 'closed', diet: 'diet', allergen: 'allergen', budget: 'price', max_price: 'price', max_eta_minutes: 'late', spice: 'excluded', rating: 'excluded', excluded: 'excluded' };
/** args: the arguments a search would have, with every limit that was said. */
export async function readCity(db: NodePgDatabase, userId: string, args: Record<string, unknown> = {}): Promise<CityDish[]> {
  const profile = await accounts(db).read(userId), limits = await limitService(db, userId).read();
  return (await catalogue(db, profile, limits).everything(discoveryFilters.parse(args))).map(({ row: { dish: d, restaurant: r }, by, eta }) => ({
    by: [...new Set(by.map(b => reasons[b.limit]!))],
    dish: { id: d.id, name: d.name, restaurant_id: r.id, restaurant: r.name, price: d.price_paise / 100, spice: d.spice_level, veg_type: d.veg_type, jain_friendly: d.jain_friendly, allergens: d.allergens,
      minutes: eta.minutes, prep: eta.prep_minutes, travel: eta.travel_minutes, rating: d.rating, cuisine: r.cuisine, restaurant_rating: r.rating } }));
}
