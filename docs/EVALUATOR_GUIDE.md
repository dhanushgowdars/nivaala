# Evaluator guide

For somebody who sees Nivaala for the first time. Nivaala is a food ordering website with an assistant called Genie and an MCP server. All three use the same menus, limits and approvals.

| | |
|---|---|
| Website | https://nivaala-ojmd.onrender.com |
| MCP endpoint | https://nivaala-ojmd.onrender.com/mcp |
| Release | `release-2`, commit `38a2462`, live since 27 December 2026 |

[Before you start](#before-you-start) · [Quick start](#quick-start-about-7-minutes) · [MCP](#mcp-in-3-minutes) · [Requirement map](#requirement-map) · [Known limits](#known-limits)

## Before you start

- **The first page can take half a minute.** The free host sleeps when nobody uses it. [/health](https://nivaala-ojmd.onrender.com/health) answers `{"status":"ok"}` when it is awake. If you see a 502, reload once.
- **No email is needed.** Every guest visit is a separate person with their own cart and orders, for 24 hours. There is no shared demo login. An account takes any email address and a password of 12 characters, and no mail is sent.
- **Only an account can host a group order.** Guests can join one.
- **Orders, cooking, delivery and payment are simulated.** Nobody is charged. A delivery plays in about 90 seconds, whatever the estimate says. Kitchens and dishes come from the supplied dataset.
- **The model has a daily quota.** Production allows 90 calls a day, 30 of them for one person, and keeps 18 for users of the evaluation token. After that Genie says so, and plain requests go on by rules. MCP calls use no model.

## Quick start, about 7 minutes

Wording and dishes of Genie's answers can differ from the text here. What must hold is in the last column.

| | Where and what | What you should see |
|---|---|---|
| 1 | [/welcome](https://nivaala-ojmd.onrender.com/welcome): press **Try as a guest**. City **Bengaluru**, I eat **Vegetarian**, tick no allergen. Press **Show me food** | The home page for Bengaluru |
| 2 | Press the city name at the top. Address: `12 5th Main Road, Indiranagar`. Press **Deliver here** | The address in the top bar. Without one nothing can be ordered |
| 3 | [/genie](https://nivaala-ojmd.onrender.com/genie), type: `I am allergic to peanuts. Find me something spicy and filling under 300 for tonight` | Tool steps while it works, then vegetarian dishes up to ₹300. None lists peanut |
| 4 | `Add the first one and show me the preview` | A bill with dish, kitchen and total, and the words that nothing is ordered yet |
| 5 | `looks good` | **No order.** Genie asks for a clear yes |
| 6 | `yes` | One simulated order is placed |
| 7 | Stay on the page, or press **Track order** | Placed, accepted, cooking, on the way, delivered. The steps appear without a reload |
| 8 | [/profile](https://nivaala-ojmd.onrender.com/profile): under Food limits set **Most for one order** to 4000 and press **Save food limits**. Open [/restaurant/R073](https://nivaala-ojmd.onrender.com/restaurant/R073?find=jeera), add **Jeera Rice (Regular)** at ₹409, set it to 5, then [/checkout](https://nivaala-ojmd.onrender.com/checkout) | The button says **Approve ₹2,045**. After it: "One more yes for a large order", and nothing is placed yet. **Yes, place this ₹2,045 order** places it |
| 9 | [/genie](https://nivaala-ojmd.onrender.com/genie), **New conversation**: `Teekha veg dikhao, 300 se kam, moongfali nahi` | Spicy vegetarian dishes under ₹300 without listed peanut, answered in Hinglish |
| 10 | **New conversation**: `मुझे मूंगफली से एलर्जी है, 300 रुपये तक कुछ तीखा खाना दिखाओ` | The same limits, kept from Hindi letters. The answer may come in Hinglish |
| 11 | `I can't have dairy, show me paneer` | No paneer dish is offered, because every paneer dish on the menus lists dairy. Genie gives the reason |

The dairy limit of step 11 stays for this visit. To see dairy dishes again, press **Change** beside the limits shown in Genie, then **Remove** beside dairy.

If Genie asks whether an amount is for one dish or for the whole order, answer `one dish`.

**How an answer was made:** open **What Genie did** under a reply. With **Show technical details** on, in the [profile](https://nivaala-ojmd.onrender.com/profile), it names the model, or says that none was used, and every MCP call with its arguments. The page [/tour](https://nivaala-ojmd.onrender.com/tour) sends similar sentences by button.

## MCP in 3 minutes

Clients, schemas and refusals are in [MCP](MCP.md) and in the [API contract](API.md#mandatory-mcp-interface).

**1. A token.** Each call creates a new user with this profile. It works for 24 hours and needs no key.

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
node scripts/smoke-mcp.mjs https://nivaala-ojmd.onrender.com 38a24625c5c10b2c576482f95451eed0a2793ba7
```

It creates test users, places two simulated orders and cancels them. The commit is optional. If a newer one is live, take it from the header `x-release-commit` of `/health`.

## Requirement map

"Try it" names a page of the website, or MCP. Tests with a scripted model prove the rules in code and say nothing about how a genuine model behaves. What each number means is in the [evaluation](EVALUATION.md#what-was-measured-and-what-each-number-means). "Smoke" is the [check of Release 2 in production](RELEASE.md#release-2-as-it-went-27-december), with its [data](evidence/stage-f-release-2.json).

### Fixed interface

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| Test token for a new user with a profile | [MCP, step 1](#mcp-in-3-minutes) | [accounts.ts](../server/routes/accounts.ts), [input.ts](../server/auth/input.ts) | [accounts](../tests/accounts.test.mjs), smoke | 120 tokens a minute for one address, 300 in all |
| Eight tools at `/mcp` with a bearer token | [MCP, step 2](#mcp-in-3-minutes) | [tools.ts](../server/mcp/tools.ts), [http.ts](../server/mcp/http.ts) | [mcp](../tests/mcp.mjs), [410 of 411](evidence/stage-e-mcp.json), [screen](FEATURES.md#mcp) | Clients that need OAuth cannot connect |

### M1 Accounts and profile

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| Sign up and sign in | `/welcome`: **Create an account** | [service.ts](../server/auth/service.ts) | [accounts](../tests/accounts.test.mjs), [journeys](../web/e2e/journeys.spec.ts), smoke | No password reset by mail |
| Profile: address, diet, allergens, budget | `/profile`: **Save food limits**, **Change address** | [accounts.ts](../server/routes/accounts.ts) | [accounts](../tests/accounts.test.mjs), [limits](../tests/limits.test.mjs) | Seven allergens, as on the menus. An address is not looked up |
| Carts and orders belong to one person | Two private windows, or two tokens | [cart.ts](../server/commerce/cart.ts), [schema.ts](../server/db/schema.ts) | [mcp](../tests/mcp.mjs), [accounts](../tests/accounts.test.mjs), smoke | |

### M2 Commerce

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| Search by cuisine, diet, price, rating, time | `/explore` | [search.ts](../server/commerce/search.ts) | [catalogue](../tests/catalogue.test.mjs), [search](../tests/search.test.mjs), [screen](FEATURES.md#explore) | |
| Delivery time from cooking and distance | Any dish: **Estimated time** | [search.ts](../server/commerce/search.ts) | [catalogue](../tests/catalogue.test.mjs) | From the city centre on the website. An estimate |
| Menus and carts | `/restaurant/R073`, **Your order** | [catalogue.ts](../server/routes/catalogue.ts), [cart.ts](../server/commerce/cart.ts) | [cart](../tests/cart.test.mjs) | One kitchen for each order |
| Order from placed to delivered, by a simulator | `/orders/…` after an order | [service.ts](../server/orders/service.ts) | [orders](../tests/orders.mjs), smoke, [screen](FEATURES.md#tracking) | About 90 seconds, simulated |
| A closed kitchen takes no order | `/restaurant/R013` in Bengaluru | [cart.ts](../server/commerce/cart.ts) | [cart](../tests/cart.test.mjs), [mcp](../tests/mcp.mjs) | Open or closed is a fixed field of the dataset |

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
| Orders in plain language with the same tools | [Quick start](#quick-start-about-7-minutes), 3 to 6 | [controller.ts](../server/genie/controller.ts), [mcp.ts](../server/genie/mcp.ts) | [33/40 and 32/40, both on older commits](EVALUATION.md#status), smoke, [screen](FEATURES.md#genie) | The 40 were not run on the released code |
| Changes over several messages | `/genie`: add a dish, `make it two`, `find something less spicy` | [exchange.ts](../server/genie/exchange.ts), [refer.ts](../server/genie/refer.ts) | [conversation](../tests/conversation.test.mjs), [exchange](../tests/exchange.test.mjs) | |
| One question when a request is unclear | `/genie`: `something nice` | [dialogue.ts](../server/genie/dialogue.ts), [controller.ts](../server/genie/controller.ts) | [conversation](../tests/conversation.test.mjs), [official 40](evidence/stage-e-official-40.json) | Sometimes a question too many |
| Preview, then a clear yes | Quick start, 4 to 6 | [consent.ts](../server/genie/consent.ts) | [consent](../tests/consent.test.mjs), [release-gate](../tests/release-gate.test.mjs), smoke, [screen](FEATURES.md#checkout) | |

### M5 Rules in code

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| Never a listed allergen, never against the diet | Quick start, 11 | [cart.ts](../server/commerce/cart.ts), [restrictions.ts](../server/genie/restrictions.ts) | [limits](../tests/limits.test.mjs), [restrictions](../tests/restrictions.test.mjs), smoke, [screen](FEATURES.md#guardrails) | Saved limits always hold. One said in unusual words [can be missed](EVALUATION.md#limits-that-remain). Traces are not on the menus |
| Budget kept | MCP, call 3 twice | [limits.ts](../server/commerce/limits.ts) | [mcp](../tests/mcp.mjs), [limits](../tests/limits.test.mjs), smoke | |
| Second approval above ₹2,000 | Quick start, 8 | [service.ts](../server/orders/service.ts) | [mcp](../tests/mcp.mjs), [journeys](../web/e2e/journeys.spec.ts), smoke | |
| Instructions hidden in restaurant data have no effect | `get_menu` with `R007`: the answer has no description | [search.ts](../server/commerce/search.ts), [schemas.ts](../server/mcp/schemas.ts) | [hostile](../tests/hostile.test.mjs), [MCP check](evidence/stage-e-mcp.json) | Descriptions are withheld. How the genuine model would read one is not measured |

### M6 Evaluation

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| A script for at least 25 intents with success, violations, tool calls, time and cost | `npm run evaluate -- --scripted --intents all`, needs a local PostgreSQL and the dataset | [evaluation](../scripts/evaluation/run.mjs) | [32/40](evidence/stage-e-official-40.json), [33/40](evidence/p7.3-gpt-oss-120b.json), [method](EVALUATION.md) | Older commits, English only, on a laptop. `--scripted` tests the runner, not a model |

### Good to have

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| G1 Streaming with visible tool calls | Any request to Genie, then **What Genie did** | [streaming.ts](../server/genie/streaming.ts) | [streaming](../tests/streaming.test.mjs), [stream](../web/e2e/stream.spec.ts), [screen](FEATURES.md#genie) | Tool steps arrive live. The text comes in one go at the end |
| G2 Memory of past orders | After two similar deliveries: **Your usual** on the home page, **What Genie remembers** in `/profile` | [memory.ts](../server/genie/memory.ts) | [memory](../tests/memory.test.mjs), [browser](../web/e2e/memory.spec.ts), [screen](FEATURES.md#memory) | In production only the switch and clearing were tested. The effect on the order of suggestions is shown by tests |
| G3 Live tracking in the chat | Quick start, 7 | [orders.ts](../server/routes/orders.ts), [live.ts](../web/src/live.ts) | [tracking](../tests/tracking.test.mjs), [browser](../web/e2e/tracking.spec.ts), smoke, [screen](FEATURES.md#tracking) | |

### Bonus

| Requirement | Try it | Code | Evidence | Limits |
|---|---|---|---|---|
| Voice, in and out | `/genie`: microphone, **Send to Genie**. **Read replies aloud** | [voice.tsx](../web/src/voice.tsx), [speech.ts](../web/src/speech.ts) | [voice](../tests/voice.test.mjs), [browser](../web/e2e/voice.spec.ts), [screen](FEATURES.md#voice) | Listens for Indian English only. Needs a browser with speech recognition. Tested with stand-ins, never with a real microphone or phone |
| Hinglish | Quick start, 9 | [normalize.mjs](../server/genie/normalize.mjs), [lexicon.ts](../server/genie/lexicon.ts) | [hinglish-order](../tests/hinglish-order.test.mjs), smoke, [screen](FEATURES.md#languages) | A few genuine sentences, no measured rate |
| Group order by a shared link | [How](#group-order-in-3-minutes) | [service.ts](../server/groups/service.ts) | [groups](../tests/groups.test.mjs), [browser](../web/e2e/groups.spec.ts), smoke, [screen](FEATURES.md#groups) | The host needs an account |
| Suggestions by time of day | Home page, first list | [daytime.ts](../server/genie/daytime.ts) | [daytime](../tests/daytime.test.mjs) | |
| Suggestions by weather | `/genie`: `Baarish ho rahi hai, kuch accha dikhao` | [weather.ts](../server/weather.ts), [sky.ts](../server/genie/sky.ts) | [weather](../tests/weather.test.mjs), [weatherchat](../tests/weatherchat.test.mjs), [screen](FEATURES.md#weather) | On 27 December production had **no weather report** for any city. Your own word about the weather works, and otherwise the time of day counts |

#### Group order in 3 minutes

1. As a guest press **Create an account to keep it** in `/profile`. Then open `/groups` and press **Start a group order**.
2. Choose a kitchen, press **Start the group**, then **Copy link**.
3. Open the link in a private window. Choose what you eat, press **Join the group** and add food from the **Menu**.
4. There, press **See my food and say I am done**, then **I am done**.
5. As the host add food too, open **Final review** and press **Lock and review**. Check out and approve. Only the host can do that.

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

## Known limits

- **The official 40 did not run on the released code.** The last results are 33/40 on `accd56d` and 32/40 on `8ffb6b8`, English only, on a laptop.
- **A limit in unusual words can be missed.** At the last two first runs on unseen sentences 2 of 18 and then 0 of 16 came through. Save a diet or an allergy in the profile, and it holds whatever the words.
- **Genie sometimes asks once more than needed**, mostly when a colourful sentence names a common allergen.
- **Without the model** Genie reads plain requests only. In a test with 200 new requests it got 91 right.
- **No weather report in production** on 27 December. The cause is not confirmed.
- **The text of an answer appears at once** and not word by word.
- **Hindi letters may be answered in Hinglish.** Speech is heard as Indian English only.
- **Not tested:** real phones, real microphones, Claude Desktop, Cursor.
- **Seven allergens** are on the menus and nothing about traces. Other allergies are named as unknown and never silently dropped.

Everything still open is in the [roadmap](ROADMAP.md#outstanding-checks) and the [acceptance register](FINAL_ACCEPTANCE_REGISTER.md).
