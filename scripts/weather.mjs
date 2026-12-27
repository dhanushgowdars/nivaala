// Asks the real weather provider once for each of the six cities and prints what the adapter makes of it. By hand only:
//   npx tsx scripts/weather.mjs
// Six requests without a key. Nothing about a person is sent, and no test or build runs this.
import { origins } from '../server/auth/input.ts';
import { weatherService } from '../server/weather.ts';

let requests = 0;
const service = weatherService({ timeout: 10_000, send: (...args) => { requests++; return fetch(...args); } });
const cities = Object.keys(origins);
for (const city of cities) {
  const start = Date.now(), w = await service.read(city);
  console.log(city.padEnd(10), w ? `${w.condition}, ${w.temperature} °C, ${w.precipitation} mm, ${w.sky}, observed ${w.observed_at}` : 'not known', `${Date.now() - start} ms`);
}
// Read again at once, all from memory.
await Promise.all(cities.map(c => service.read(c)));
console.log(`${requests} requests for ${cities.length * 2} reads`);
