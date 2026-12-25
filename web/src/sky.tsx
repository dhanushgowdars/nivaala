import type { Weather } from './api.ts';
import { useWeather } from './state.tsx';
import { Icon } from './ui.tsx';

/** The hour in the city, on its own clock. */
const at = (time: string) => new Date(time).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
/** Who measured it and when. The provider asks for the link, and its licence for a note that the value was rounded. */
export const Source = ({ of: { source, observed_at } }: { of: Weather }) => <small>Weather data by <a href={source.url} target="_blank" rel="noreferrer">{source.name}.com</a>, <a href={source.licence_url} target="_blank" rel="noreferrer">{source.licence}</a>, rounded. As of {at(observed_at)}.</small>;
/** One line about the weather where the food goes. Nothing at all when it is not known. */
export function Sky() {
  const now = useWeather();
  if (!now) return null;
  return <p className="sky"><Icon name={now.sky === 'rainy' ? 'rain' : now.sky === 'hot' || /clear/i.test(now.condition) ? 'sun' : 'cloud'} size={18} /><span><b>{now.condition}, {Math.round(now.temperature)} °C</b> in {now.city}. <Source of={now} /></span></p>;
}
