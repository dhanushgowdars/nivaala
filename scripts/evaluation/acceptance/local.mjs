// The menus of the six cities differ, so a conversation that has to reach an order names food its city has. {a} and {b} are two different
// foods of the city, {one} a dish by its full name. What they stand for is written here by hand, from the official catalogue.
export const local = {
  Bengaluru: { a: ['dosa', 'dosa'], b: ['paratha', 'paratha'], one: ['butter chicken', 'Butter Chicken'], gone: ['biryani', 'biryani'] },
  Mumbai: { a: ['biryani', 'biryani'], b: ['idli', 'idli'], one: ['mutton biryani', 'Mutton Biryani'], gone: ['rasmalai', 'dessert'] },
  Hyderabad: { a: ['biryani', 'biryani'], b: ['dosa', 'dosa'], one: ['fish fry', 'Fish Fry'], gone: ['noodles', 'noodles'] },
  Delhi: { a: ['noodles', 'noodles'], b: ['paratha', 'paratha'], one: ['veg manchurian', 'Veg Manchurian'], gone: ['dosa', 'dosa'] },
  Chennai: { a: ['biryani', 'biryani'], b: ['vada', 'vada'], one: ['lemon rice', 'Lemon Rice'], gone: ['gulab jamun', 'mithai'] },
  Pune: { a: ['fried rice', 'friedrice'], b: ['pav bhaji', 'Pav Bhaji'], one: ['dal makhani', 'Dal Makhani'], gone: ['fish', 'seafood'] }
};
/** The turn as this city's person says it, with the foods behind the names filled in. */
export function placed([message, expected], city) {
  const put = (text, i) => text.replace(/\{(\w+)\}/g, (_, k) => local[city][k][i]);
  return [put(message, 0), expected.want || expected.not ? { ...expected, ...(expected.want ? { want: put(expected.want, 1) } : {}), ...(expected.not ? { not: put(expected.not, 1) } : {}) } : expected];
}
