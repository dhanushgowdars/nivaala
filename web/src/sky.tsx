import type { Weather } from './api.ts';
import { Link } from 'react-router';
import { useFoods, useMemory, useSkyNow, useWeather } from './state.tsx';
import { dishLink, foodName, forNow, inr, meal } from './words.ts';
import { Icon } from './ui.tsx';

/** The hour in the city, on its own clock. */
const at = (time: string) => new Date(time).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
/** Who measured it and when. The provider asks for a link beside its data. The licence and what was changed stand in full among the credits. */
export const Source = ({ of: { source, observed_at } }: { of: Weather }) => <small>As of {at(observed_at)}. <a href={source.url} target="_blank" rel="noreferrer">{source.name}.com</a> <a href="/credits.html#weather">Credits</a></small>;
const icon = (now: Weather) => now.sky === 'rainy' ? 'rain' as const : now.sky === 'hot' || /clear/i.test(now.condition) ? 'sun' as const : 'cloud' as const;
/** What the weather does to suggestions here. The same rule moves dishes in every list: some come a little higher and none is hidden. */
const does = { rainy: 'Hot and fried food comes a little higher in your suggestions.', cool: 'Warm, filling food comes a little higher in your suggestions.', hot: 'Lighter food comes a little higher in your suggestions.', neutral: 'Neither rainy, hot nor cool, so suggestions follow the time of day and not the weather.' };
const MEAL: Record<string, string> = { breakfast: 'Breakfast', lunch: 'Lunch', snacks: 'A snack', dinner: 'Dinner', late: 'A late meal' };
const SAID = { rainy: 'a rainy', cool: 'a cool', hot: 'a hot' };
/** One line about the weather where the food goes. Nothing at all when it is not known. */
export function Sky() {
  const now = useWeather();
  if (!now) return null;
  return <p className="sky"><Icon name={icon(now)} size={18} /><span><b>{now.condition}, {Math.round(now.temperature)} °C</b> in {now.city}. <Source of={now} /></span></p>;
}
/** The weather of the delivery city on Home. When it is not known the card says so and shows no number. */
export function WeatherCard({ onAsk, busy }: { onAsk: (words: string) => void, busy: boolean }) {
  const foods = useFoods(), taste = useMemory().data;
  const { report: now, city, asked } = useSkyNow();
  // Words that Genie reads without a model. The meal of the hour is in them, because a neutral or unknown weather decides nothing.
  const suggest = <button className="btn go" disabled={busy} onClick={() => onAsk(`${MEAL[meal().suit] ?? 'Something'} for this weather`)}>Suggest something now</button>;
  if (!asked) return <section className="wcard wait1" aria-hidden="true" />;
  if (!now) return <section className="wcard none2" aria-label="Weather"><span className="wic"><Icon name="cloud" size={30} /></span><div><h2>No weather for {city} right now</h2><p>The weather service has no fresh report. Suggestions follow the time of day.</p></div>{suggest}</section>;
  // Food that is on a menu here now and fits the limits. In a weather that counts it stands higher because of it, otherwise by the hour and what the person likes.
  const sorted = foods && forNow(foods, { sky: now.sky, taste }), ideas = !sorted ? [] : (now.sky === 'neutral' ? sorted.foods : sorted.weather.map(name => foods!.find(f => f.name === name)!)).slice(0, 3);
  const fit = now.sky === 'neutral' ? meal().name : `${SAID[now.sky]} ${meal().name.replace(/^(?:a|the) /, '')}`;
  return <section className={'wcard ' + now.sky} aria-label="Weather"><span className="wic"><Icon name={icon(now)} size={34} /></span><p className="wtemp"><b>{Math.round(now.temperature)} °C</b></p>
    <div><h2>{now.condition} in {now.city}</h2><p>{does[now.sky]}</p>{ideas.length > 0 && <nav className="wideas" aria-labelledby="wfor"><b id="wfor">Good for {fit}</b>{ideas.map(f => <Link key={f.slug} to={dishLink(f.best)}>{foodName(f.name)}<small>{inr(f.best.price)}</small></Link>)}</nav>}<Source of={now} /></div>{now.sky === 'neutral' ? suggest : <button className="btn go" disabled={busy} onClick={() => onAsk('Something for this weather')}>Food for this weather</button>}</section>;
}
