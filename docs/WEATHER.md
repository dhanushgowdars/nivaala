# Weather (8E.3)

The current weather of the delivery city moves some suggestions up a little. It hides nothing, adds nothing and is never needed.

## Provider

[Open-Meteo](https://open-meteo.com/), free API, no key. Its [terms](https://open-meteo.com/en/terms), [licence](https://open-meteo.com/en/licence), [prices](https://open-meteo.com/en/pricing) and [documentation](https://open-meteo.com/en/docs) were read on 25 December 2026. They show no date of their own.

| Question | What the pages say | Here |
|---|---|---|
| Who may use it | Non-commercial use only. Apps with subscriptions or advertising count as commercial. Prototyping is named as a use of the free tier. Open source is not mentioned as a category | A simulated hackathon project without payments, advertising or subscriptions. **A commercial Nivaala needs a paid plan or another provider** |
| Limits | 600 calls a minute, 5,000 an hour, 10,000 a day, 300,000 a month, counted by address and application. Hosts such as Render, whose addresses are shared, may reach them earlier | At most 4 calls an hour for each of six cities and process, 576 a day |
| Attribution | Data under CC BY 4.0: credit, a link next to the data, the licence and a note of changes | "Weather data by Open-Meteo.com, CC BY 4.0, rounded", with both links, wherever a value is shown |
| Privacy | Server logs may hold coordinates, deleted after 90 days | Only the reference point of the city is sent, the same for everybody |
| Reliability | No promise of availability or accuracy for the free tier | Unknown weather changes nothing |

WeatherAPI.com was the alternative and was not needed.

## Adapter

`server/weather.ts`, one instance for the site and Genie.

- Asks `/v1/forecast` for temperature, precipitation and weather code. The answer is checked: units, ranges, known codes. A report older than an hour or from the future is refused.
- A city's report counts for 15 minutes from its reading. After that it is read again, and an old one is **never** given out in its place.
- People who ask at the same time share one request. It ends after 4 seconds. Genie waits at most 1.2 seconds for it, and up to 4 when someone asks by the weather. The request goes on and serves the next one.
- After a failure that city is left alone for 2 minutes. After 429 or 403 all cities, for the time the provider names (1 minute to 1 hour), or else 15 minutes.
- Failures are logged by kind only. `WEATHER=off` switches the feature off.

## What it means for food

Our own grouping, not the provider's: rain, drizzle, showers and thunderstorms are **rainy**, else 32 °C or more is **hot** and 20 °C or less **cool**. Everything else is neutral and changes nothing.

Which food goes with it is a habit written down in `familiesFor()` in `server/commerce/taxonomy.ts`: fried snacks, noodles and dal for rain, curries, dal and parathas for cool weather, salads, idlis, rice dishes and chaat for heat. It says nothing about how a dish is served, what is in it or whether it is healthy.

## Order of precedence

1. Diet, allergens, budget, delivery time, open kitchens: enforced by the tools as always.
2. What is asked for: a dish, kitchen, order by price, speed or rating, "light" or "sweet". Weather has no say then. A cuisine or a meal that was named stays in front, and the weather orders what is left.
3. Weather someone asks by ("baarish ho rahi hai", "something good for this weather"): 50 points, ten are one star.
4. Past orders: up to 14. The hour: 4. Weather nobody mentioned: 4.

What a person says comes before the report, counts for an hour in that conversation, and is always called theirs. "It is not raining" switches the weather off for that hour. A change of city ends it.

The weather is mentioned only when it moved a listed dish, or when someone asked by it. Without a report Genie says that it cannot see the weather.

In a whole meal the mains count, and a fitting side counts half.

Requests by the weather alone need no model. With other wishes in them, the usual way finds the food and the weather orders it.

## On Home (8E.3A)

`forNow()` in `web/src/words.ts` orders the first tab of Home. The server has applied diet, allergens and limits before, and nothing is hidden. Food for the hour comes first. Among it the weather moves its food up, then what the person often orders counts a little, while memory is on. Two dishes of one kind are enough among the first eight. The note above the list names the dishes the weather really moved, and says nothing when it moved none. The line with source, licence and time stands above it.

A list in chat never holds the same food twice, except after the name of a dish, where the kitchens are the choice. When the weather has only one or two foods in a city, the usual ones fill the list, and only the fitting ones are called so.

## Checks

- On the real catalogue, with made-up reports, in the afternoon: 24 lists (six cities, rainy, cool, hot, neutral) without a repeated dish. Home in six cities at four hours: the weather changed the first eight in 61 of 72 cases. In the other 11 no food for that hour suits it, or it led already.

- Automated tests use made-up reports: `tests/weather.test.mjs`, `tests/weatherchat.test.mjs`, `web/e2e/weather.spec.ts`, `web/e2e/outage-weather.spec.ts`.
- `npx tsx scripts/weather.mjs` asks the real provider once for each city. Run by hand on 25 December 2026 at 17:50 IST: six cities answered, 6 requests for 12 reads, 216 to 1,276 ms, all six neutral.

## Limits

- The city's reference point is not the person's street. Rain can fall in one part only.
- The thresholds and the food habits are ours and are not measured with people.
- Reports are kept in memory for each process, so a restart reads them again.
- Render, whose address is shared, got no report on 27 December: [below](#in-production-27-december-2026).

## In production, 27 December 2026

Looked at on the live Release 2 (`38a2462`) between 18:41 and 18:49 IST, by asking `/api/weather` as a guest in each of the six cities.

| | |
|---|---|
| Found | Production had **no report for any of the six cities** |
| Compared with | The same code got all six from Open-Meteo on a development computer |
| Cause | **Not confirmed.** No fault was found in the application. Likely is that Open-Meteo refuses the address that Render shares between its services, which its limits allow for ([above](#provider)). A setting on the host is possible too |
| What a person sees | The page says that the weather is not known. Suggestions follow the time of day, and nothing else changes. Genie says that it cannot see the weather, and a person can still say what it is like |
| To find the cause | Render's log names the kind of failure: `weather_unavailable` with a `reason`. `status_429` or `status_403` is a refusal, `timeout` or `network` is the connection. No such line at all speaks for `WEATHER=off` |
| Ways out, none chosen | An own outgoing address, a paid plan of Open-Meteo, or another provider |

**Looked at again**, up to 19:01 and at 20:35 IST, then on `09a4b56`, the same application code: `/api/weather` answers 200 in 147 to 412 ms with no report for all six cities. The site on a development computer gets reports. The cause is still not confirmed.

Weather with a real report is therefore shown by the tests and on a development computer, not in production.
