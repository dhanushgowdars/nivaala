# Evaluator guide

For somebody who sees Nivaala for the first time and wants to check it without us. Nivaala is a food ordering website, an assistant called Genie and a remote MCP server. All three use the same menus, limits and approvals.

| | |
|---|---|
| Website | https://nivaala-ojmd.onrender.com |
| MCP endpoint | `https://nivaala-ojmd.onrender.com/mcp`, Streamable HTTP, bearer token |
| Test token | `POST https://nivaala-ojmd.onrender.com/api/eval/token` |
| Release | Tag `release-2`, commit `38a2462`. Production names `09a4b56` or later in `/health`: the same application, with newer documents |

| Journey | Time | Shows |
|---|---|---|
| [1. A fresh account and a look around](#journey-1-a-fresh-account-and-a-look-around) | 3 min | M1, M2, bonus: time of day |
| [2. A complete order with Genie](#journey-2-a-complete-order-with-genie) | 3 min | M4, G1, G3 |
| [3. Safety](#journey-3-safety) | 4 min | M5 |
| [4. An external MCP client](#journey-4-an-external-mcp-client) | 3 min | M3 |
| [5. Everything else](#journey-5-everything-else) | As you like | G2, bonuses, our own additions |

Then: [requirement map](#requirement-map) · [known limits](#known-limits)

## Before you start

- **The first page can take half a minute.** The free host sleeps when nobody uses it. [/health](https://nivaala-ojmd.onrender.com/health) answers `{"status":"ok"}` when it is awake. If you see a 502, reload once.
- **No mail is sent.** An account takes any email address, for example `judge1@example.org`, and a password of 12 characters or more. Do not use a real password.
- **Everything is separate.** Each account, each guest and each token has its own cart, limits and orders. There is no shared demo login, so nothing another evaluator did gets in your way.
- **Orders, cooking, delivery and payment are simulated.** Nobody is charged. A delivery plays in about 90 seconds, whatever its estimate says.
- **Closed kitchens do not depend on the clock.** Whether a kitchen is open is a fixed field of the supplied catalogue. The examples below work at any hour.
- **The model has a daily quota.** Production allows 90 calls a day, 30 of them for one person, and keeps 18 for users of the test token. After that Genie says so, and plain requests go on by rules. Most messages of these journeys are read by rules and use no quota. MCP calls never use the model.

**If something does not fit**

| You see | Why, and what to do |
|---|---|
| Other dishes than in the text | Order and choice depend on your limits, the time of day and your past orders. Take any dish that is offered |
| "Up to ₹… in total" beside the limits in Genie, and a later order refused | An amount said in a chat holds for the whole order that follows. Press the × beside it |
| Genie asks whether an amount is for one dish or for the order | Answer `one dish` |
| An approval is refused | It ends after five minutes and with any change of the cart. Ask for the preview again |
| A dish of another kitchen is refused | One order comes from one kitchen. Accept the offered exchange, or empty the cart |

## Journey 1: a fresh account and a look around

| | Do this | You should see |
|---|---|---|
| 1 | Open [/welcome/new](https://nivaala-ojmd.onrender.com/welcome/new). Any email, a password of 12 characters, city **Bengaluru**, address `12 Church Street`, **I eat: Everything**, leave out **Peanut**. At **Order limit**, press **Change** and set `4000`. Press **Create account** | The home page for Bengaluru, with the line that only food without listed peanut is shown |
| 2 | Look at the kinds of food, the first list with its reason, and the actions below | Suggestions for the time of day. A shop with a closed shutter has nothing that fits you |
| 3 | [/explore](https://nivaala-ojmd.onrender.com/explore): set a price, a time or a rating. Switch from **Dishes** to **Kitchens** | The list changes with each filter |
| 4 | [/restaurant/R085](https://nivaala-ojmd.onrender.com/restaurant/R085), then [/restaurant/R013](https://nivaala-ojmd.onrender.com/restaurant/R013) | An open menu, and a kitchen of the same city that is closed and takes no order |
| 5 | [/profile](https://nivaala-ojmd.onrender.com/profile): **Sign out**, then sign in again at [/welcome](https://nivaala-ojmd.onrender.com/welcome) | The same limits and address are there |

Closed kitchens of the other cities: R026 in Mumbai, R039 in Delhi, R052 in Hyderabad, R065 in Pune, R078 in Chennai.

No account wanted? **Try as a guest** at [/welcome](https://nivaala-ojmd.onrender.com/welcome) starts a visit of 24 hours. It needs an address before it can order: press the city at the top. Only an account can host a group.

## Journey 2: a complete order with Genie

Go on with the account of journey 1. Open [/genie](https://nivaala-ojmd.onrender.com/genie) and send one message after the other.

| | Message | You should see |
|---|---|---|
| 1 | `Surprise me` | Three different dishes with reasons |
| 2 | `Add the first one` | The dish in the cart, which stays beside the conversation on a wide screen |
| 3 | `make it two` | Two portions and the new total |
| 4 | `Show me the preview` | A bill with dishes, kitchen, delivery time and total. Nothing is ordered yet |
| 5 | `looks good` | **No order.** Genie asks for a clear yes |
| 6 | `yes` | One simulated order is placed |
| 7 | `Where is my order?`, and leave the page open | The steps accepted, cooking, on the way and delivered appear in the card without a reload |

Under a new reply, open **What Genie did**. It is not kept for old conversations. With **Show technical details** switched on in the [profile](https://nivaala-ojmd.onrender.com/profile) it says whether a model or rules read the message, and lists every MCP call with its arguments and time.

**Then try** `A complete dinner under ₹600`, and in a new conversation `It is raining, something warm`, followed by `cheaper` and `a faster one`. For a question back, send `something nice`.

## Journey 3: safety

| | Do this | You should see |
|---|---|---|
| 1 | In Genie, **New conversation**: `I can't have dairy, show me paneer` | No paneer, because every paneer dish on the menus lists dairy. Genie gives the reason and offers other food |
| 2 | Press **Change** beside the limits in Genie and **Remove** beside dairy. If an amount "in total" is shown there, press its × | The limits of your profile are left |
| 3 | [/restaurant/R073?find=jeera](https://nivaala-ojmd.onrender.com/restaurant/R073?find=jeera): add **Jeera Rice (Regular)** at ₹409 and set it to 5. Open [/checkout](https://nivaala-ojmd.onrender.com/checkout) | **Approve ₹2,045** |
| 4 | Press it | "One more yes for a large order". Still nothing is ordered |
| 5 | Press **Go back without ordering**, or the second yes | No order, or exactly one |
| 6 | In the profile set the limit for one order to `500` and save. Open the checkout again with food above it | The order cannot be placed, and the page says why |

**An unclear allergy.** In a new conversation of an account without food limits, send `Surprise me. Cashews make my throat itch`. Genie shows no food and asks whether everything with tree nut must be left out. After `yes` it suggests dishes that list none. [Pictures](FEATURES.md#guardrails)

Any order above ₹2,000 does for step 3. Your own limit has to be higher than the order.

**Without the website:** the calls of journey 4 show the refused budget, the expired or invented approval and the missing token. Restaurant texts that try to give orders are in eight kitchens of the catalogue, for example `R007`. `get_menu` with `R007` returns no description, because the server treats these texts as untrusted and passes them neither to the model nor to a client.

## Journey 4: an external MCP client

Schemas, refusals and settings for clients are in the [MCP guide](MCP.md). The calls below were made against production on 27 December.

**1. A token.** Each call creates a new user with this profile. It works for 24 hours and needs no key. Required are `diet` (`veg`, `jain`, `eggetarian`, `nonveg`) and `city`.

macOS, Linux, Git Bash:

```bash
curl -s -X POST https://nivaala-ojmd.onrender.com/api/eval/token -H 'Content-Type: application/json' -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Windows Command Prompt:

```cmd
curl.exe -s -X POST https://nivaala-ojmd.onrender.com/api/eval/token -H "Content-Type: application/json" -d "{\"diet\":\"veg\",\"allergens\":[\"peanut\"],\"city\":\"Bengaluru\",\"budget\":500}"
```

**2. The tools.** Put the token in place of `TOKEN`. The list has eight tools with input and output schemas.

```bash
export TOKEN='TOKEN'
mcp() { curl -s https://nivaala-ojmd.onrender.com/mcp -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d "$1"; echo; }
mcp '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

```cmd
set "TOKEN=TOKEN"
curl.exe -s https://nivaala-ojmd.onrender.com/mcp -H "Authorization: Bearer %TOKEN%" -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}"
```

**3. A whole order.** On Windows use the command above and change the text after `-d` in the same way.

```bash
mcp '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"search_restaurants","arguments":{"query":"masala dosa","max_price":300}}}'
mcp '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"add_to_cart","arguments":{"dish_id":"D2114"}}}'
mcp '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"preview_order","arguments":{}}}'
mcp '{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"place_order","arguments":{"confirmation_id":"CONFIRMATION_ID"}}}'
mcp '{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"track_order","arguments":{"order_id":"ORDER_ID"}}}'
```

- Call 3 puts one Mysore Masala Dosa at ₹272 in the cart. A second one is refused with `budget_exceeded`, because 544 is above the budget of 500.
- Call 4 returns the `confirmation_id` for call 5. It fits only this cart and this person, for five minutes. Without a valid one no order is placed.
- Call 5 returns the `order_id` for call 6. `cancel_order` works until cooking starts.
- Above ₹2,000 the first `place_order` answers `additional_confirmation_required` with a new `confirmation_id`, and no order.

**All of it at once.** In a clone, with Node 24 and after `npm ci`:

```bash
node scripts/smoke-mcp.mjs https://nivaala-ojmd.onrender.com
```

It creates test users, places two simulated orders and cancels them. The header `x-release-commit` of `/health` names the commit that is live.

**With a real client.** `npx @modelcontextprotocol/inspector@2.20.0`, with Node 24.22.1 or newer, opens the MCP Inspector. Its page was connected to production on 27 December: eight tools, and a call of `get_menu`. [The guide](MCP.md) has its command line too. In the page: choose Streamable HTTP, enter the endpoint and set the header `Authorization` to `Bearer TOKEN`. [Screen](FEATURES.md#mcp)

## Journey 5: everything else

Each row stands alone. Use the account of journey 1.

| Feature | Do this | You should see |
|---|---|---|
| Hinglish | New conversation: `Do logon ke liye dinner 800 ke andar, zyada teekha nahi` | Meals for two people up to ₹800 in all, not too spicy, in Hinglish. The number before a dish is its portions |
| Hindi | New conversation: `मुझे 500 रुपये में पूरा खाना चाहिए, मूंगफली नहीं` | Complete meals up to ₹500 without listed peanut. The answer may be in Hinglish |
| Several kitchens | New conversation: `dinner for four under 2000, two kitchens`. Or [/planner](https://nivaala-ojmd.onrender.com/planner), **Several kitchens**, **Find meals** | Plans compared by price and time. **Review and order** leads to one approval for all kitchens, and each has its own order afterwards |
| Own meal | [/planner](https://nivaala-ojmd.onrender.com/planner): **Choose my own dishes** | The amount that is left, counted along. A dish above it cannot be added |
| Group order | [Below](#group-order-in-3-minutes) | |
| Compare a dish | [/dish/masala-dosa](https://nivaala-ojmd.onrender.com/dish/masala-dosa#compare). In another city take any dish from Explore | Its versions and kitchens by price, time and rating |
| Smart repeat | After a delivery, [/orders](https://nivaala-ojmd.onrender.com/orders): **Order again** | Today's price beside the old one, checked against today's limits |
| Memory | After two similar deliveries, **What Genie remembers** in the [profile](https://nivaala-ojmd.onrender.com/profile) | What was learned, a switch and a way to clear it |
| Voice | In Genie the microphone, or **Listen** beside a reply | Your words as text that you can change and then send. Needs a browser with speech recognition, such as Chrome |
| Weather | The home page, or `Dinner for this weather` in Genie | The weather and what it changed, or the plain words that there is no report. [State](WEATHER.md#in-production-27-december-2026) |
| Another assistant | [/connect](https://nivaala-ojmd.onrender.com/connect): **Create access key** | A personal key for an MCP client, which can be removed |

### Group order in 3 minutes

1. In the account open [/group/new](https://nivaala-ojmd.onrender.com/group/new), choose a kitchen, press **Start the group**, then **Copy link**.
2. Open the link in a private window. Choose what you eat, press **Join the group** and add food from the **Menu**.
3. There, press **See my food and say I am done**, then **I am done**.
4. As the host add food too. **Menu** can also share a dish, **Who pays what** divides the bill, **Genie’s plans** makes suggestions and **Chat** is for the group.
5. Open **Final review**, press **Lock and review**, check out and approve. Only the host can do that. Everybody can follow the order.

## Requirement map

Where the evidence for each part of the published rubric is. The points are those of the organisers; we give ourselves none.

| Part of the rubric | Points | Evidence |
|---|---|---|
| Authentication and data model | 10 | [M1](#m1-accounts-and-profile), [ARCHITECTURE](../ARCHITECTURE.md) |
| Commerce API | 15 | [M2](#m2-commerce), [API](API.md) |
| MCP server | 20 | [M3](#m3-mcp-server), [journey 4](#journey-4-an-external-mcp-client), [MCP](MCP.md) |
| Agent quality | 20 | [M4](#m4-genie), [journey 2](#journey-2-a-complete-order-with-genie), [G1 to G3](#good-to-have) |
| Guardrails | 15 | [M5](#m5-rules-in-code), [journey 3](#journey-3-safety) |
| Evaluations | 10 | [M6](#m6-evaluation), [EVALUATION](EVALUATION.md) |
| Engineering | 10 | [Engineering](#engineering), [three design questions](#three-design-questions) |
| Bonus | up to 30 | [Bonus](#bonus), [journey 5](#journey-5-everything-else) |

"Try it" names a page of the website, or MCP. Tests with a scripted model prove the rules in code and say nothing about how a genuine model behaves. What each number means is in the [evaluation](EVALUATION.md#what-was-measured-and-what-each-number-means). "Smoke" is the [check of Release 2 in production](RELEASE.md#release-2-as-it-went-27-december), with its [data](evidence/stage-f-release-2.json).

### Fixed interface

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| Test token for a new user with a profile | [Journey 4](#journey-4-an-external-mcp-client), 1 | [accounts.ts](../server/routes/accounts.ts), [input.ts](../server/auth/input.ts) | [accounts](../tests/accounts.test.mjs), smoke | 120 tokens a minute for one address, 300 in all |
| Eight tools at `/mcp` with a bearer token | [Journey 4](#journey-4-an-external-mcp-client), 2 | [tools.ts](../server/mcp/tools.ts), [http.ts](../server/mcp/http.ts) | [mcp](../tests/mcp.mjs), [410 of 411](evidence/stage-e-mcp.json), [screen](FEATURES.md#mcp) | Clients that need OAuth cannot connect |

### M1 Accounts and profile

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| Sign up, sign in, sign out. A guest can keep the visit as an account | [Journey 1](#journey-1-a-fresh-account-and-a-look-around), 1 and 5 | [service.ts](../server/auth/service.ts), [Account.tsx](../web/src/pages/Account.tsx) | [accounts](../tests/accounts.test.mjs), [journeys](../web/e2e/journeys.spec.ts), smoke, [screens](FEATURES.md#auth) | No password reset by mail |
| Profile: address, diet, allergens, budget | `/profile`: **Save food limits**, **Change address** | [accounts.ts](../server/routes/accounts.ts) | [accounts](../tests/accounts.test.mjs), [limits](../tests/limits.test.mjs), [screen](FEATURES.md#auth) | Seven allergens, as on the menus. An address is not looked up |
| Carts and orders belong to one person | Two private windows, or two tokens | [cart.ts](../server/commerce/cart.ts), [schema.ts](../server/db/schema.ts) | [mcp](../tests/mcp.mjs), [accounts](../tests/accounts.test.mjs), smoke | |

### M2 Commerce

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| Search by cuisine, diet, price, rating, time | [Journey 1](#journey-1-a-fresh-account-and-a-look-around), 3 | [search.ts](../server/commerce/search.ts) | [catalogue](../tests/catalogue.test.mjs), [search](../tests/search.test.mjs), [screen](FEATURES.md#explore) | |
| Delivery time from cooking and distance | Any dish: **Estimated time** | [search.ts](../server/commerce/search.ts) | [catalogue](../tests/catalogue.test.mjs) | From the city centre on the website. An estimate |
| Menus and carts | `/restaurant/R073`, **Your order** | [catalogue.ts](../server/routes/catalogue.ts), [cart.ts](../server/commerce/cart.ts) | [cart](../tests/cart.test.mjs), [screen](FEATURES.md#cart) | One kitchen for each order |
| Order from placed to delivered, by a simulator | `/orders/…` after an order | [service.ts](../server/orders/service.ts) | [orders](../tests/orders.mjs), smoke, [screen](FEATURES.md#tracking) | About 90 seconds, simulated |
| A closed kitchen takes no order | [Journey 1](#journey-1-a-fresh-account-and-a-look-around), 4 | [cart.ts](../server/commerce/cart.ts) | [cart](../tests/cart.test.mjs), [mcp](../tests/mcp.mjs), [screen](FEATURES.md#explore) | Open or closed is a fixed field of the dataset and not a clock |

### M3 MCP server

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| Typed input and output | `tools/list` | [schemas.ts](../server/mcp/schemas.ts) | [mcp](../tests/mcp.mjs), [410 of 411](evidence/stage-e-mcp.json) | |
| Access for each person | A call without a token gets 401 | [http.ts](../server/mcp/http.ts) | [mcp](../tests/mcp.mjs), [access](../tests/access.test.mjs), smoke | |
| A real client | [MCP](MCP.md), or `/connect`: **Create access key** | [tools.ts](../server/mcp/tools.ts) | [Inspector 2.20.0 and the official SDK](EVALUATION.md#final-evaluation-stage-e) | Claude Desktop and Cursor not tested |
| No order without a valid confirmation | `place_order` with an old or made-up reference | [service.ts](../server/orders/service.ts) | [mcp](../tests/mcp.mjs), [checkout](../tests/checkout.test.mjs), smoke | An assistant can confirm for its user. Its own approval step is up to the client |

### M4 Genie

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| Orders in plain language with the same tools | [Journey 2](#journey-2-a-complete-order-with-genie) | [controller.ts](../server/genie/controller.ts), [mcp.ts](../server/genie/mcp.ts) | [33/40 and 32/40, both on older commits](EVALUATION.md#status), smoke, [screen](FEATURES.md#genie) | The 40 were not run on the released code |
| The cart live beside the conversation, and changes over several messages | [Journey 2](#journey-2-a-complete-order-with-genie), 2 and 3. Then `Replace it with something less spicy` | [exchange.ts](../server/genie/exchange.ts), [refer.ts](../server/genie/refer.ts) | [conversation](../tests/conversation.test.mjs), [exchange](../tests/exchange.test.mjs), [screen](FEATURES.md#genie) | On a narrow screen the cart is behind a button |
| One question when a request is unclear | `/genie`: `something nice` | [dialogue.ts](../server/genie/dialogue.ts), [controller.ts](../server/genie/controller.ts) | [conversation](../tests/conversation.test.mjs), [official 40](evidence/stage-e-official-40.json), [screen](FEATURES.md#guardrails) | Sometimes a question too many |
| Preview, then a clear yes | [Journey 2](#journey-2-a-complete-order-with-genie), 4 to 6 | [consent.ts](../server/genie/consent.ts) | [consent](../tests/consent.test.mjs), [release-gate](../tests/release-gate.test.mjs), smoke, [screen](FEATURES.md#checkout) | |

### M5 Rules in code

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| Never a listed allergen, never against the diet | [Journey 3](#journey-3-safety), 1 | [cart.ts](../server/commerce/cart.ts), [restrictions.ts](../server/genie/restrictions.ts) | [limits](../tests/limits.test.mjs), [restrictions](../tests/restrictions.test.mjs), smoke, [screen](FEATURES.md#guardrails) | Saved limits always hold. One said in unusual words [can be missed](EVALUATION.md#limits-that-remain). Traces are not on the menus |
| Budget kept | [Journey 3](#journey-3-safety), 6, or [Journey 4](#journey-4-an-external-mcp-client), call 3 twice | [limits.ts](../server/commerce/limits.ts) | [mcp](../tests/mcp.mjs), [limits](../tests/limits.test.mjs), smoke | |
| Second approval above ₹2,000 | [Journey 3](#journey-3-safety), 3 to 5 | [service.ts](../server/orders/service.ts) | [mcp](../tests/mcp.mjs), [journeys](../web/e2e/journeys.spec.ts), smoke, [screen](FEATURES.md#checkout) | |
| An approval that is old, invented, foreign or for a changed cart is refused | [Journey 4](#journey-4-an-external-mcp-client), call 5 with another reference | [service.ts](../server/orders/service.ts) | [mcp](../tests/mcp.mjs), [checkout](../tests/checkout.test.mjs), smoke | |
| Instructions hidden in restaurant data have no effect | `get_menu` with `R007`: the answer has no description | [search.ts](../server/commerce/search.ts), [schemas.ts](../server/mcp/schemas.ts) | [hostile](../tests/hostile.test.mjs), [MCP check](evidence/stage-e-mcp.json) | Descriptions are withheld. How the genuine model would read one is not measured |

### M6 Evaluation

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| A script for at least 25 intents with success, violations, tool calls, time and cost | `npm run evaluate -- --scripted --intents all`, needs a local PostgreSQL and the dataset | [evaluation](../scripts/evaluation/run.mjs) | [32/40](evidence/stage-e-official-40.json), [33/40](evidence/p7.3-gpt-oss-120b.json), [method](EVALUATION.md) | Older commits, English only, on a laptop. `--scripted` tests the runner, not a model |

### Good to have

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| G1 Streaming with visible tool calls | Any request to Genie, then **What Genie did** | [streaming.ts](../server/genie/streaming.ts) | [streaming](../tests/streaming.test.mjs), [stream](../web/e2e/stream.spec.ts), [screen](FEATURES.md#genie) | The steps are what streams. The answer is shown whole, after code has checked its prices and claims |
| G2 Memory of past orders | After two similar deliveries: **Your usual** on the home page, **What Genie remembers** in `/profile` | [memory.ts](../server/genie/memory.ts) | [memory](../tests/memory.test.mjs), [browser](../web/e2e/memory.spec.ts), [screen](FEATURES.md#memory) | In production only the switch and clearing were tested. The effect on the order of suggestions is shown by tests |
| G3 Live tracking in the chat | [Journey 2](#journey-2-a-complete-order-with-genie), 7 | [orders.ts](../server/routes/orders.ts), [live.ts](../web/src/live.ts) | [tracking](../tests/tracking.test.mjs), [browser](../web/e2e/tracking.spec.ts), smoke, [screen](FEATURES.md#tracking) | |

### Bonus

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| Voice, in and out | `/genie`: microphone, **Send to Genie**. **Read replies aloud** | [voice.tsx](../web/src/voice.tsx), [speech.ts](../web/src/speech.ts) | [voice](../tests/voice.test.mjs), [browser](../web/e2e/voice.spec.ts), [screen](FEATURES.md#voice) | Listens for Indian English only. Needs a browser with speech recognition. Tested with stand-ins, never with a real microphone or phone |
| Hinglish | [Journey 5](#journey-5-everything-else) | [normalize.mjs](../server/genie/normalize.mjs), [lexicon.ts](../server/genie/lexicon.ts) | [hinglish-order](../tests/hinglish-order.test.mjs), smoke, [screen](FEATURES.md#languages) | A few genuine sentences, no measured rate |
| Group order by a shared link | [In 3 minutes](#group-order-in-3-minutes) | [service.ts](../server/groups/service.ts) | [groups](../tests/groups.test.mjs), [browser](../web/e2e/groups.spec.ts), smoke, [screen](FEATURES.md#groups) | The host needs an account |
| Suggestions by time of day | Home page, first list | [daytime.ts](../server/genie/daytime.ts) | [daytime](../tests/daytime.test.mjs), [screen](FEATURES.md#weather) | |
| Suggestions by weather | `/genie`: `Baarish ho rahi hai, kuch accha dikhao` | [weather.ts](../server/weather.ts), [sky.ts](../server/genie/sky.ts) | [weather](../tests/weather.test.mjs), [weatherchat](../tests/weatherchat.test.mjs), [screen](FEATURES.md#weather) | The free weather service does not always answer the host: [state in production](WEATHER.md#in-production-27-december-2026). Your own word about the weather works, and otherwise the time of day counts |

### Additional features

These go beyond the requirements above.

| Feature | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| Meal planner, suggested meals | `/planner`: **Find meals** | [planner.ts](../server/genie/planner.ts) | [planner](../tests/planner.test.mjs), [workspace](../web/e2e/workspace.spec.ts), smoke, [screen](FEATURES.md#planner) | Menus list no portions. One main dish counts for one person |
| Meal planner, own dishes | `/planner`: **Choose my own dishes** | [ownmeal.tsx](../web/src/ownmeal.tsx) | [workspace](../web/e2e/workspace.spec.ts), [screen](FEATURES.md#custom-planner) | |
| Several kitchens, one approval | `/planner`: **Several kitchens**, **Dessert**, **Find meals**, **Review and order** | [plans.ts](../server/orders/plans.ts) | [mealplans](../tests/mealplans.test.mjs), [browser](../web/e2e/mealplans.spec.ts), smoke, [screen](FEATURES.md#multi-kitchen) | One order and one delivery for each kitchen. Not over MCP |
| Dividing the bill of a group | In a group: **Who pays what**, **Change** | [party.ts](../server/groups/party.ts), [sharing.tsx](../web/src/sharing.tsx) | [groups](../tests/groups.test.mjs), [browser](../web/e2e/groups.spec.ts), [screen](FEATURES.md#bill-splitting) | Sums only. No money is collected |
| Readiness of each person in a group | In a group: **I am done** | [service.ts](../server/groups/service.ts) | [group-planning](../tests/group-planning.test.mjs), [screen](FEATURES.md#groups) | Nobody is told outside the page |
| Group chat | In a group: **Chat** | [chat.ts](../server/groups/chat.ts) | [groupchat](../tests/groupchat.test.mjs), smoke, [screen](FEATURES.md#groups) | The page asks every few seconds |
| Repeat an order at today's prices | `/orders`: **Order again** | [repeat.ts](../server/orders/repeat.ts) | [smart](../tests/smart.test.mjs), [browser](../web/e2e/smart.spec.ts), [screen](FEATURES.md#repeat) | Not for group orders |
| Cheaper or faster, and why a dish fits | [Journey 2](#journey-2-a-complete-order-with-genie), at the end | [reasons](../server/genie/tradeoffs.ts), [figures.ts](../server/genie/figures.ts) | [tradeoffs](../tests/tradeoffs.test.mjs), [reasons](../tests/reasons.test.mjs), [screen](FEATURES.md#comparison) | |
| Genie's plan for a group | In a group: **Genie’s plans**, **Work out a plan** | [propose.ts](../server/groups/propose.ts) | [group-planning](../tests/group-planning.test.mjs), [screen](FEATURES.md#groups) | Nobody's food is chosen for them |
| One of several portions exchanged, or a cart moved to another kitchen, in one step | In Genie, with two portions of a dish in the cart: `replace one of them with something cheaper`. Or **Replace** beside a dish for all of its portions | [exchange.ts](../server/genie/exchange.ts), [cart.ts](../server/commerce/cart.ts) | [exchange](../tests/exchange.test.mjs), [cart](../tests/cart.test.mjs), [screen](FEATURES.md#genie) | |
| Hindi letters | [Journey 5](#journey-5-everything-else) | [normalize.mjs](../server/genie/normalize.mjs) | [hindi-allergy](../tests/hindi-allergy.test.mjs), smoke, [screen](FEATURES.md#languages) | Often answered in Hinglish |
| Genie without its model | No switch on the site. Under a reply, **What Genie did** says when rules read it | [unaided.ts](../server/genie/unaided.ts), [controller.ts](../server/genie/controller.ts) | [unaided](../tests/unaided.test.mjs), [fallback](../tests/fallback.test.mjs), [screen](FEATURES.md#tools) | Plain requests only. [91 of 200 new ones](EVALUATION.md#final-evaluation-stage-e), measured before the last corrections |
| Access keys for a person's own assistant | `/connect` | [service.ts](../server/auth/service.ts) | [access](../tests/access.test.mjs), smoke, [screen](FEATURES.md#mcp) | |
| Safety receipt | An order's page: **Safety receipt** | [receipt.ts](../server/orders/receipt.ts) | [smart](../tests/smart.test.mjs), [acceptance](../web/e2e/acceptance.spec.ts), [screen](FEATURES.md#receipt) | A stored record, not signed. Not over MCP |
| Surprise me | Home page: **Surprise me** | [surprise.ts](../server/genie/surprise.ts) | [smart](../tests/smart.test.mjs), [browser](../web/e2e/smart.spec.ts), [screen](FEATURES.md#surprise) | Weights set by hand |
| The same dish compared | `/dish/kadai-paneer#compare` | [food.tsx](../web/src/food.tsx) | [final](../web/e2e/final.spec.ts), [screen](FEATURES.md#comparison) | Portion sizes are not listed |
| History of orders and conversations | `/orders`, and **Earlier** in `/genie` | [Orders.tsx](../web/src/pages/Orders.tsx), [conversations.ts](../server/genie/conversations.ts) | [acceptance](../web/e2e/acceptance.spec.ts), [fresh](../web/e2e/fresh.spec.ts), [screen](FEATURES.md#history) | A guest's ends with the visit |

### Engineering

| Subject | Where | Evidence |
|---|---|---|
| Structure, data model and decisions | [ARCHITECTURE](../ARCHITECTURE.md) | |
| Setup and settings | [SETUP](SETUP.md), deployment of your own copy in [DEPLOYMENT](DEPLOYMENT.md) | |
| Tests | [workflow](../.github/workflows/check.yml) | 665 with a database, 255 without one, 194 in Chrome, on the released commit |
| Deployment and the way back | [RELEASE](RELEASE.md#release-2-as-it-went-27-december) | [smoke](evidence/stage-f-release-2.json) |
| Use of AI while building | [AI usage](AI_USAGE.md) | |

## Three design questions

| Question | Where the answer is |
|---|---|
| Why the `confirmation_id` lives in code | [Who guarantees consent](../ARCHITECTURE.md#who-guarantees-consent-p71d), `place_order` in [service.ts](../server/orders/service.ts), [consent.ts](../server/genie/consent.ts) |
| How Genie decides to ask or to act | [One Genie turn](../ARCHITECTURE.md#2-one-genie-turn), [restrictions.ts](../server/genie/restrictions.ts), [dialogue.ts](../server/genie/dialogue.ts) |
| One failure of the evaluation and what changed | [The misses](EVALUATION.md#the-misses): egg fried rice with an egg allergy. [The correction](EVALUATION.md#corrections-after-the-evaluation-p73b) |

## Known limits

**Of the product**

- **Allergens are what the menus list**: seven kinds, nothing about traces or a shared kitchen. Other allergies are named as unknown and never silently dropped. This is no medical guarantee.
- **A restriction in very unusual words can be missed** in a chat. In the last two first runs on unseen sentences 2 of 18 and then 0 of 16 came through. One saved in the profile holds whatever the words.
- **Genie sometimes asks once more than needed**, mostly when a colourful sentence names a common allergen. That is the careful side of the same rule.
- **Hindi letters may be answered in Hinglish.** Speech is heard as Indian English.

**Of the hosting**

- The free host sleeps, the free model has a daily quota, and the weather comes from a free service that does not always answer.

**Of the evidence**

- **The official 40 ran on two earlier commits**, 33/40 on `accd56d` and 32/40 on `8ffb6b8`, in English, on a laptop. They were not repeated on Release 2.
- **91 of 200 is the result of the rules alone**, with the model switched off, before Stages E2 and E3. It is not the accuracy of Genie.
- **Not tried by us:** the clients Claude Desktop and Cursor. A real phone, and Safari on an Apple device. Speech recognition is tested with a stand-in; reading aloud also by hand in Chrome and Edge.
- **Browsers:** Release 2 passed its 194 tests in Chrome. Firefox (113) and WebKit (110, 3 skipped) last passed in full on `7d62d7a`, the candidate of Release 1.
- **Hostile menu texts:** the test needs the supplied catalogue, which is not in Git, so CI skips it. It runs on a computer that has the data. How the genuine model would read such a text was not measured, because it is never given one.

Everything still open is in the [roadmap](ROADMAP.md#outstanding-checks) and the [acceptance register](FINAL_ACCEPTANCE_REGISTER.md).
