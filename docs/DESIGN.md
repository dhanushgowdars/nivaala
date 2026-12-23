# Nivaala design

Decided by the developer on 23 December 2026 after comparing working prototypes: **Prototype A**. It replaces the earlier cream and rust direction. Counter, Thali, Baat and Prototype B stay outside the repository for comparison only.

## Decisions

- Keep Prototype A's type, peacock, rani and logo. **Phase 7.1B** replaced its layout, because the developer found the refined version flat, repetitive and wasteful of space.
- One idea carries the identity: a street of eight kitchen windows. Each cuisine is a drawing in the logo's arch (`art.tsx`), standing on one counter under the hero. The same drawing marks that cuisine in Explore, on kitchen cards, in comparisons and on empty pages.
- Food photos are plain 4:3 rectangles and are never cut by the arch.
- Home asks what the person wants and offers five ways in. Explore is for looking through everything with filters. Home shows a few, Explore shows all.
- People tell Genie what they want in their own words, by typing or speaking. The "living sentence" of Prototype B is not used.
- A new visitor sees an empty conversation, an empty cart and no history. Nothing is invented to fill a page. "Your usual" needs a delivered order.
- Limits are shown once, in one line under the page title. The saved budget is not repeated when nothing in the order depends on it.
- Every number, name and tool call on screen comes from the server. Anything simulated says so.

## Tokens

Values live in [tokens.css](../web/src/styles/tokens.css), everything else in [app.css](../web/src/styles/app.css), in nine numbered parts.

| Name | Value | Use |
|---|---|---|
| Peacock | #06474A, #0D5E61 | Hero, selected states, footer |
| Ivory | #FBF6E9 | The page itself |
| White | #FFFFFF | Food, kitchens, panels, composer |
| Mint | #D9EDE6 | Comparison, the receipt, "Why this fits" |
| Mist | #EEF5F1 | Quiet areas on white |
| Sun | #F6C453 | Light and marks such as "Lowest price", never an action |
| Ink, soft | #122B2D, #475F61 | Text, secondary text |
| Line, field | #DCDFD0, #6F8887 | Dividers, input borders |
| Rani | #BD1657, #950F43 | Actions only: add, check, place, links |
| Good | #0A7A3B | A limit that is met |

Yrsa sets headings and dish names. Albert Sans sets everything else. Both are served from this site. Controls are at least 44px high on touch screens. Reduced motion is respected.

## Surfaces and actions

- A section has its own ground: peacock, ivory or mint. White cards lie on it with one soft shadow. A stronger shadow means that something floats.
- The order and Genie take no space beside the food until someone opens them. The bag, the "View order" bar and "Ask Genie" open one panel, Esc closes it and focus goes back. Below 1181px the order is a sheet and Genie is a page.
- Quick add appears on hover and on keyboard focus, and always on touch. A food with several versions opens a choice first. Pointing never adds.
- A price reads bold, time has a clock, a rating has a gold star, diet has the Indian square mark, in that order everywhere.
- A refusal never ends the way. Another kitchen or a passed limit shows what would change, a way to replace, and "Keep my order". Nothing changes until one is pressed.
- One solid rani button per view. Peacock is the second level, an outline the third. While Genie waits for an approval, the order beside it points to that approval and offers no checkout of its own.
- Icons are one 24px line set in `ui.tsx`. Spice is always five chillies with a text label for screen readers.

## Limits in words

| Said | Stored | Shown |
|---|---|---|
| "under ₹300" | 299.99 | Under ₹300 |
| "within ₹300", "300 tak" | 300 | Up to ₹300 |
| A real ₹43.01 | 43.01 | ₹43.01 |

Only a limit that ends in 99 paise is shown as "under" the next rupee, which is the same rule in other words. Amounts are never rounded, and enforcement is unchanged. The saved limit, the limit of one order and the limit of one dish have different labels. A new visitor is told that ₹500 is the starting limit and can change it there or in the profile. The field is plain text, because a number field turned 500 into 500.01 with one turn of the mouse wheel.

## Genie

- The mark is the logo's arch with a bowl. Its steam moves only while Genie works or the microphone hears speech.
- The person's words are a peacock bubble on the right. Genie answers on the page beside its mark.
- While it works, the list shows the server's tool events with their real duration. Afterwards "What Genie did" keeps the same records with plain words and exact arguments. A refused call is shown as refused.
- "Looking for" is read from the last search. "Only food that fits" comes from the limits API. Limits said in chat can be removed in one press, with undo.
- The panel beside the food uses its own small layout and links to the full page.
- "Why this fits" answers the request: the limit that was said, the spice, the time, what is not listed. It repeats nothing the card already shows, and says "joint" when two dishes are equal.
- Listed allergens are always visible on what Genie offers.
- When Genie asks one dish or whole order, or new kitchen or not, the answers are buttons (`asks` in the reply).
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
| The food in a window lifts | The pointer is on that cuisine |

Prices never count up or down. No reply waits for an animation. Reduced motion turns all of it off.

Left out on purpose: section fade-ins while scrolling, page transitions, parallax, gradients, glass and confetti.

## Pages

| # | Page | Address | Way in |
|---|---|---|---|
| 1 | Home | `/` | Logo, Home |
| 2 | Discovery and search | `/explore` | Explore, search box |
| 3 | Cuisine | `/explore?cuisine=` | Home cuisines, filters |
| 4 | Restaurant and menu | `/restaurant/:id` | Any kitchen name |
| 5 | Same dish, different kitchens | `/dish/:slug`, cards on home | Any dish |
| 6 | Genie | `/genie` | Navigation, home composer |
| 7 | Live cart | Panel that opens beside the food, sheet on phones | Bag, "View order" |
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

`npm run test:e2e` checks every page for overflow, broken images and WCAG 2.2 A and AA rules (axe) at 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920px and at 1280px with 200% zoom, plus dialogs, focus return and ordering by keyboard. `refinement.spec.ts` checks that sticky bars never cover a focused action, layout shift on home below 0.1, equal field and button widths, reduced motion and that the microphone bars follow a real signal. `redesign.spec.ts` checks that nothing leaves Genie's panel at 1181 to 1920px, quick add by pointer, keyboard and touch, the version choice, how limits are shown, and that refusals change nothing. Automated rules find only part of accessibility problems. Not checked yet: screen readers, Safari, Firefox and real phones.

Photos and fonts are credited at `/credits.html`.
