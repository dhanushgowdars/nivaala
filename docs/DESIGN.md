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

## Kitchen signs

The data has no logos, so every kitchen gets a drawn sign (`sign.tsx`): initials, the number in its name, one of 12 colour pairs and one of 5 awnings, always worked out from its ID. In the real data no two kitchens of a city share colours and awning. The same sign stands beside the name wherever a kitchen is named, and the kitchen's page shows it as a shop front. The footer says that Nivaala drew them and that they are not logos. A kitchen's rating always says "kitchen", a dish's rating does not.

A kitchen is shown by its front and a dish by its photo (P7.3C). Kitchen cards on Home, in Explore and in search carry the same shop front, wall colour and pavement as the kitchen's page. Half of the fronts have the door on the left. Under it: name, kitchen rating, cuisine, travel time, how many dishes fit, the lowest price, and one dish to try with a photo of 48 px. The awning unrolls on the kitchen's page only. On hover the food in the window lifts, and nothing changes its size.

## Surfaces and actions

- A section has its own ground: peacock, ivory or mint. White cards lie on it with one soft shadow. A stronger shadow means that something floats.
- The order and Genie take no space beside the food until someone opens them. The bag, the "View order" bar and "Ask Genie" open one panel, Esc closes it and focus goes back. Below 1181px the order is a sheet and Genie is a page.
- Quick add appears on hover and on keyboard focus, and always on touch. A food with several versions opens a choice first. Pointing never adds.
- Versions are grouped by kitchen, in the choice window and on the dish page. Versions with the same name say what sets them apart, from real fields only. Marks are few: best match, lowest price, fastest, highest rated.
- The comparison on home keeps the chosen dish in the address, so its links open that dish and going back keeps it.
- A cuisine with nothing to order has its shutter down, says why, and its page offers the cuisines that are cooking.
- Checkout reads kitchen, dishes, checked limits, delivery, receipt. The check repeats the server's verdict for each limit, marks what was never set as not checked, and says that "not listed" is no promise.
- What lifts under the pointer keeps its old edge as part of it, or it would jump up and down.
- A price reads bold, time has a clock, a rating has a gold star, diet has the Indian square mark, in that order everywhere.
- A refusal never ends the way. A passed limit shows what would change. Another kitchen shows both orders side by side, with "Keep my order" focused, so a repeated Enter keeps it. Replacing is one change on the server, or none, and can be undone. Placed orders are never touched.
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
- While it works, the list shows the server's tool events with their real duration. Afterwards "What Genie did" keeps the same records with plain words and exact arguments. Above them it tells apart who did what: the AI model with its number of requests or that none was used, the MCP calls, what code checked, and meals put together by calculation (8E.3A). A line stands there only when the server recorded it, and nothing about reasoning is shown.
- What was checked and the question stand below the meals they are about. `/tour` holds five steps for somebody in a hurry, whose buttons only send their words to Genie (8E.3A). A refused call is shown as refused.
- "Looking for" is read from the last search. "Only food that fits" comes from the limits API. Limits said in chat can be removed in one press, with undo.
- The panel beside the food uses its own small layout and links to the full page.
- "Why this fits" answers the request: the limit that was said, the spice, the time, what is not listed. It repeats nothing the card already shows, and says "joint" when two dishes are equal.
- Listed allergens are always visible on what Genie offers.
- When Genie asks one dish or whole order, or new kitchen or not, the answers are buttons (`asks` in the reply).
- Starting ideas are built from the hour, open kitchens, limits, cart, last delivered order and dishes just seen (`prompts.ts`). No AI writes them. They change only when "Show other ideas" is pressed.
- Replies show three dishes, then "Show more". A cart change shows one bill with the limit. Finished orders shrink to a line.
- What starts on Home is a new conversation. A conversation is deleted behind three dots and only after a question that names it (D-07, D-08).
- What is offered in place of a dish says "Replace 1" on its card and never "Add". Only the newest offer can be pressed (D-11).
- The weather card on Home names up to three dishes for the moment and has one button in every weather, also when it is unknown (D-09).
- The weather is one quiet line under the ideas on Home and on Genie's first page, with source, licence and time. It is missing when unknown. In an answer it is a sentence, and only when it counted (8E.3).
- A whole meal is one card: kitchen, dishes with price and allergens, total, what is left, why it fits, and one button for all of it. Replace and Remove stand at each dish, and only in the newest answer (8E.2).
- English and Hinglish each have their own voice, and the city never decides it (8E.1B).
- Spoken replies choose a voice by name, an Indian English woman's voice first where the device has one. The profile lets a person choose, hear and keep another. A voice missing on a device falls back and says so (`speech.ts`).
- The microphone window names its state: starting, listening, hearing you, working out the words, and "Is this right?". The words then stand in a field and can be changed. Doubtful words say so. After listening the heading has the focus, so a second press sends nothing.
- While a reply is read out, the message bar has a button that stops it. Opening the microphone or sending a message stops it too.
- Why the time of day counted stands above the list, below the sentence about past orders.
- The opening sentence of a list uses the first dish's name, price and time. The page writes it, the model does not.
- An approval disappears as soon as the order changes or its time ends.

## Motion

CSS and browser APIs only, no motion library. Times and curves are tokens. The earlier single curve finished most of its movement in the first third, so 200 ms looked instant, and windows closed with no movement at all.

| Token | Time | Use |
|---|---|---|
| press | 140 ms | Buttons |
| hover | 300 ms | Card lift, colours |
| zoom, art | 450, 480 ms | Food photo, kitchen window with depth |
| tab, swap | 360, 400 ms | The one marker that glides, comparison cards |
| open, shut | 360, 240 ms | Dialogs and notices |
| drawer | 420 ms in, 240 ms out | Order and Genie beside the food, sheets on phones |
| done, state | 460, 400 ms | Added to the order, totals and checkout |
| track | 700 ms | Tracking line and drawings |

`--out` answers a person, `--glide` moves something from place to place, `--spring` overshoots once by 4%. A closed window gives the page back at once, only its picture stays for 240 ms. Only transform and opacity move, except the marker's width and the small budget bar.


| Moves | Because |
|---|---|
| Add becomes the counter, the number rolls, the bag count bumps, a new line tints | The order changed |
| One marker glides to the chosen tab, filter results dim then return | A choice was made |
| Tool step, steam, answer cards | A real event arrived |
| Receipt unrolls, tick draws, tracking line fills | Preview, confirmation and status from the server |
| Microphone bars | Measured loudness. Without access, and on phones where speech recognition needs the microphone alone, there are no bars |
| A window leans back and its food comes forward, steam rises once | The pointer is on that cuisine |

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
| 16 | Start a group order | `/group/new` | Orders, a kitchen, a meal by Genie, "order with friends" in the chat |
| 17 | A group | `/group/:id` | Orders, after joining. For the host the plan first: one card with the best plan, the others as lines with their difference to it. Own food with the own suggestion, food for everyone and Genie's ideas are one section, the menu another. The whole table and who is done beside it, below it on phones |
| 18 | An invitation | `/join` | The host's link. Says before joining what everybody, only the host and nobody sees |
| 19 | Meal planner | `/planner` | Navigation, a card on Home |
| 20 | Group orders | `/groups` | Navigation, a card on Home |
| 21 | A plan of several kitchens, and the check of one or of all that are left | `/plans/:id`, `/plans/:id/check/:part`, `/plans/:id/check/all` | "Order plan" in Genie, the planner, Orders |
| 22 | The host's check of a group | `/group/:id/check` | Final review |

Since 9D: a list of past orders gives each a place in the list, which is not its number, and the two times that are recorded. A plan that is not finished stands above everything else in Orders and in the planner. On a desktop the receipt and the delivery share the right column of a checkout and stay in view. A check that was not set is grey and says so.

Navigation since 9B: Home, Explore, Meal Planner, Group Orders, Genie, Orders. A group has the sections People, My food, Menu, Genie's plans, Final review and Chat. The Meal Planner has two ways: Suggested meals and Choose my own dishes, and every suggestion can be customized in the second. An amount says what it is of: Item total, Order total, Kitchen subtotal, Combined total. What cards show is not written above them again.

**An answer of Genie (9B.2).** One heading, which is its first sentence. Then at most two sentences to a paragraph, amounts and names in bold. Then the cards, then small notes, then one question and the buttons. A comparison table comes before several meals or plans. "Recommended", "Lowest total" and "Arrives soonest" stand only on complete meals and only when true. "Arrives soonest" needs five minutes. The parts are in `web/src/replyview.tsx`, `planview.tsx` (shared with the planner) and `rich.tsx`. Listen, pause, start again and stop stand beside the heading. An answer from another city has the same cards without links or buttons.

## Finding, returning and claims (P7.2C)

**Search.** Suggestions appear while typing, dishes and kitchens in separate groups, without a model. On Explore the results follow the words. Emptying the field ends the search at once and keeps the filters. The Genie box on Home says that it is an AI assistant, so the two are not confused.

**Empty results** say which is true: nothing has the name, a chosen filter hides it, the person's own limit hides it, or it is closed. A filter gets a "Remove" button. A diet, an allergy or a budget never does.

**The way back.** A page opened from another says where its link leads: "Back to Home", "Explore", "results", "restaurant" or "Genie". It returns to the same search, filters and height, also when the lists have to be read again. Without such a page it says "All dishes". The last 60 pages of the tab are remembered, as addresses inside the site only.

**Filters.** Spice is in words, from "Not spicy" (0) to "Extra spicy" (4 and 5). It says nothing about sweetness: savoury dishes have spice 0 too. Sweets are found by cuisine. The rating filter says "Kitchen rated", because dishes have their own rating.

**What a check may claim.** A tick only for something the server checked and passed. No diet or no allergens chosen is shown as "not set", without a tick. Allergens the kitchen lists are always shown. None listed is "not a promise that there are none".

**Times.** "Estimated" is cooking plus travel, from the city centre because the site has no exact location. It stays with the order as it was. The simulation plays every step in about 90 seconds, and checkout, tracking and history say so.

**Addresses.** An address that names another city is asked about before an account, an address or an order is saved. "MG Road", "Mumbai Highway" and the like are not questioned. Moving to another city asks for a new street and never moves an order.

## Writing

Plain verbs and sentence case. Say what happened and what to do next. "No peanuts listed" is allowed, "safe" and "peanut-free" are not, because Nivaala cannot check for traces. Dataset descriptions are never shown, some contain injected instructions.

## Checks

`npm run test:e2e` checks every page for overflow, broken images and WCAG 2.2 A and AA rules (axe) at 320, 360, 375, 390, 430, 768, 1024, 1280, 1440 and 1920px and at 1280px with 200% zoom, plus dialogs, focus return and ordering by keyboard. `refinement.spec.ts` checks that sticky bars never cover a focused action, layout shift on home below 0.1, equal field and button widths, reduced motion and that the microphone bars follow a real signal. `redesign.spec.ts` checks that nothing leaves Genie's panel at 1181 to 1920px, quick add by pointer, keyboard and touch, the version choice, how limits are shown, and that refusals change nothing. `final.spec.ts` checks every comparison tab, signs, the version choice, replacing, the checked limits, Genie's ideas, voices and closing dialogs. `discovery.spec.ts` checks search, late answers, empty results, the way back with slow lists, addresses, estimates and what a check claims. `E2E_BROWSER=firefox` or `webkit` runs everything there. `E2E_PORT` and another database allow a second run beside the first, which needs about 8 GB of free memory. Automated rules find only part of accessibility problems. Not checked yet: screen readers, a real Safari and real phones.

Photos and fonts are credited at `/credits.html`.
