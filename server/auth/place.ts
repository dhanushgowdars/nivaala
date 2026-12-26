/* Used by the server and by the page, so it imports nothing. An address is free text, and Nivaala cannot look it up. This only
 * notices that the text itself names another city. It does not show that an address exists or where it is. */
const NAMES: Record<string, string[]> = { Bengaluru: ['bengaluru', 'bangalore'], Mumbai: ['mumbai', 'bombay'], Delhi: ['delhi'], Hyderabad: ['hyderabad', 'secunderabad'], Chennai: ['chennai', 'madras'], Pune: ['pune', 'poona'] };
/** Whether somebody could be found by this text: a name of a street, house or area, and not only the name of a city. It is never looked up, so
 * this says that something was given and not that it exists. */
export function usable(address: string | null | undefined) {
  const cities = new Set([...Object.values(NAMES).flat(), 'india', 'city', 'new']);
  const words = (address ?? '').normalize('NFKC').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(w => w && !cities.has(w)), rest = words.join('');
  return rest.length >= 5 && /\p{L}{2}/u.test(rest);
}
/** Large cities Nivaala does not deliver in. The list is not complete, so silence proves nothing. */
const ELSEWHERE: Record<string, string[]> = { Mysuru: ['mysuru', 'mysore'], Mangaluru: ['mangaluru', 'mangalore'], Kolkata: ['kolkata', 'calcutta'], Ahmedabad: ['ahmedabad'], Jaipur: ['jaipur'], Kochi: ['kochi', 'cochin'], Lucknow: ['lucknow'],
  Surat: ['surat'], Nagpur: ['nagpur'], Nashik: ['nashik'], Indore: ['indore'], Bhopal: ['bhopal'], Coimbatore: ['coimbatore'], Madurai: ['madurai'], Visakhapatnam: ['visakhapatnam', 'vizag'], Vijayawada: ['vijayawada'],
  Thiruvananthapuram: ['thiruvananthapuram', 'trivandrum'], Chandigarh: ['chandigarh'], Vadodara: ['vadodara'], Patna: ['patna'] };
/** Another city that the address names, and whether Nivaala delivers there. A street called "Mysuru Road" is not a city, and an
 * address that also names the chosen city is taken at its word. */
export function otherCity(address: string | null | undefined, city: string): { name: string, served: boolean } | undefined {
  const text = ' ' + (address ?? '').normalize('NFKD').replace(/[\p{M}\p{Cf}]+/gu, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim() + ' ';
  const named = (all: string[]) => all.some(n => new RegExp(` ${n} (?!(?:main |ring |trunk |service )?(?:road|rd|street|st|highway|hwy|expressway|lane|gate|circle|bank|cafe|house|bus|layout|colony|nagar)\\b)`).test(text));
  if (named(NAMES[city] ?? [])) return;
  const served = Object.entries(NAMES).find(([name, all]) => name !== city && named(all));
  const name = served?.[0] ?? Object.entries(ELSEWHERE).find(([, all]) => named(all))?.[0];
  return name ? { name, served: !!served } : undefined;
}
