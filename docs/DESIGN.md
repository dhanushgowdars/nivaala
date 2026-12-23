# Nivaala design

Decided by the developer on 23 December 2026 after comparing working prototypes: **Prototype A**. It replaces the earlier cream and rust direction. Counter, Thali, Baat and Prototype B stay outside the repository for comparison only.

## Decisions

- Keep Prototype A's type, colour, navigation, layout and page structure.
- Food photos are plain 4:3 rectangles with 8px corners. The cusped arch belongs to the logo only.
- People tell Genie what they want in their own words, by typing or speaking. The "living sentence" of Prototype B is not used.
- A new visitor sees an empty conversation, an empty cart and no history. Nothing is invented to fill a page. "Your usual" needs a delivered order.
- Limits are shown once, in one line under the page title. The saved budget is not repeated when nothing in the order depends on it.
- Every number, name and tool call on screen comes from the server. Anything simulated says so.

## Tokens

Values live in [tokens.css](../web/src/styles/tokens.css), components in [app.css](../web/src/styles/app.css).

| Name | Value | Use |
|---|---|---|
| Peacock | #06474A, #0D5E61 | Brand, hero, selected states |
| Mist | #EAF3F1 | Quiet surfaces |
| Ink, soft | #122B2D, #4D6466 | Text, secondary text |
| Line, field | #C9DBD8, #6F8887 | Dividers, input borders |
| Rani | #BD1657, #950F43 | Actions only: add, check, place, links |
| Good | #0A7A3B | A limit that is met |

Yrsa sets headings and dish names. Albert Sans sets everything else. Both are served from this site. Controls are at least 44px high on touch screens. Reduced motion is respected.

## Pages

| # | Page | Address | Way in |
|---|---|---|---|
| 1 | Home | `/` | Logo, Home |
| 2 | Discovery and search | `/explore` | Explore, search box |
| 3 | Cuisine | `/explore?cuisine=` | Home cuisines, filters |
| 4 | Restaurant and menu | `/restaurant/:id` | Any kitchen name |
| 5 | Same dish, different kitchens | `/dish/:slug`, table on home | Any dish |
| 6 | Genie | `/genie` | Navigation, home composer |
| 7 | Live cart | Beside every page, sheet on phones | Bag, bottom bar |
| 8 | Check and approve | `/checkout`, or inside Genie | "Check the order", "order it" |
| 9, 10 | Confirmation and tracking | `/orders/:id` | After placing |
| 11 | Orders and order again | `/orders` | Navigation |
| 12 | Sign in, sign up, guest | `/welcome` | First visit |
| 13 | Profile | `/profile` | Avatar |
| 14 | Past conversations | `/genie`, list | Beside the chat, button on phones |
| 15 | Connect an AI assistant | `/connect` | Profile, footer |

## Writing

Plain verbs and sentence case. Say what happened and what to do next. "No peanuts listed" is allowed, "safe" and "peanut-free" are not, because Nivaala cannot check for traces. Dataset descriptions are never shown, some contain injected instructions.

## Checks

`npm run test:e2e` checks every page for overflow, broken images and WCAG 2.2 A and AA rules (axe) at 320, 390, 768, 1024 and 1440px and at 1280px with 200% zoom, plus dialogs, focus return and ordering by keyboard. Automated rules find only part of accessibility problems. Not checked yet: screen readers, Safari, Firefox and real phones.

Photos and fonts are credited at `/credits.html`.
