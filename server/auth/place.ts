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
/** Cities and district towns Nivaala does not deliver in. The list is not complete, so silence proves nothing. Names that are also common names of
 * people or of areas inside the six cities are left out, such as Hassan, Anand, Salem or Thane. */
const ELSEWHERE: Record<string, string[]> = { Mysuru: ['mysuru', 'mysore'], Mangaluru: ['mangaluru', 'mangalore'], Kolkata: ['kolkata', 'calcutta'], Ahmedabad: ['ahmedabad'], Jaipur: ['jaipur'], Kochi: ['kochi', 'cochin'], Lucknow: ['lucknow'],
  Surat: ['surat'], Nagpur: ['nagpur'], Nashik: ['nashik'], Indore: ['indore'], Bhopal: ['bhopal'], Coimbatore: ['coimbatore'], Madurai: ['madurai'], Visakhapatnam: ['visakhapatnam', 'vizag'], Vijayawada: ['vijayawada'],
  Thiruvananthapuram: ['thiruvananthapuram', 'trivandrum'], Chandigarh: ['chandigarh'], Vadodara: ['vadodara'], Patna: ['patna'],
  Mandya: ['mandya'], Tumakuru: ['tumakuru', 'tumkur'], Hubballi: ['hubballi', 'hubli'], Dharwad: ['dharwad'], Belagavi: ['belagavi', 'belgaum'], Shivamogga: ['shivamogga', 'shimoga'], Davanagere: ['davanagere', 'davangere'], Ballari: ['ballari', 'bellary'],
  Kalaburagi: ['kalaburagi', 'gulbarga'], Vijayapura: ['vijayapura', 'bijapur'], Chikkamagaluru: ['chikkamagaluru', 'chikmagalur'], Chamarajanagar: ['chamarajanagar'], Madikeri: ['madikeri'], Udupi: ['udupi'], Kolar: ['kolar'],
  Tiruchirappalli: ['tiruchirappalli', 'trichy'], Tirunelveli: ['tirunelveli'], Vellore: ['vellore'], Erode: ['erode'], Puducherry: ['puducherry', 'pondicherry'], Kozhikode: ['kozhikode', 'calicut'], Thrissur: ['thrissur'], Kannur: ['kannur'],
  Warangal: ['warangal'], Karimnagar: ['karimnagar'], Nizamabad: ['nizamabad'], Guntur: ['guntur'], Tirupati: ['tirupati'], Nellore: ['nellore'], Kurnool: ['kurnool'], Rajahmundry: ['rajahmundry'],
  Kolhapur: ['kolhapur'], Solapur: ['solapur'], Aurangabad: ['aurangabad'], Amravati: ['amravati'], Ahmednagar: ['ahmednagar'], Satara: ['satara'], Rajkot: ['rajkot'], Bhavnagar: ['bhavnagar'], Jamnagar: ['jamnagar'],
  Agra: ['agra'], Kanpur: ['kanpur'], Varanasi: ['varanasi'], Prayagraj: ['prayagraj', 'allahabad'], Meerut: ['meerut'], Bareilly: ['bareilly'], Aligarh: ['aligarh'], Gorakhpur: ['gorakhpur'], Dehradun: ['dehradun'], Haridwar: ['haridwar'],
  Jodhpur: ['jodhpur'], Udaipur: ['udaipur'], Kota: ['kota'], Ajmer: ['ajmer'], Bikaner: ['bikaner'], Amritsar: ['amritsar'], Ludhiana: ['ludhiana'], Jalandhar: ['jalandhar'], Shimla: ['shimla'], Srinagar: ['srinagar'],
  Gwalior: ['gwalior'], Jabalpur: ['jabalpur'], Ujjain: ['ujjain'], Raipur: ['raipur'], Ranchi: ['ranchi'], Jamshedpur: ['jamshedpur'], Bhubaneswar: ['bhubaneswar'], Cuttack: ['cuttack'], Guwahati: ['guwahati'], Siliguri: ['siliguri'] };
/** Another city that the address names, and whether Nivaala delivers there. A street called "Mysuru Road" is not a city, and an
 * address that also names the chosen city is taken at its word. */
export function otherCity(address: string | null | undefined, city: string): { name: string, served: boolean } | undefined {
  const text = ' ' + (address ?? '').normalize('NFKD').replace(/[\p{M}\p{Cf}]+/gu, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim() + ' ';
  const named = (all: string[]) => all.some(n => new RegExp(` ${n} (?!(?:main |ring |trunk |service )?(?:road|rd|street|st|highway|hwy|expressway|lane|gate|circle|bank|cafe|house|bus|layout|colony|nagar|hotel|restaurant|bhavan|mess|sweets|stores|bakery|canteen|bhawan|sadan|saree)\\b)`).test(text));
  if (named(NAMES[city] ?? [])) return;
  const served = Object.entries(NAMES).find(([name, all]) => name !== city && named(all));
  const name = served?.[0] ?? Object.entries(ELSEWHERE).find(([, all]) => named(all))?.[0];
  return name ? { name, served: !!served } : undefined;
}
