import { z } from 'zod';
import { origins } from './auth/input.js';

// The current weather of a delivery city, from Open-Meteo. One small signal for the order of suggestions, and never needed:
// whatever goes wrong here ends as "not known". The provider is told the reference point of a city, which is the same for
// everybody, and nothing about a person. Terms, limits and attribution are in docs/WEATHER.md.

export type City = keyof typeof origins;
/** What the weather means for food. Everything between cool and hot without rain is neutral and changes nothing. */
export type Sky = 'rainy' | 'cool' | 'hot' | 'neutral';
export type Weather = {
  city: City, sky: Sky, /** The provider's weather code in words. */ condition: string, code: number,
  /** °C and mm, as the provider sent them. */ temperature: number, precipitation: number,
  /** When the provider says these values hold, when they were read here, and until when they count as current. */
  observed_at: string, fetched_at: string, valid_until: string, source: typeof source
};
/** The provider asks for this link beside its data, and the licence for a note of what was changed. */
export const source = { name: 'Open-Meteo', url: 'https://open-meteo.com/', licence: 'CC BY 4.0', licence_url: 'https://creativecommons.org/licenses/by/4.0/' } as const;

/** WMO codes as the provider lists them. */
const codes: Record<number, string> = {
  0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Rime fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Dense drizzle', 56: 'Light freezing drizzle', 57: 'Freezing drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Light freezing rain', 67: 'Heavy freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains',
  80: 'Light rain showers', 81: 'Rain showers', 82: 'Violent rain showers', 85: 'Light snow showers', 86: 'Heavy snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm with hail', 97: 'Heavy thunderstorm', 99: 'Thunderstorm with heavy hail'
};
const wet = (code: number) => code >= 51 && code <= 67 || code >= 80 && code <= 82 || code >= 95;
/** Our own grouping, not the provider's. Rain comes before the temperature. */
export const skyOf = (code: number, temperature: number): Sky => wet(code) ? 'rainy' : temperature >= 32 ? 'hot' : temperature <= 20 ? 'cool' : 'neutral';

const answer = z.object({
  current_units: z.object({ temperature_2m: z.literal('°C'), precipitation: z.literal('mm') }),
  current: z.object({ time: z.number().int().positive(), temperature_2m: z.number().min(-60).max(60), precipitation: z.number().min(0).max(500),
    weather_code: z.number().int().refine(code => Object.hasOwn(codes, code)) })
});

const minute = 60_000;
export const fresh = 15 * minute;
/** The provider renews its values every 15 minutes. Older ones than this are not the weather now. */
const oldest = 60 * minute;
/** How long to leave the provider alone: after a refusal everywhere, after any other failure for that city. */
const refused = 15 * minute, failed = 2 * minute;

export type WeatherService = ReturnType<typeof weatherService>;
export function weatherService({ send = fetch, clock = () => new Date(), timeout = 4000 }: { send?: typeof fetch, clock?: () => Date, timeout?: number } = {}) {
  const known = new Map<City, Weather>(), running = new Map<City, Promise<Weather | undefined>>(), resting = new Map<City, number>();
  let closed = 0;
  const now = () => +clock();

  async function load(city: City): Promise<Weather | undefined> {
    const miss = (reason: string) => { resting.set(city, now() + failed); console.warn(JSON.stringify({ level: 'warn', event: 'weather_unavailable', reason })); return undefined; };
    try {
      const [latitude, longitude] = origins[city];
      const query = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), current: 'temperature_2m,precipitation,weather_code', timeformat: 'unixtime' });
      const res = await send('https://api.open-meteo.com/v1/forecast?' + query, { redirect: 'error', signal: AbortSignal.timeout(timeout) });
      if (!res.ok) {
        await res.body?.cancel();
        // Refused for all cities alike: over the limit, or not wanted.
        if (res.status === 429 || res.status === 403) { const asked = Number(res.headers.get('retry-after')) * 1000; closed = now() + Math.min(60 * minute, Math.max(minute, asked || refused)); }
        return miss('status_' + res.status);
      }
      const read = answer.safeParse(await res.json());
      if (!read.success) return miss('malformed');
      const { time, temperature_2m: temperature, precipitation, weather_code: code } = read.data.current, at = now(), age = at - time * 1000;
      if (age > oldest || age < -fresh) return miss('outdated');
      const weather: Weather = { city, sky: skyOf(code, temperature), condition: codes[code]!, code, temperature, precipitation,
        observed_at: new Date(time * 1000).toISOString(), fetched_at: new Date(at).toISOString(), valid_until: new Date(at + fresh).toISOString(), source };
      known.set(city, weather);
      return weather;
    } catch (error) {
      const name = (error as Error)?.name;
      return miss(name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : name === 'SyntaxError' ? 'malformed' : 'network');
    }
  }
  /** The weather now, or undefined when it is not known. It never fails, and an old value is never given out as the present one.
      patience: how long this caller waits. The request goes on and serves the next one. */
  async function read(city: string, patience?: number): Promise<Weather | undefined> {
    if (!Object.hasOwn(origins, city)) return;
    const place = city as City, have = known.get(place);
    if (have && Date.parse(have.valid_until) > now() && Date.parse(have.fetched_at) <= now()) return have;
    if (closed > now() || (resting.get(place) ?? 0) > now()) return;
    let job = running.get(place);
    if (!job) { job = load(place).finally(() => running.delete(place)); running.set(place, job); }
    if (patience === undefined) return job;
    let timer: NodeJS.Timeout | undefined;
    return Promise.race([job, new Promise<undefined>(done => { timer = setTimeout(done, patience, undefined); })]).finally(() => clearTimeout(timer));
  }
  return { read };
}

/** The one shared by the site and Genie. WEATHER=off switches it off without a new build. */
export const weather: WeatherService = process.env.WEATHER?.trim() === 'off' ? { read: async () => undefined } : weatherService();
