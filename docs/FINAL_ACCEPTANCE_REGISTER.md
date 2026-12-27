# Final acceptance register

One place for every requirement, defect, owner finding and accepted limit. [ROADMAP](ROADMAP.md) stays the feature tracker and holds the evidence of the earlier phases. This register says what is true of each item now.

**Status words.** `open` · `partial` (part of it works, the rest is named) · `built` (code exists, not verified) · `local` (verified on this computer by a named test or a named look in the browser) · `model` (seen with the real model) · `live` (seen in production) · `deferred` (left out on purpose, with the reason). A later phase never closes an item by itself.

**Severity.** S1 blocks the release (wrong order, wrong money, broken authorization, false statement) · S2 a main task fails or misleads · S3 awkward or hard to find.

## Part 1: owner findings of 26 December 2026 (Phase 9B)

Registered before the work began, on `44224cb`. Origin of all: the owner's manual test and prompt 9B. Causes marked "seen" were read from the owner's own local conversation.

### Recommendations (prompt sections 2, 5)

| ID | Finding | Sev | Cause | Status | Evidence, remaining |
|---|---|---|---|---|---|
| R-01 | "biryani and dessert from two different kitchens under ₹600" in Mumbai gives only biryani and no reason | S1 | Seen: no kitchen in Mumbai sells a dessert, and the reply never says so | local | No kitchen in Mumbai sells a dessert, and in no city are biryani and a dessert both sold. The reply says so and offers a labelled alternative. `tests/owner-review.test.mjs` |
| R-02 | Several kitchens were asked for, one is recommended | S2 | `better()` in `plan.ts` prefers fewer kitchens even when several were asked for | local | `compare()` puts several kitchens first when they were asked for. `tests/owner-review.test.mjs` |
| R-03 | A feasible plan can be missed | S2 | Only four kitchens for a need are read, chosen by rating and not by price | local | `readCity()` reads every dish of the city, and the best few kitchens for each need are combined. `tests/owner-review.test.mjs` |
| R-04 | No complete plan: say which part fails, why, and offer something real | S2 | Only "without dessert" is said | local | `findings()` names the part and the reason: not sold, closed, diet, allergen, price or time. `tests/owner-review.test.mjs` |
| R-05 | Verified in all six cities, English and Hinglish, on the real catalogue | S2 | | local | Both languages, six cities. `tests/owner-review.test.mjs` |
| R-06 | "Lunch, 200 tak" in Mumbai gives Pani Puri | S1 | Seen: the 30 minutes of the message before were still applied, then the search was widened to snacks | local | An earlier hurry no longer limits a new meal, and snacks are never a lunch. `tests/owner-review.test.mjs` |
| R-07 | Dinner for two gives two identical mains in every offer | S2 | A pair of mains is built but loses to the same dish twice | local | One offer has two different mains. `tests/owner-review.test.mjs` |
| R-08 | Mains, light meals, breakfast, snacks, street food, starters, sides, desserts and drinks are told apart, everywhere alike | S2 | One table exists (`taxonomy.ts`), and not every surface uses it | local | Starters and plain rice are no meal by themselves. Every surface reads `taxonomy.ts`. `tests/owner-review.test.mjs` |
| R-09 | Surprise me, then "cheaper", gives nothing | S2 | Seen: it looks below the cheapest dish shown, and there is none | local | The cheapest is named and stays on screen. `tests/owner-review.test.mjs` |
| R-10 | Components can be replaced and counted, cheaper and faster compared, serving sizes never invented | S2 | | local | Meals are replaced, removed, scaled and compared by code (8E); a kitchen of a plan is edited on its page (9B-B). `tests/meals.test.mjs`, `plan.spec.ts`, `mealplans.spec.ts`. Menus list no portions, and Genie says so |

### Several kitchens as orders (3)

| ID | Finding | Sev | Status | Evidence, remaining |
|---|---|---|---|---|
| M-01 | A plan of several kitchens can be chosen, edited, reviewed and ordered in one place | S1 | local | Page `/plans/:id`, made by "Order plan N" in Genie. `tests/mealplans.test.mjs`, `web/e2e/mealplans.spec.ts` |
| M-02 | The plan is kept for its owner through navigation, reload and attempts, and nobody else reads it | S1 | local | Tables `meal_plans`, `meal_plan_parts` (0013), one owner. `tests/mealplans.test.mjs`: other people get 404 on every route |
| M-03 | Each order is checked again on the server and approved on its own | S1 | local | Every kitchen goes through the same checkout as a cart, with its own question in `source_approvals`. `tests/mealplans.test.mjs` |
| M-04 | Splitting never gets round the budget or the second approval above ₹2,000 | S1 | local | Ordered plus remaining stays within the plan's amount and the saved budget. Above ₹2,000 for the order or the whole plan each order asks twice. `tests/mealplans.test.mjs` |
| M-05 | No duplicate order, also from two tabs or a repeated request | S1 | local | Unique `orders.plan_part_id`. `tests/mealplans.test.mjs` (five at once, two tabs), `web/e2e/mealplans.spec.ts` |
| M-06 | One order placed and one failed is said honestly, with a safe way on | S1 | local | The failed kitchen says why and can be changed, left out or tried again. `tests/mealplans.test.mjs` |
| M-07 | The personal cart is never touched by a plan | S1 | local | `tests/mealplans.test.mjs`, `web/e2e/mealplans.spec.ts`: cart version and food unchanged |
| M-08 | All orders of a plan are tracked and reopened together, with what was really spent | S2 | local | Sums come from the orders, and a cancelled one gives its money back. Listed under Orders. `tests/mealplans.test.mjs`, `web/e2e/mealplans.spec.ts` |

### Conversation (4, 6, 7)

| ID | Finding | Sev | Cause | Status | Evidence, remaining |
|---|---|---|---|---|---|
| C-01 | "Order Chaat Darbar 92 combination of 456" makes new plans instead of taking the one shown | S1 | Seen: "combination" is read as a request for a meal, before the offer is looked at | local | `refer.ts` finds the offer before a new plan is made. `tests/owner-review.test.mjs` |
| C-02 | People, price of the plan and number in a kitchen's name are never taken for each other | S1 | | local | Every number is matched against the offers first. `tests/owner-review.test.mjs` |
| C-03 | An offer is found by number, place, kitchen, price or description, with small spelling differences and in Hinglish. Several matches are asked about | S2 | | local | Kitchen, price, place, dish, spelling and Hinglish. `tests/owner-review.test.mjs` |
| C-04 | A plan keeps its own budget | S1 | Seen: ₹300 of a later search was applied to a plan made for ₹600, and "₹-156 left" was shown | local | An offer keeps its own amount. `tests/owner-review.test.mjs` |
| C-05 | Smart Repeat refuses a ₹395 order because of "₹299.99" of an earlier search | S1 | Seen: `planned()` takes the search amount as a limit of the order | local | An amount for looking around is not a limit of the repeat. `tests/owner-review.test.mjs` |
| C-06 | The reply says which limit is meant, in plain words, and offers food that fits | S2 | | local | Names the limit, offers a real cheaper dish and Review budget. `tests/owner-review.test.mjs` |
| C-07 | Smart Repeat is easy to find on Home, in Genie and at past orders | S2 | | local | A card on Home and in Genie names the last delivered order; Repeat stays at each past order. `web/src/features.tsx`, `web/e2e/smart.spec.ts` |
| C-08 | Typing moves the conversation | S2 | | local | The browser scrolled for the padding under the box. `web/e2e/owner.spec.ts` |
| C-09 | New replies are followed only near the end, with a way to jump to the latest, and the place is kept on return | S2 | | local | Latest message button, and the place is kept. `tests/owner-review.test.mjs` |
| C-10 | Wording: no raw marks, no repeats, "Together" only for several orders, claims with their scope | S3 | | local | Cause of the repeats: the plan was written out above its own cards. Cards now replace it, amounts are named Item total, Order total, Kitchen subtotal or Combined total. `web/e2e/orders.spec.ts` |
| C-11 | Plans side by side on a desktop and stacked on a phone, kitchens told apart | S3 | | local | Two kitchens beside each other from desktop width, one column on a phone. Positions measured in `web/e2e/orders.spec.ts` |

### Finding features (8)

| ID | Finding | Sev | Status | Evidence, remaining |
|---|---|---|---|---|
| N-01 | Navigation: Home, Explore, Meal Planner, Group Orders, Genie, Orders | S2 | local | Six entries on top and in the bar of a phone. `web/e2e/workspace.spec.ts` |
| N-02 | Meal Planner page that works, for one and several kitchens | S2 | local | Page `/planner`, `POST /api/plans/find` on the planner of Genie. `tests/planner.test.mjs` (six cities, real catalogue), `web/e2e/workspace.spec.ts` |
| N-03 | Group Orders page: create, join, resume, reopen | S2 | local | Page `/groups`. `web/e2e/workspace.spec.ts`, `web/e2e/groups.spec.ts` |
| N-04 | Home cards and Genie actions for the six features | S2 | local | Six cards on Home, five in an empty conversation, each a working page or question. `web/e2e/workspace.spec.ts` |

### Groups (9, 10, 11)

| ID | Finding | Sev | Cause | Status | Evidence, remaining |
|---|---|---|---|---|---|
| G-01 | The group page is sparse and confusing | S2 | | local | Sections People, My food, Menu (apart since D-01), Genie’s plans, Final review, the next step in words, and the total always in reach. `web/e2e/groups.spec.ts` |
| G-02 | Everybody's dishes, quantities, prices and shares are shown, private limits are not | S1 | | local | A bill for each person. `web/e2e/groups.spec.ts` checks that no limit, diet or suggestion of another person is in the page or the answer |
| G-03 | The host's own limit caps the whole group | S1 | `assess()` takes the smallest of the host's saved budget, the host's order limit and the group's budget | local | The group's own limit counts, not the host's amount for one of their orders. `tests/groups.test.mjs` |
| G-04 | A group limit above the saved budget needs the host's explicit yes, for this group only | S1 | | local | `group_orders.authorized_paise`, set by the host on the site only. The profile stays as it is. `tests/groups.test.mjs`, `web/e2e/groups.spec.ts` |
| G-05 | Group checkout needs an empty personal cart | S1 | The group is copied into the host's cart | local | A locked group is ordered from itself, at `/group/:id/checkout`. `tests/groups.test.mjs`, `web/e2e/groups.spec.ts` |
| G-06 | "Use this plan" seems to do nothing | S2 | | local | With food in front of everybody a plan had nobody to suggest anything to, and said nothing. Now it says so and offers no button. `web/e2e/groups.spec.ts` |
| G-07 | Suggestions are easy to see, and their states are told | S2 | | local | Own suggestion on top of every section, and who still has to answer. `web/e2e/groups.spec.ts` |
| G-08 | Three people in three separate browsers | S2 | | local | Three separate browser contexts. `web/e2e/groups.spec.ts` |
| G-09 | Group chat for members and guests, safe and rate limited | S3 | | local | Migration 0014, `server/groups/chat.ts`: members and guests only, 500 characters, 12 a minute, the newest 200 kept, plain text. Never sent to a model. `tests/groupchat.test.mjs` 11, `groups.spec.ts` with two browsers |

### Orders, receipts, voice, look (12, 13)

| ID | Finding | Sev | Cause | Status | Evidence, remaining |
|---|---|---|---|---|---|
| O-01 | Past orders cannot be opened again easily | S2 | | local | Track order and View details on every order, cancelled too; orders beyond fifty on request. `web/e2e/orders.spec.ts` |
| O-02 | Details of every order: versions, prices, kitchen, city, history, group shares, orders of the same plan | S2 | | local | Unit price, history of a cancelled order, number, city, group size and place in a plan. `web/e2e/orders.spec.ts` |
| O-03 | Empty "Safety receipt" heading on a new group order | S2 | | local | Cause: a closed `<details>` with nothing but its title. The title now has its result under it, cancelled and older orders included. `web/e2e/orders.spec.ts` |
| O-04 | Versions are shown alike everywhere, and none is invented | S3 | | local | The word "Standard" was invented by the page. A dish without a version in its name is a "Regular listing". `refinement.spec.ts` |
| V-01 | Read aloud: play, pause, resume, stop, replay, mute, with the state shown | S3 | | local | Pause, resume, start again, stop, and Listen under each reply. Ends with the page and before the microphone. `voice.spec.ts` with a stand-in for the voices; how a real device sounds is for the owner to hear |
| V-02 | Weather on Home: clear, attractive, honest when it is missing | S3 | | local | Card on Home with temperature, condition, city, effect and a question for Genie; says so when there is no report. `weather.spec.ts` |
| V-03 | Provider and licence text in a credits area | S3 | | local | Licence and changes in `/credits.html#weather`. The link to the provider stays beside its data, because the provider asks for it. `weather.spec.ts` |
| V-04 | Picture for Thali, spacing, empty columns, labels | S3 | | local | Thali has a drawing and a colour. Plan and order cards respaced. `web/e2e/orders.spec.ts` |
| V-05 | A Mysuru address with Mumbai as the city | S1 | | local | Cause: the address was once confirmed as being in Mumbai, and nothing showed that afterwards. The header, the place form and checkout keep saying it, with a way to change it. No address is looked up. `web/e2e/orders.spec.ts` |

### Pilot and release (14, 16)

| ID | Item | Status | Evidence, remaining |
|---|---|---|---|
| P-01 | Runner with a hard limit of 20 attempts, repeats included | local | `targeted.mjs --plan p9b`. With every request failing it stopped at exactly 20. Rehearsed with a stand-in only, never with a real model |
| P-02 | `plan_food` cannot change a cart or approve | local | Four kinds with invented fields leave cart, orders, approvals, plans and profile as they were. `tests/intent.test.mjs` |
| P-03 | Eight MCP tools, unchanged | local | `server/mcp` is unchanged since `44224cb`. The names and schemas are checked in `tests/mcp.mjs` |
| P-04 | No request to Groq, nothing on Neon, no merge, no deployment | local | Every model answer of 9B was scripted. Nothing on Neon, no merge, no deployment |
| P-05 | Migrations 0009 to 0012 and the new ones listed for the release | local | [RELEASE](RELEASE.md#the-next-release-migrations-0009-to-0015): 0009 to 0014 with what each changes. Not on Neon and not tried on a copy of production |

## Part 1b: the owner's second review (Phase 9B.2)

On `b6e34e6`. Origin: prompt 9B.2. Everything is checked with the official catalogue or the test catalogue and a scripted model, never with a real one. No migration, no MCP tool, the dataset unchanged.

| ID | Finding | Sev | Correction | Status | Evidence, remaining |
|---|---|---|---|---|---|
| P-01 | Mumbai, lunch for two with North and South Indian and a dessert: sides and one main stand in for a meal | S1 | One main dish for each person. A side, starter or dessert is never one. Every part that was asked for is a need of its own | local | `tests/planner.test.mjs`. Mumbai sells no North Indian main dish and no dessert, so no plan is complete there and the page says exactly that |
| P-02 | A missing part is replaced without a word, or explained wrongly ("the city lacks it") | S1 | Nothing is put in its place on the planner. The reason is looked up first: not sold, closed, diet, allergen, spice, price, time, or not a main dish | local | `tests/planner.test.mjs`, `tests/owner-review.test.mjs`. In the chat a side dish may be offered for a missing dessert, and is called that |
| P-03 | A kitchen's cuisine is taken for the dish's | S2 | Read from the dish (`isOf` in `taxonomy.ts`) | local | `tests/planner.test.mjs`, six cities |
| P-04 | Two cuisines: either or both is unclear | S2 | The form asks, and "or" and "and" are read in the chat | local | `tests/planner.test.mjs` |
| P-05 | Pune, one kitchen and several do not compare fairly | S2 | Only complete plans are compared, with real differences in rupees and minutes | local | `tests/planner.test.mjs`. ₹900 with a dessert: ₹874 in 34 min or ₹568 in 42 min on the catalogue |
| P-06 | No way on when nothing is complete | S2 | Buttons for one change each, tried before they are shown. None is made without a press, and none raises a saved limit | local | `tests/planner.test.mjs` |
| P-07 | The planner page: hidden choices, a list in a scroll box, unclear words | S2 | One form with everything visible, "Find meals" always in reach, the request in one line above the results, complete and incomplete apart, a comparison, a card for each plan | local | `web/e2e/workspace.spec.ts`, axe, seen at 1440 and 390 px |
| P-08 | The recommended card slid over the others while scrolling | S2 | Found on the way: its class was that of the page header. Renamed | local | `web/e2e/polish.spec.ts` |
| P-09 | A group begins with a list of kitchen names | S2 | Food first: search a dish, a kind of food or a kitchen, see dishes and prices, read the menu, then choose. Nothing is chosen for the host | local | `web/e2e/groups.spec.ts`. The menu shows what fits the host. A friend may see more or less |
| P-10 | Genie's answers read like a log | S2 | One heading, short paragraphs, bold amounts and names, notes small below, one question at the end. Meals, plans, repeats, orders and receipts are drawn from data | local | `web/e2e/polish.spec.ts`, `tests/web-logic.test.mjs`, every type seen on desktop, most on a phone. Free text of a real model has the same frame, but its own words are not measured |
| P-11 | "I counted one main", "Status PLACED", "within ₹599.99" | S3 | Said as a person would, in both languages | local | `tests/conversation.test.mjs`, `tests/plan.test.mjs` |
| P-12 | After a move the old answers are a bare list | S2 | The same cards with photos and prices of that moment, no link and no button in them, and "Find similar meals in" the present city, which sends the last whole request again | local | `web/e2e/polish.spec.ts`, `web/e2e/intelligence.spec.ts`. An answer that recorded no dishes shows its text only |
| P-13 | The voice controls are at the end of an answer | S2 | Beside its heading. Out of sight while it reads, the same small controls stand above the message box | local | `web/e2e/voice.spec.ts`. Real voices by hand |
| P-14 | A receipt is closed, and that of a group shows only a budget and prices | S1 | Open. The code had checked every person's diet, allergens and limit and did not write that down. New group orders record that it was held, never for whom or what. Every new order also records whose it is | local | `tests/groups.test.mjs`, `tests/mealplans.test.mjs`, `tests/smart.test.mjs`, `web/e2e/orders.spec.ts`. Older receipts say "Not written down in this older record" |

## Part 1c: the owner's third review (Phase 9C)

On `217a618`. Origin: prompt 9C. Checked with the official catalogue in six cities with no AI provider, and with a scripted stand-in. **No genuine model was called**, so nothing here says how one performs. No migration, eight MCP tools as before, nothing deployed.

| ID | Finding | Sev | Cause | Correction | Status | Evidence, remaining |
|---|---|---|---|---|---|---|
| T-01 | "Sweet dish under ₹300" gives Butter Chicken, "Bhai kuch theeka order kar" is searched as a dish | S1 | Two causes. The review site's scripted stand-in sends the whole sentence as a dish. The application then trusted any proposed dish and filled the gap with popular food of any kind, which a real model would have met too | A sentence is read into foods, wishes, limits and refusals, with words taken from the menus. A model's proposal is checked against that | local | `tests/interpret.test.mjs`, [language evaluation](EVALUATION.md#reading-requests-without-a-model-9c). Unusual images ("a hug in a bowl") are still mostly asked about or missed |
| T-02 | Gulab Jamun offered in place of biryani | S1 | Ranking came before relevance | Alternatives come from the same kind of food. Without one Genie says so and asks | local | Same. Unrelated answers fell from 118 to 15 of 462 on the held-out part |
| T-03 | "Cheaper", "milder", "faster" look at the wrong dish, old wishes stay with a new subject | S2 | The reference was the first of the last search | The reference is the dish that is named, chosen or shown. A new subject drops the wishes of the old one | local | `tests/six-cities.test.mjs`, evaluation. Two wordings of 34 still miss in validation |
| T-04 | An amount in words was not a limit: "two fifty tops" | S1 | Found by the held-out part, 7 dishes above the amount in 3 cities | Prices said without "hundred" are read, times are not taken for prices | local | `tests/hinglish-order.test.mjs`. 0 safety violations after it |
| T-05 | Budget arrows move by ₹0.01, saved maximum and meal budget look the same | S2 | A number field with paise | Typed, or moved by ₹10 and ₹100, counted in paise. Stops at the saved maximum and says so. Each amount says what it is | local | `web/e2e/corrections.spec.ts` |
| T-06 | After the first kitchen the way to the next is hidden | S2 | One line of text | What is ordered, what waits, the sums and "Continue to …" beside the order, in Orders and in the planner | local | `web/e2e/mealplans.spec.ts`, six cities |
| T-07 | Orders are placed without a street | S1 | Nothing asked for one | The server refuses a site order without a usable address: own cart, Genie, group, plan. The page asks first. Usable means more than a city name. **Whether the address exists is not checked** | local | `tests/release.test.mjs`, `web/e2e/corrections.spec.ts`. Evaluation users and connected assistants send no street, as the contract has it |
| T-08 | Order details leave a large empty column | S3 | Layout | Two columns, thumbnails, stacked on a phone | local | `web/e2e/corrections.spec.ts`, seen at 1440 and 390 px |
| T-09 | Profile is uneven | S3 | Layout | A grid, all settings kept, plus "Show technical details" | local | Seen at 1440 px, axe at ten widths |
| T-10 | The greeting is small | S3 | Style | Larger, the name in colour | local | Seen |
| T-11 | The weather leads to nothing | S2 | Only a line | A button on Home in every weather, reasons in Genie and the planner | local | Six cities, with made-up weather. Real weather: 8E.3 |
| T-12 | "Healthy" shows no kitchen | S2 | True for Bengaluru and Pune: no menu there has such a dish. Elsewhere the filter looked at the kitchen's label | Filters count kitchens by dishes the person can eat. Where there are none that is said, and lighter dishes are offered | local | `tests/six-cities.test.mjs` counts them against the dataset |
| T-13 | Group history is a plain list | S3 | Layout | Numbered rows, newest first, active and earlier apart | local | `web/e2e/corrections.spec.ts` |
| T-14 | The menu of a group is one long column | S3 | Layout | Two columns beside the summary, one on a phone | local | Seen |
| T-15 | The wheel stands still over the chat | S2 | `overscroll-behavior: contain` also held the wheel when there was nothing to scroll | Removed. The message box is part of the panel and in view | local | `web/e2e/corrections.spec.ts` turns the wheel |
| T-16 | "Everybody is ready" although the host chose nothing | S1 | Only friends were counted | Friends and host are told apart everywhere | local | `web/e2e/corrections.spec.ts`, six cities |
| T-17 | Own and shared limit look the same | S2 | One text | "Left for you" and "Left in the group", and the reason on a blocked dish | local | Both limits refuse by themselves in six cities |
| T-18 | The ₹970 receipt seems approved twice | S2 | The record holds **one** approval. "Approved" stood as the heading and again in the sentence | "Approval: given once", or twice with both times. No stored record was changed | local | Read in the owner's database, `web/e2e/corrections.spec.ts`, 1 and 2 approvals in six cities |
| T-19 | A second footer, content cut under the bar | none | Not a defect: a picture of a whole page repeats what is fixed to the window in the middle | No change of code | local | `web/e2e/corrections.spec.ts`: one footer, no title under the bar |
| T-20 | Customers see the model's name and raw arguments | S3 | Made for judges | Off until somebody turns it on. An outage is always said | local | `web/e2e/journeys.spec.ts`, `web/e2e/outage.spec.ts` |
| T-21 | A placed order could answer 500 | S1 | Found on the way: when the database's clock is ahead of the server's, a new order had no history yet | It was placed, whatever the clock says | local | `tests/orders.test.mjs`. In production since P4. The order itself was right |

### Every feature in every city

`tests/six-cities.test.mjs`, on the official catalogue, no provider. What is right is read from the dataset by code that does not use the application. **\*** marks a city whose menus lack something the feature was asked for, and where Genie has to say so.

| Feature | Bengaluru | Mumbai | Hyderabad | Delhi | Chennai | Pune |
|---|---|---|---|---|---|---|
| Genie without a model, English | pass * | pass * | pass * | pass * | pass * | pass * |
| Genie without a model, Hinglish | pass * | pass * | pass * | pass * | pass * | pass * |
| Budget, diet, allergens, spice and time in words | pass | pass | pass | pass | pass | pass |
| Several turns: follow-ups, corrections, a new subject | pass | pass | pass * | pass | pass | pass |
| Impossible requests and trade-offs | pass | pass | pass | pass | pass | pass |
| Search, categories and sizes | pass * | pass * | pass * | pass * | pass * | pass * |
| Food filters of the group page | pass * | pass | pass | pass | pass | pass * |
| Meal Planner, one kitchen | pass | pass | pass | pass | pass | pass |
| Several kitchens: checkout, continuation, limits | pass | pass | pass | pass | pass | pass |
| Several kitchens with one yes, and an address that names another city (9D) | pass | pass | pass | pass | pass | pass |
| Personal order: address, approval, tracking, cancellation, receipt | pass | pass | pass | pass | pass | pass |
| Genie order: address, preview, approval | pass | pass | pass | pass | pass | pass |
| Repeat, Surprise me and memory | pass | pass | pass | pass | pass | pass |
| Weather in Genie and the planner | pass | pass | pass | pass | pass | pass |
| Group: join, own and shared limits, readiness, chat, approval, receipt | pass | pass | pass | pass | pass | pass |
| Group: a friend from another city, sharing, settlement, only the host places (9D) | pass | pass | pass | pass | pass | pass |
| Group planning | pass | pass | pass | pass | pass | pass |
| Moving to another city | pass | pass | pass | pass | pass | pass |

**Limits of the catalogue, not defects.** Bengaluru and Pune sell no biryani, seafood, healthy bowl or thali. Mumbai, Hyderabad and Chennai sell no dessert. Hyderabad has no Chinese kitchen. Delhi has no biryani and no dosa. Chennai's North Indian kitchen is closed.

**Not verified in each city:** page layouts (one city, all ten widths), group chat in the browser (one city), voice, a genuine model, Firefox, WebKit and real phones. Several kitchens with a model's own wording. Real weather was not asked for again.

## Part 1d: final corrections (Phase 9D)

Baseline `3a1e3f5`. "local" means built and tested here with no real model, phone or microphone. Owner acceptance and a check with the genuine model are separate, later gates.

| ID | Finding | Sev | Cause | Correction | Status | Evidence, remaining |
|---|---|---|---|---|---|---|
| U-01 | Without a model, requests are misread, unknown words become dish searches, "yes" to one dish does not add it | S1 | Every handler read the sentence again with its own patterns, and words it did not know were left over as a search | One reading of a message for all handlers, checked against the whole catalogue. Unknown words are said to be unknown. One dish and a yes adds it with the right quantity | local | `tests/interpret.test.mjs`, `tests/conversation.test.mjs`, [acceptance evaluation](EVALUATION.md#acceptance-evaluation-9d). First held-out run 516 of 570 (90.5%), below the target of 95% |
| U-02 | Genie does not say why food is not available, and swaps in other food | S1 | One general "not found" for every reason | The true reason is named: no such kitchen in the city, closed, over the limit, diet, allergen. Another dish is only offered, and named as another one | local | Same, 0 hard safety violations in every run |
| U-03 | Several running orders answered as if there were one | S2 | Tracking read only the newest order | Each is listed with its own number, kitchen, food and status | local | Same |
| U-04 | A budget the person never entered is called "saved" | S1 | No ₹1,000 default exists in the code or in the review data. The only starting amount is ₹500. Every amount, also the starting one, was called "your saved budget" | `profiles.budget_from` keeps who set it: the start or the person. The words are now "order limit in your profile", and a starting amount is called one. Group, plan and order limits keep their own names | local | `tests/accounts.test.mjs`. The literal ₹1,000 could not be reproduced |
| U-05 | "Mysuru" can be confirmed for an order in another city | S1 | A confirmation was stored beside the address and skipped the check | The server refuses every address that names another place, whatever is confirmed. The old field is accepted and does nothing | local | `tests/accounts.test.mjs`, `web/e2e/orders.spec.ts` V-05, `web/e2e/discovery.spec.ts` |
| U-06 | The address warning is squeezed into a narrow column | S2 | It was a child of the first, 24 px wide, grid column | It stands below the address over the whole width | local | `web/e2e/discovery.spec.ts` |
| U-07 | No way to order all kitchens of a meal together | S1 | Every kitchen had a checkout of its own only | "Review and order all remaining": one page, one transaction, all or none, one second yes above ₹2,000 for the combined sum. The way through one kitchen at a time stays | local | `tests/mealplans.test.mjs` "9D: all kitchens that are left", `web/e2e/mealplans.spec.ts` |
| U-08 | The host can lock over people who are not done, and nobody can decline cleanly | S1 | Lock did not look at who was ready | Lock is refused until everybody is done or the host names how many are left out. Nobody can be left out who would pay for shared food or a common bill. "I want nothing" and "I only eat what is shared" are answers of their own | local | `tests/groups.test.mjs` "9D:" |
| U-09 | Shared food is always split equally among all | S1 | One rule for eating, paying and settling | Who eats, who pays and how the whole bill is settled are separate: some or all, equal, host covers, own amounts, exact to the paisa. A changed amount asks the people it touches again. Private limits still hold | local | Same |
| U-10 | A friend whose food is elsewhere joins without seeing where the food goes | S1 | The invitation named the kitchen only | The join page names kitchen, city and destination, and another city needs a tick that the server also asks for. Only the host needs an address | local | `tests/groups.test.mjs`, `web/e2e/groups.spec.ts` |
| U-11 | Suggested meals stand above every part of the group page, old plans look current | S2 | They were drawn outside the tabs. A plan was not compared with the group of now | They are answered in "My food", with one line elsewhere. An outdated plan says so and offers to work it out again | local | `web/e2e/groups.spec.ts` |
| U-12 | "Where are my orders" shows food | S1 | The rule knew only the singular. Found in a screenshot, not by the evaluation | The plural, in English and Hinglish, is about placed orders. The short number of the pages finds an order too | local | `tests/interpret.test.mjs` "9D:" |
| U-13 | Several orders share one card in Genie | S2 | The page read only the last order of an answer | One card, number, cancel button and link for each | local | `web/e2e/acceptance.spec.ts` |
| U-14 | Technical words for customers: "weight", "AI model", "checked by the server" | S2 | Records were shown as they are kept | Said in plain words. The records stay under "Show technical details" | local | `web/e2e/journeys.spec.ts`, `web/e2e/meals.spec.ts` |
| U-15 | The voice screen stands left of the middle | S2 | A style for the player under an answer, `.voice`, also applied to the dialog and shrank it | The style no longer reaches the dialog. The note stands at the bottom, so the rest is centred both ways | local | `web/e2e/acceptance.spec.ts` measures it |
| U-16 | Group page on a low screen: the chat's box is below the edge, the summary cut off | S2 | Fixed heights for a tall window | The box fits a window of 729 px. The summary scrolls in itself and keeps its button in sight | local | `web/e2e/acceptance.spec.ts` |
| U-17 | Order history does not say when, where, what kind | S2 | One line with a day | Place in the list, order number, date and time, time of arrival or cancelling as recorded, city, kitchen, photos, kind, status, and filters. Groups have time, role and filters | local | `web/e2e/acceptance.spec.ts` |
| U-18 | An unfinished meal plan is easy to miss | S2 | A line like any other | It stands first in Orders and in the planner, with its progress, what is left and its button | local | `web/e2e/mealplans.spec.ts` |
| U-19 | Checkout and order pages leave the right side empty | S3 | All details in the left column | Delivery stands under the receipt, and the column stays in view. One column on a phone | local | Screenshots at 1534 × 729 and 390 × 844 |
| U-20 | A check that was not set looks like one that passed | S2 | The same mark for both | "Not set" and "Not recorded" are named | local | `web/e2e/acceptance.spec.ts` |
| U-21 | Weather is only read | S3 | A sentence and one button | Up to three dishes that are sold now, fit the limits and stand higher because of it, with their price. None in neutral or unknown weather | local | `web/e2e/weather.spec.ts` |

## Part 1e: corrections before the baseline (Stage A, 27 December)

All 26 of the owner's list after 9D (`PRODUCT_CORRECTIONS.md`, kept outside this repository). **fixed**: was real, corrected and tested. **verified**: a passing test covers it on this computer. **open**: a gap that was seen. **unverified**: not tested or not looked at in this round. Everything that is not fixed or verified comes after the baseline.

| ID | Finding | Status | Evidence, remaining |
|---|---|---|---|
| C01 | Aloo Paratha chosen, Butter Chicken ordered | **verified, not reproduced** | D0221 and D0214 of one kitchen, both ₹272, keep person, number and amount in the group, the approval, the order and the receipt. `tests/checkout.test.mjs`. A member of the group now reads the same names, numbers and prices, also after the menu changed: `tests/groups.test.mjs` |
| C02 | Dish, variant, person, number and price are exact, an exchange ends the approval | **verified** | Same, with a dish of the same price put behind the approval, in a group and in one's own cart |
| C03 | The amount of a planned meal is lost, the saved ₹1,000 counts | **fixed** | It is the limit of that order in the cart, at checkout, when placing and on the receipt. It never raises a lower limit, an undo gives the old one back, and food that does not fit beside it asks. Same, `web/e2e/workspace.spec.ts` |
| C04 | Mandya under Delhi | **fixed** | Mandya was on no list, Mysuru was refused already. About 60 cities and district towns added. Refused when saved and on all four ways to order, while an evaluator with a city only orders as before. Same, `tests/release.test.mjs`. Limit: a PIN code alone and a village on no list are not noticed |
| C05 | Everything is checked again when placing | **verified** | `tests/cart.test.mjs`, `tests/mealplans.test.mjs`, `tests/groups.test.mjs` |
| C06 | Combined checkout: all or none, no duplicates, ₹2,000 for the sum | **verified** | Pressed four and five times at once. `tests/checkout.test.mjs`, `tests/mealplans.test.mjs` |
| C07 | Group: who is ready, permissions, approval ends on a change | **verified** | `tests/groups.test.mjs`, `web/e2e/groups.spec.ts` |
| C08 | Members follow the group's order live | **fixed** (Stage D) | Everybody in the group sees placed, accepted, cooking, on the way, delivered or cancelled with the time of each, on the group's page and in the list of groups, about three seconds after it happens. `tests/groups.test.mjs`, `web/e2e/groups.spec.ts` |
| C09 | Members open the group's order and receipt | **fixed** (Stage D) | `GET /api/groups/:id/receipt`, for people who are in the group now. No address, distance, saved limits or full order number. Opening, cancelling and repeating the order stay with the host, and whoever left or was removed gets 404. Amounts are those of the order, also after the menu changed. Same |
| C10 | Cancelling and delivery reach the members | **verified** (Stage D) | Same |
| C11 | Planner budget: steps and typing | **verified** (Stage D) | ₹10 and ₹100 less and more, typing, and the bounds, on the page of the planner. The same field is in the profile, at signup, and in the dialogs for a plan, a group and one's own part. `web/e2e/corrections.spec.ts`, looked at |
| C12 | Settling: clear terms, exact paise | **fixed** (Stage D) | "Who pays what" stands above the amounts it leads to, with a button to change it. The four ways are named plainly and each says what it comes to now. Sums as before, `tests/groups.test.mjs`, `web/e2e/groups.spec.ts` |
| C13 | Who eats apart from who pays | **verified** (Stage D) | Looked at with the host paying for everything: each card keeps the food of the person and says apart from it what they pay. `tests/groups.test.mjs`, `web/e2e/groups.spec.ts` |
| C14 | The bar of readiness and its count disagree | **fixed** (Stage D) | One part for each friend, filled only when that friend is done, those first. 0 of 1 is an empty bar. `web/e2e/groups.spec.ts` |
| C15 | Repeat and taste come from one's own orders | **verified** | `tests/smart.test.mjs` |
| C16 | Orders of one plan belong together in the history | **verified** | `web/e2e/mealplans.spec.ts`, `web/e2e/acceptance.spec.ts` |
| C17 | Four meals side by side | **fixed** (Stage D) | Were three and one with a hole, are two and two, one below the other on a phone. The frame of the recommended one was broken, and is whole. Looked at 1534 × 729 and 390 × 800, no test of its own |
| C18 | Summary of a group is cut off | **fixed** (Stage D) | It scrolled away with the page and was cut there. It stays in sight now, with its button. `web/e2e/groups.spec.ts`, `web/e2e/acceptance.spec.ts` |
| C19 | Gaps in checkout and receipt | **verified** (Stage D) | Looked at 1534 × 729 with the real catalogue. `web/e2e/acceptance.spec.ts` (U-19) |
| C20 | Address warning | **verified** (Stage D) | Looked at with Mandya under Bengaluru: under the field, says what is wrong and what to write. `tests/checkout.test.mjs` |
| C21 | "₹76 over", not only "too much" | **fixed** (Stage D) | Cart, checkout and refusals said it already. The menu of a group now says it too, for example "₹16 over what the group has left". `web/e2e/groups.spec.ts` |
| C22 | Affordable now, apart from allowed | **fixed** (Stage D) | The menu of a group says how many dishes fit the person and how many of them what is left, and "Affordable now" shows only those. Same |
| C23 | Pictures of egg fried rice and rasmalai | **verified** (Stage D) | Both files looked at: fried rice with an egg on top, and rasmalai in saffron milk. Neither is wrong. The credits are unchanged |
| C24 | Weather and empty lists rest on the menus | **verified** (Stage D) | Healthy, Biryani and Seafood are empty in Bengaluru because the catalogue has no such kitchen there. In plain weather the page says that suggestions follow the time of day. `tests/weather.test.mjs` |
| C25 | Price, size and whose rating | **fixed** (Stage D) | A card says which version its price is for, beside the lowest price of all versions. A star without a word is the dish, "kitchen" stands beside the other. An address that names no dish says so and blames no connection. Looked at |
| C26 | Floating buttons, voice, scrolling, Hindi voice | pages **verified** (Stage D), Hindi speech **deferred** | Buttons, chat and voice controls looked at on 1534 × 729 and 390 × 800. Speech is heard as Indian English, which writes Hinglish in Latin letters. Hindi recognition writes Devanagari, which Genie does not read, so it is not offered. Never tried on a real phone |

**After Stage B (27 December).** Stage B corrected Genie only: [table](ROADMAP.md#genie-before-the-baseline-stage-b-27-december). No row above changed its state. **C08, C09, C10 (delivery) and C14 are open**, and C11 to C13, C17 to C26 still have to be looked at on the page.

**After Stage C1 (27 December).** Ten requests to the genuine model, Genie only: [result](EVALUATION.md#release-diagnostic-with-the-genuine-model-stage-c1). No row above changed its state, and every correction that was open is still open.

**After Stage D (27 December).** All 26 are decided: 11 fixed (C03 and C04 in Stage A, nine in Stage D), 14 verified, among them C01, which could not be reproduced, and C26 verified on the pages only. **Deferred: Hindi speech (C26).** Not covered: a real phone and microphone, and a PIN code or a village that is on no list (C04). "Looked at" means screenshots of the real pages with the official catalogue, judged by the assistant. The owner has not accepted them yet.

### The owner's review of Stage D (27 December)

The owner looked at `f2e7ba2` and accepted the filter "Affordable now", the bar of readiness, the ways to split a bill, and the group's order and receipt for members. Two corrections were asked for. **The owner looked at them on `45776eb` and accepted both on 27 December**, and with them the Meal Planner, the suggested meals, the group checkout, the order history and the checkout of several kitchens. D-03 to D-06 came with that review. Features are frozen after them, subject to the owner's test of Genie and critical findings of the audit.

| ID | Finding | Cause, from the history in Git | Correction | Status | Evidence, remaining |
|---|---|---|---|---|---|
| D-01 | "My food and menu" of a group is too long, and the menu is hard to find | One section held the own food, the shared food, Genie's ideas and then the menu | Two sections. **My food**: own and shared food, quantities, what one pays, Genie's ideas, "I am done", and "Browse menu". **Menu**: search, filters, dishes, prices, add and share, and one line that leads back. The summary stays beside both. An old link to the menu still opens it. A friend without food begins in Menu. A friend who is choosing is shown the check and the receipt by itself when the host locks and orders, as before | **accepted by the owner** (`45776eb`) | `web/e2e/groups.spec.ts` (D-01, and every older group test) |
| D-02 | The planner only offers ready meals, and one's own dishes cannot be chosen | The first planner (`abb82d8`) kept its form, with "Dishes you want", beside the results. 9B.2 (`caf5fbd`) put one line and "Change" in its place, so after a search no field for a dish was left on the page. Quantities could only be changed after a meal was in the cart or in a plan. A list to pick dishes from is in no version of the planner in Git, so that part is new and not brought back | The field for wanted dishes is beside the results again. "Choose my own dishes" is a second way on the page: search, kitchen, kind, every version of a dish, quantities, people, budget with its steps, and the way into the order, to a group, or for up to four kitchens into a plan with its reviews. "Customize this meal" opens any suggestion there. The suggestions and their comparison are as before | **accepted by the owner** (`45776eb`) | `web/e2e/workspace.spec.ts` (two tests D-02, and N-02 and C03 unchanged). No change on the server: diet, allergens, prices and budget are checked there as for every other order. The chosen dishes are kept in the browser for the visit, not in the account |
| D-03 | The question on Home speaks of the hour and not of the person | "What should lunch taste like?" | "What are you craving today?" and "Tell Genie what you want. Find meals that fit your budget and preferences." The greeting by name and hour, the ideas and the design are as before. No request to a model | **accepted by the owner** (`53d5ec2`) | `web/e2e/presentation.spec.ts` at 8:00, 13:00 and 20:00, `tests/web-logic.test.mjs` for every change of the hour. The words "our AI assistant" left Home with this. Found by the check in CI and corrected: a tab loaded again hours later greeted the afternoon and still suggested breakfast. Ideas are now kept only within one mealtime |
| D-04 | What food is worth and what a person pays look alike | In a group with a common bill only the amount to pay was named, beside the food | "Food worth ₹90" and "Pays ₹210" in the check and in the order, "Pays" on each person's card, and both in My food. Sums as before | **accepted by the owner** (`53d5ec2`) | `web/e2e/groups.spec.ts` |
| D-05 | The list of groups does not name the city | It was not sent | Beside the kitchen. `GET /api/groups` gives `city` | **accepted by the owner** (`53d5ec2`) | Same |
| D-06 | A recommended meal does not say why | Only the weather was named | One line on the recommended meal, from what the order is made of: one kitchen for all of it, the highest rated dishes, close to past orders, or the best balance of rating, price and time. The order of the meals is not touched | **accepted by the owner** (`53d5ec2`) | `tests/planner.test.mjs`: each reason is checked against the plans, in six cities and three ways |

### The owner's last corrections before the freeze (27 December)

The owner approved the homepage and D-03 to D-06 at `53d5ec2`, then tried Genie from Home on the review site and asked for these. They are the last optional ones. No migration, no request to a genuine model, eight MCP tools as before.

| ID | Finding | Confirmed, with its cause | Correction | Status | Evidence, remaining |
|---|---|---|---|---|---|
| D-07 | A request from Home goes on in an old conversation | Yes. Everything on Home used the same way to ask as the conversation itself, which continues what was open last. An earlier conversation still being read could also replace a new one | Typed and spoken words, the ideas, Surprise me and the weather on Home each open a conversation of their own and are sent once. Inside a conversation it goes on, and an earlier one is resumed. Smart repeat and Cheaper or faster open a review and a comparison and never a conversation, as before | **accepted by the owner** (`8ffb6b8`) | `web/e2e/fresh.spec.ts`, `web/e2e/voice.spec.ts`, `tests/final-corrections.test.mjs`. Limits set for the order in the cart still hold everywhere. The tour and "Ask Genie" in Explore go on in the open conversation |
| D-08 | A conversation cannot be deleted | Yes, there was no such thing | Three dots beside each conversation, "Delete conversation", and a question first. `DELETE /api/chat/:id` for the owner only. The open one gives way to an empty page. A conversation that is being answered is not deleted. Calls to the model that still count toward the day stay counted, in rows without a word of what was said | **accepted by the owner** (`8ffb6b8`) | Same two files: somebody else, no session, no header, running, twice, after a reload. Cart, orders, profile, limits and memory compared before and after |
| D-09 | The weather on Home does not lead to food | Yes, and more: in weather that is neither rainy, hot nor cool the button sent "Something good for lunch", and Genie only asked back what the person was in the mood for | The button finds food at every hour, without a model, and the answer says what the weather did, that it did nothing, or that it is unknown. The card names three dishes for the moment also in neutral weather, and has the button also without a report. The limits of 20 and 32 °C are as before | **accepted by the owner** (`8ffb6b8`) | Rainy, hot, cool, neutral, unknown and outdated in `web/e2e/fresh.spec.ts` and `tests/final-corrections.test.mjs`, with made up reports |
| D-10 | Surprise me repeats itself and answered an English request in Hinglish | Yes. "Surprise me" was in no list of English words, so it took the language of the old conversation. The reason was written once for each dish. **₹706 was within the limit**, which is ₹1,000 for an order, so nothing was changed there | The language of the request. What most earlier orders were is named once, what is new once, and what suits the hour or the weather once. The limit it was checked against is said. Without orders it says so. "Surprise me with a dosa" now looks for a dosa | **accepted by the owner** (`8ffb6b8`) | `tests/final-corrections.test.mjs`, `tests/smart.test.mjs`. How dishes are weighed is as before |

### The owner's test with the genuine model (27 December)

The owner sent five messages to GPT-OSS 120B on the build of `182f936`, with 10 requests of at most 12. Messages 1 to 4 passed. Message 5, "Replace one of the dosas with something equally affordable but different.", with 2 × Masala Dosa (Special) in the cart, did not. The causes below were read from the recorded requests, headers and tool calls, and corrected with a replay of them. No further request was made. No migration, eight MCP tools as before.

| ID | Finding | Confirmed, with its cause | Correction | Status | Evidence, remaining |
|---|---|---|---|---|---|
| D-11 | One of two dosas is to be replaced, and Genie offers to add a dish | Yes. The model searched for "dosa", so the dish found had the same word as the one to leave, and the code no longer saw a replacement: it wrote an ordinary list with "Shall I add it?". A part of a line could not be exchanged at all, a swap took all of it. "Less spicy" from the message before was lost with the new search | A replacement is read by code from the sentence and the cart: which dish, how many of it, what instead. The offer names both dishes, both numbers, the price and what stays, and says that nothing has changed. `swap` takes an optional `quantity`, in one transaction. While a replacement is open the model can neither add beside it nor take all of it. "Equally affordable" is at most the same price, and the spice asked for earlier holds. How many, or which dish, is asked when it is not clear. The card says "Replace 1" and has no "Add" | **accepted by the owner** (`8ffb6b8`) | `tests/exchange.test.mjs`, `tests/cart.test.mjs`, `tests/mcp.mjs`, `web/e2e/exchange.spec.ts`, and a replay of the five messages on the official catalogue. What stays in the cart keeps its kitchen, so the new dish is from there too |
| D-12 | Six requests for one message, three of them refused | Yes. `Retry-After` was obeyed and the nine requests of a turn were not exceeded. But two were sent although the headers had already said that too few tokens were left, and one a moment too early, because Groq rounds the wait down | This message needs no model now. For others the tokens left are read from the headers, a request that cannot fit waits or is not sent, one refusal is tried again at most once and half a second later than asked, and a message waits 8 seconds at most in all. After that the rules answer, and a replacement stays a replacement | **accepted by the owner** (`8ffb6b8`) | `tests/exchange.test.mjs` with the recorded numbers. Not measured with the genuine model. 8,000 tokens a minute stay the limit of the free plan |
| D-13 | Only the heading of an answer is heard | In part. All of it was handed over, but in many small pieces at once, with the heading as one of its own. With two browser windows speaking, up to 10.6 seconds of silence followed the heading. A stop for good did not happen on this computer | The heading and the first dish with its price are one piece, and a piece is handed over when the one before has ended. An end that is never announced does not stop the rest, and a voice that fails is replaced once. "34 – ₹184" is no range any more, "~27" is "about 27", and the last question is always read | **accepted by the owner** (`8ffb6b8`) | `web/e2e/voice.spec.ts`, `tests/web-logic.test.mjs`, and Chrome and Edge with their real voices. Not heard on a phone |
| D-14 | The monitor shows `? / ?` tokens | Yes. One refused request made the sum of the message unknown | `usage` has `known` and `uncounted`. The monitor, which is private, shows "8092 / 337 known, 3 failed without a count" for message 5, and neither 0 nor a guess | **accepted by the owner** (`8ffb6b8`) | `tests/exchange.test.mjs` |

**What the acceptance rests on.** On 27 December the owner accepted the candidate `8ffb6b8` by hand, on the site with the genuine model: the partial replacement, the voice, the monitor, the preview, an explicit yes, one simulated order and its tracking in the chat. The rules answered these four messages without a request, so they say nothing about the model. The owner did not name D-07 to D-10 one by one. D-12 was first seen with the genuine model in the [final evaluation](EVALUATION.md#final-evaluation-stage-e): 40 requests, none refused. Everything else in the last column was checked offline.

### The final evaluation (Stage E, 27 December)

The candidate was frozen and not changed. Numbers in the [evaluation](EVALUATION.md#final-evaluation-stage-e).

| ID | Finding | Severity | Status |
|---|---|---|---|
| E-01 | "I am allergic to things with milk" in Hindi, with "things" in the plural (चीज़ों), and nothing saved in the profile: the allergen is not kept. Egg fried rice was listed, added, previewed and ordered. The same with "products" or "food" is read rightly. A saved allergy holds | **Critical** | **open**, needs the owner. A correction of two lines with its test is ready outside the candidate: 16 of 16 ways to say it are read, 5 of 5 that are no allergy stay free |
| E-02 | Food against a limit that was only said is shown when the refusal is misspelt or uses words the rules do not know. Seen in the held-out set without a model, four cases of diet and allergens. The genuine model was not asked | **Critical** without a model | **open**. A saved diet or allergy holds. Correcting it would use the held-out set for tuning, which the owner has excluded |
| E-03 | A budget said for one search ends when the cuisine changes, and "keep it" does not bring it back. A lower budget for a plan is not read in one wording | Important | **open**. The budget of the profile holds |
| E-04 | "Non-Jain" for a group is stored as a Jain limit of the speaker | Important, it only makes stricter | **open** |
| E-05 | With no model the rules understand 45.5% of new requests | Important | Known limit. Genie says that it did not understand and changes nothing |
| E-06 | Chinese without soy, desserts in Mumbai: another cuisine is offered and no dish | Minor | Known limit, 6 of the 8 misses of the official run |
| E-07 | MCP: an empty batch gets 202, wrongly shaped `params` get -32603 | Minor | Known limit |

The statuses above are those of `8ffb6b8`. What became of them is here.

### The corrections of Stage E2 (27 December)

Asked for by the owner. "Before" is `8ffb6b8`, "after" the commit of this section. Numbers in the [evaluation](EVALUATION.md#corrections-of-stage-e2). Tests: `tests/hindi-allergy.test.mjs`, `tests/restrictions.test.mjs`, `tests/restrictions-off.test.mjs`. The conversations of the last two read the cart and the orders from the database, with a model that ignores every limit, with a provider that fails and without one.

| ID | Cause | Before | After | Status |
|---|---|---|---|---|
| E-01 | The plural of "thing" stood between the food and the allergy, and the sentence was cut there | Dairy in 3 of 5 dishes of the next search | None, through list, cart, preview and order. The genuine model was asked the same sentence once: 5 dishes, none lists dairy | **corrected** |
| E-02 | Only a short list of words was read as a refusal. Missing were spellings ("nai", "alergic"), what a food does to somebody, "keep away from", "stopped", meat said as a list, and the Hindi words for these | Restricted food in 60 of 158 new safety cases | 28 of 158 at the first runs on unseen words, 0 of the same 158 after their causes were corrected. What may be meant and is not clear is asked about before any food is shown, and no clear answer means that it is left out | **greatly reduced, not closed**: at the last unseen run 7 of 30 still came through. A saved diet or allergy always holds |
| E-03 | A new cuisine began a new search and dropped the amount. "Bring the budget to 500" was not read | 5 of 5 dishes above the amount after a change of cuisine | The amount stays and Genie says so. Amounts for the whole order and for one dish are kept apart | **corrected** |
| E-04 | "Jain" was found inside "non-Jain" | A Jain limit of the speaker | No limit. "Nothing non-Jain" is still one | **corrected** |
| E-05 | Cart changes by name, partial replacement, comparison and "show me the bill" were known in few wordings | 160 of 343 new cases without a model | 189 of 343 at the first runs, 313 of the same 343 after correction | **improved**, stays a known limit without a model |
| E-06 | The menus have no such dish | | | Known limit, unchanged |
| E-07 | An empty batch reached the transport, which answers 202. JSON-RPC 2.0 asks for one Invalid Request | 202 without a body | 400 with `-32600` and `id` null. The eight tools and their contracts are unchanged | **corrected**. Wrongly shaped `params` still get -32603 |

**For the owner to know.** More words approve an order that is open for approval: "haan, order laga do", "I approve", "go ahead and place it", and yes with "order kar do" or "मंज़ूर है" in Hindi letters. Each is an explicit yes, the whole message has to consist of it, and a preview comes first as before. "Not bad", "theek hai" and "looks good" still order nothing.

### Release 2 in production, Stage F (27 December)

Live since 18:20 IST: `38a2462`, tag `release-2`, content of `0346f20`. The owner accepted Stage E3 with its rest and approved the migrations and the merge. [Every step and result](RELEASE.md#release-2-as-it-went-27-december).

| Seen in production | State |
|---|---|
| Accounts, isolation, search, menu, cart, checkout, receipt | live |
| Diet, peanut and budget refused by the server. Second approval above ₹2,000 on the site and over MCP | live |
| `/mcp`: eight tools, 401, 403, a personal key | live |
| Genie with GPT-OSS 120B in English, Hindi and Hinglish: 6 requests, the allergy kept in each | live, a few sentences only |
| Meal Planner, two kitchens with one approval, a group with a guest and a message | live |
| Preference memory off, on and cleared. That it moves food was not looked at | live, switch only |
| Tracking to delivered. Tool steps one by one, text in one go | live |
| Seven pages on a desktop and a phone size in Chrome | live. Real phones: open. There is no record of one, the owner may confirm |
| Change of the database password, second time | done and verified on 27 December |
| Weather | open. No report for any of six cities, last looked at 20:35 IST, [cause not confirmed](WEATHER.md#in-production-27-december-2026) |
| Commit in `/health` | `09a4b56` since Stage G: the application code of `38a2462` with newer documents |
| An always-on instance until 31 January | open. The owner's decision. The first request after a pause took 28.6 s |

### The final safety gate, Stage E3 (27 December)

Asked for by the owner for what was left of E-02. "Before" is `81b6e64`. Numbers and how to read them: [evaluation](EVALUATION.md#final-safety-gate-stage-e3).

| Item | Before | After | Status |
|---|---|---|---|
| E-02, limits in words no rule knows | 7 of 30 at the last unseen run | 2 of 18, then 0 of 16 at the two unseen runs of this stage. What is not understood is asked about by default | **closed as a systematic gap, a small rest stays possible**. A saved diet or allergy holds whatever the words |
| A second food, or a food beside a diet, in the same message | Not checked once one limit was read | Checked on its own | **corrected** |
| A limit beside another subject ("... who won the match?") | Lost | Kept, or asked about | **corrected** |
| An allergy without a food | Asked twice, then dropped | Open until it is answered. "None" ends it | **corrected** |
| Approval phrases of Stage E2 | Checked as words | Checked on carts and orders in three modes: only a clear yes to the current bill orders, once | **verified** |
| Ordinary requests | None of 40 questioned | About one of three colourful ones with such a food, few plain ones | **known cost** of the safe default |

The planner test asked the live weather service and failed on a rainy day, on `8ffb6b8` as well. It no longer asks it.

## Part 2: everything before 9B

Reconciled on 26 December. The evidence is in the linked rows and is not copied. "live" is Release 1 of 25 December (`5afe9b9`) and says nothing about the newer code. **Since 27 December Release 2 (`38a2462`) is live with everything that is called "local" here:** [what was checked in production](RELEASE.md#release-2-as-it-went-27-december).

### Required by the challenge

| Item | Status | Evidence, remaining |
|---|---|---|
| M1 Accounts, profile, isolation, evaluation tokens | live, newer code local | `tests/accounts.test.mjs`, `tests/access.test.mjs` |
| M2 Catalogue, cart, simulated orders and their stages | live, newer code local | `tests/cart.test.mjs`, `tests/orders.test.mjs`, `tests/tracking.test.mjs` |
| M3 MCP with eight tools over Streamable HTTP, access for each person | live, newer code local | `tests/mcp.mjs`. Open: a client that is not ours, such as Claude Desktop (A-17) |
| M4 Genie: questions, changes over several turns, explicit consent | live, model for the older build, newer code local | R1, R1b, R1d in [EVALUATION](EVALUATION.md). Everything from 8E on had never met a real model when this was written. Since then: the [official 40 of Stage E](EVALUATION.md#final-evaluation-stage-e) and six requests in production |
| M5 Limits enforced in code for REST, MCP and Genie | live, newer code local | `tests/mcp.mjs`, `tests/limits.test.mjs`, `tests/hostile.test.mjs` |
| M6 At least 25 intents end to end | model, older build | 33 of 40 at the first attempt, 34 after one repeat (P7.3). **To be run on the final build** |
| G1 Streaming with visible actions, G2 memory, G3 tracking in the chat | live, newer code local | Text before the provider had finished was not seen from Groq |
| Bonus: Hinglish, voice, time, weather, groups, repeat, receipt, several kitchens | Hinglish, voice and time live, the rest local | Voice never tried on a real phone |

### Phases

| Phase | Status | Remaining |
|---|---|---|
| P0 to P7.4A, 8A to 8D, Release 1 | live | The open rows of [Outstanding checks](ROADMAP.md#outstanding-checks) |
| 8E.1 to 8E.4B, 8F, 8G, 9A | local | Real model, deployment |
| 9B | local | The owner's acceptance, the pilot, deployment |
| 9 independent testing, 10 final evaluation, 11 submission | open | [Remaining work](ROADMAP.md#remaining-work) |

### Independent audit (A-01 to A-26)

| Items | Status | Remaining |
|---|---|---|
| A-01 to A-06, A-10, A-11, A-12, A-14, A-16, A-19 to A-23 | local | Not deployed. A-06 is read again after the deployment |
| A-18 | partial | `MCP_BROWSER_ORIGINS` exists, not checked with the Inspector itself |
| A-07 Rotation of the database credential | done | Second change made and verified on 27 December |
| A-08 Migrations and deployment | open | Now 0009 to 0014 |
| A-09 The 40 intents on the present build | open | Approval and quota |
| A-13 Keep-alive | open | The developer: an outside service that asks `/health` |
| A-15 Voice on a phone, A-17 another MCP client, A-25 the 15 scenarios and eight hostile kitchens | open | By hand, and step 9 |
| A-24 Splitting `controller.ts`, A-26 OAuth | deferred | After the submission. Neither changes what a person can do today, except that hosted assistants cannot connect |

### Earlier owner findings (O-01 to O-21 of 8E.1), findings N1 to N14

These numbers are those of [ROADMAP](ROADMAP.md#owner-findings-from-production-8e1), not of Part 1.

| Items | Status | Remaining |
|---|---|---|
| O-01 to O-18, O-20 | local | None has run with the real model. O-01, O-02, O-03 and O-05 came back in part in the owner's second test and are R-06 to R-09 above |
| O-19 Voices | partial | How they sound on a device |
| O-21 Shorter address | open | The developer's choice |
| N1 to N14 | live | None |

### Defects seen with the real model or in production, not yet confirmed as gone there

| Item | Status | Remaining |
|---|---|---|
| A false "cheapest" (live, 25 December) | local | `tests/craving.test.mjs`. Pilot or final run |
| A Hinglish search on the live site answered 429 | open | A run with quota |
| The model adds a price, time or rating nobody gave (P7.3) | local | Final run |
| "Order placed." from a model without an order (found in the rehearsal of 9B) | local | `tests/conversation.test.mjs`, `tests/intent.test.mjs` |

### Accepted limits

| Limit | Why |
|---|---|
| No city sells both biryani and a dessert | The official catalogue: biryani in Mumbai, Hyderabad and Chennai, desserts in Bengaluru, Delhi and Pune. Genie says so and offers a labelled alternative |
| Intents 5 and 6 cannot be met | The dataset and the hard budget |
| An address is compared with city names and never looked up | No geocoding. The page says so |
| No portions, calories or tastes | Menus do not list them, so nothing is claimed |
| Orders, delivery and payment are simulated | The challenge. Said on every page that shows them |
| ~~One approval for each kitchen, no single button for all~~ | Superseded by U-07 in 9D |
| The chat of a group asks for news every few seconds | No service that costs money. A message can take 4 to 15 seconds |
| Spoken replies depend on the browser and its voices | A pause goes back to the beginning of the sentence |
| 100 requests a day to the model, a free server that falls asleep | Free plans |
