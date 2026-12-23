# Nivaala design

Decided by the developer on 23 December 2026 after comparing working prototypes: **Prototype A**. It replaces the earlier cream and rust direction. Counter, Thali, Baat and Prototype B stay outside the repository for comparison only.

## Decisions

- Keep Prototype A's type, colour, navigation, layout and page structure.
- Food photos are plain 4:3 rectangles with 8px corners. The cusped arch belongs to the logo, to Genie's mark and to small empty-page drawings, all from the same shape.
- People tell Genie what they want in their own words, by typing or speaking. The "living sentence" of Prototype B is not used.
- A new visitor sees an empty conversation, an empty cart and no history. Nothing is invented to fill a page. "Your usual" needs a delivered order.
- Limits are shown once, in one line under the page title. The saved budget is not repeated when nothing in the order depends on it.
- Every number, name and tool call on screen comes from the server. Anything simulated says so.

## Tokens

Values live in [tokens.css](../web/src/styles/tokens.css), layout in [app.css](../web/src/styles/app.css), and surfaces, Genie, ordering and motion in [experience.css](../web/src/styles/experience.css).

| Name | Value | Use |
|---|---|---|
| Peacock | #06474A, #0D5E61 | Brand, hero, selected states |
| Paper | #F6FAF9 | The page itself |
| White | #FFFFFF | What can be read or used as one thing: cards, panels, composer |
| Mist | #EAF3F1 | Quiet sections, the receipt, "Why this fits" |
| Ink, soft | #122B2D, #4D6466 | Text, secondary text |
| Line, field | #C9DBD8, #6F8887 | Dividers, input borders |
| Rani | #BD1657, #950F43 | Actions only: add, check, place, links |
| Good | #0A7A3B | A limit that is met |

Yrsa sets headings and dish names. Albert Sans sets everything else. Both are served from this site. Controls are at least 44px high on touch screens. Reduced motion is respected.

## Surfaces and actions

- Depth comes from paper, mist and white with 1px lines. A shadow means that something floats or is under the pointer.
- One solid rani button per view. Peacock is the second level, an outline the third. While Genie waits for an approval, the order beside it points to that approval and offers no checkout of its own.
- Icons are one 24px line set in `ui.tsx`. Spice is always five chillies with a text label for screen readers.
- Each food appears once on the home page, unless a row would otherwise be nearly empty.

## Genie

- The mark is the logo's arch with a bowl. Its steam moves only while Genie works or the microphone hears speech.
- The person's words are a peacock bubble on the right. Genie answers on the page beside its mark.
- While it works, the list shows the server's tool events with their real duration. Afterwards "What Genie did" keeps the same records with plain words and exact arguments. A refused call is shown as refused.
- "Looking for" is read from the last search. "Only food that fits" comes from the limits API. Limits said in chat can be removed in one press, with undo.
- The opening sentence of a list uses the first dish's name, price and time. The page writes it, the model does not.
- An approval disappears as soon as the order changes or its time ends.

## Motion

CSS and browser APIs only, no motion library. Most changes take 150 to 250ms, tracking 500ms.

| Moves | Because |
|---|---|
| Add becomes the counter, the number rolls, the bag count bumps, a new line tints | The order changed |
| Tab underline, filter results dim then return | A choice was made |
| Tool step, steam, answer cards | A real event arrived |
| Receipt unrolls, tick draws, tracking line fills | Preview, confirmation and status from the server |
| Microphone bars | Measured loudness. Without access, and on phones where speech recognition needs the microphone alone, there are no bars |
| Home photos settle once | The only movement nobody asked for |

Prices never count up or down. No reply waits for an animation. Reduced motion turns all of it off.

Left out on purpose: section fade-ins while scrolling, page transitions, parallax, gradients, glass and confetti.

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

`npm run test:e2e` checks every page for overflow, broken images and WCAG 2.2 A and AA rules (axe) at 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920px and at 1280px with 200% zoom, plus dialogs, focus return and ordering by keyboard. `refinement.spec.ts` checks that sticky bars never cover a focused action, layout shift on home below 0.1, equal field and button widths, reduced motion and that the microphone bars follow a real signal. Automated rules find only part of accessibility problems. Not checked yet: screen readers, Safari, Firefox and real phones.

Photos and fonts are credited at `/credits.html`.
