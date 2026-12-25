// A stand-in for the model, for testing the runner without quota. It turns the user's own words into one search, then
// writes one neutral sentence. Runs that use it are labelled scripted and are not evaluation results.
const noise = new Set(('a an the i am im me my get want order something some food please that arrives arrive in minutes under within below no not without with for two one ' +
  'vegetarian veg light lunch dinner nice make it whatever they recommend from allergic to and or free is of office jain gluten dairy soy peanut peanuts').split(' '));
const cuisines = ['chinese', 'desserts', 'biryani', 'seafood', 'south indian', 'north indian', 'street food'];

export function searchFor(message) {
  const args = {};
  const place = /\bfrom ([a-z][a-z ]*\d+)/i.exec(message);
  if (place) return { restaurant: place[1].toLowerCase() };
  let text = message.toLowerCase();
  const time = /in (\d+) minutes/.exec(text);
  if (time) args.max_eta_minutes = Number(time[1]);
  if (/\bspicy\b/.test(text)) args.min_spice = 3;
  text = text.replace(/\bspicy\b/g, ' ');
  const words = text.split(/[^a-z]+/).filter(w => w && !noise.has(w));
  const cuisine = cuisines.find(c => words.length === 1 && c.startsWith(words[0]));
  if (cuisine) args.cuisine = cuisine;
  else if (words.length) args.dish = words.join(' ');
  return args;
}

export async function send(_url, options) {
  const { messages } = JSON.parse(options.body);
  const message = messages.at(-1).role === 'tool' ? { content: 'Here is what the search returned.' }
    : { content: null, tool_calls: [{ id: 'scripted', type: 'function', function: { name: 'search_restaurants', arguments: JSON.stringify(searchFor(messages.at(-1).content)) } }] };
  return Response.json({ choices: [{ message }], usage: { prompt_tokens: 0, completion_tokens: 0 } });
}
