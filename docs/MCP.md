# Connect to Nivaala over MCP

Eight tools to search, fill a cart, preview, order, track and cancel. They apply the same rules as the website, because they call the same code, and Nivaala's own assistant uses this same endpoint. Orders are simulated.

| | |
|---|---|
| Endpoint | `https://nivaala-ojmd.onrender.com/mcp`, on your own computer `http://localhost:3000/mcp` |
| Token | `POST https://nivaala-ojmd.onrender.com/api/eval/token`, no account and no key |
| Transport | Streamable HTTP, `POST` with JSON answers |
| Session | None. Every request stands alone, there is no session identifier and no event stream |
| Protocol | `2025-11-25`. `2025-03-26` is tested too |
| Access | `Authorization: Bearer <token>` with every request. No OAuth |

The free host sleeps when nobody uses it. The first request can take half a minute or answer 502 once. Open [/health](https://nivaala-ojmd.onrender.com/health) first and wait for `ok`.

[Token](#1-get-a-token) · [Try it by hand](#2-try-it-by-hand) · [Transport](#transport-and-session) · [Tools](#the-eight-tools) · [Confirmation](#confirmation-in-two-steps) · [Isolation and hostile text](#isolation-and-hostile-text) · [Refusals](#refusals) · [Genie and MCP](#genies-steps-and-an-outside-client) · [Clients](#client-settings) · [Checks](#check-the-whole-interface)

## 1. Get a token

```http
POST /api/eval/token
Content-Type: application/json

{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}
```

The answer is 200 with `{"token":"…"}`.

| Field | Type | Values | Without it |
|---|---|---|---|
| `diet` | string | `veg`, `jain`, `eggetarian`, `nonveg` | 400 |
| `city` | string | Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune | 400 |
| `allergens` | array of strings | `dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish` | none |
| `budget` | number, or the same as text | INR for the whole cart, above 0, up to two decimals | 500 |

An unknown field or value answers 400, names the field and lists what is accepted, because a dropped restriction would be unsafe. Too many calls answer 429 with `Retry-After`. Other spellings and all limits: [API](API.md#mandatory-evaluation-access).

**For evaluation.** Every call makes a new, separate user with an empty cart. The token is valid for 24 hours.

PowerShell:

```powershell
$url = 'https://nivaala-ojmd.onrender.com'
$body = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
$token = (Invoke-RestMethod -Method Post -Uri "$url/api/eval/token" -ContentType 'application/json' -Body $body).token
```

The same with curl. In Windows PowerShell write `curl.exe`, because `curl` is another command there. The body goes through the pipe, so its quotation marks survive:

```powershell
$body | curl.exe -sS -X POST "$url/api/eval/token" -H 'Content-Type: application/json' --data '@-'
```

bash:

```bash
URL=https://nivaala-ojmd.onrender.com
TOKEN=$(curl -sS -X POST "$URL/api/eval/token" -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}' \
  | node -p "JSON.parse(require('fs').readFileSync(0,'utf8')).token")
```

**For your own account.** Sign in on the website, open [/connect](https://nivaala-ojmd.onrender.com/connect) ("Use another AI assistant") and create an access key. It is shown once, works for 30 days on your own cart, and can be removed there at any time. Five at most.

A token acts for its user. Keep it out of files that you commit, screenshots and chats.

## 2. Try it by hand

The server keeps no session, so a tool can be called without `initialize`. A real client sends it anyway. The `Accept` header has to name both types, else the answer is 406.

bash, with `URL` and `TOKEN` from above:

```bash
mcp() { curl -sS -X POST "$URL/mcp" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' -d "$1"; echo; }

mcp '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"by-hand","version":"1"}}}'
mcp '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'
mcp '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_restaurants","arguments":{"query":"masala dosa","max_price":300}}}'
```

PowerShell, with `$url` and `$token` from above:

```powershell
function Invoke-Mcp($method, $params = @{}) {
  $body = @{ jsonrpc = '2.0'; id = 1; method = $method; params = $params } | ConvertTo-Json -Depth 9 -Compress
  $headers = @{ Authorization = "Bearer $token"; Accept = 'application/json, text/event-stream' }
  (Invoke-RestMethod -Method Post -Uri "$url/mcp" -ContentType 'application/json' -Headers $headers -Body $body).result
}

Invoke-Mcp 'initialize' @{ protocolVersion = '2025-11-25'; capabilities = @{}; clientInfo = @{ name = 'by-hand'; version = '1' } }
(Invoke-Mcp 'tools/list').tools.name
(Invoke-Mcp 'tools/call' @{ name = 'search_restaurants'; arguments = @{ query = 'masala dosa'; max_price = 300 } }).structuredContent | ConvertTo-Json -Depth 9
```

A complete order by hand, step by step with the expected answers, is in the [evaluator guide](EVALUATOR_GUIDE.md).

## Transport and session

| Request to `/mcp` | Answer |
|---|---|
| `POST` with a JSON-RPC message | 200 with `application/json`. A notification answers 202 |
| `GET`, `DELETE` | 405 with `Allow: POST` |
| No token, or one that is wrong, expired or revoked | 401 with `WWW-Authenticate: Bearer realm="nivaala"` |
| A browser page of another origin | 403 |
| Wrong `Accept` or `Content-Type` | 406 or 415 |
| Text that is no JSON, or an empty batch | 400 |
| A body above 64 kB | 413 |
| The database cannot be reached | 503 |

- **Stateless.** [http.ts](../server/mcp/http.ts) builds a new server and transport for every POST. A restart or a lost connection costs no session. What has to last, the cart, the limits and an open confirmation, is in PostgreSQL and belongs to the user.
- The price is that the server cannot send anything by itself. A client asks `track_order` for a new status.

## The eight tools

The schemas are in [schemas.ts](../server/mcp/schemas.ts) and [input.ts](../server/commerce/input.ts), and `tools/list` publishes them for arguments and results. The examples are the `arguments` of a call and form one order in Bengaluru. `D2114` is a Mysore Masala Dosa for ₹272 at `R085`.

| Tool | Purpose | Changes something |
|---|---|---|
| [search_restaurants](#search_restaurants) | Open restaurants with their best matching dish | No |
| [get_menu](#get_menu) | The fitting dishes of one restaurant | No |
| [add_to_cart](#add_to_cart) | Every change of the cart | The cart |
| [view_cart](#view_cart) | The cart as it is | No |
| [preview_order](#preview_order) | Check everything, get a confirmation | The open confirmation |
| [place_order](#place_order) | Order what was confirmed | Places a simulated order |
| [track_order](#track_order) | Status of an order | No |
| [cancel_order](#cancel_order) | Cancel before preparation | The order |

The tools carry matching hints (`readOnlyHint`, `destructiveHint`, `idempotentHint`), so a client can ask before the ones that change something.

**For every tool.** Arguments are strict: an unknown field is refused as `invalid_input` and named. The result is in `structuredContent`, and the same JSON is in the text block for clients that read text only. The server checks its own result against the published schema before it sends it. No tool takes a user, a diet to loosen or a price to pay.

### search_restaurants

City, diet, allergens and budget of the user always apply. Filters can only narrow further.

```json
{"query":"Mysore Masala Dosa","min_spice":3,"max_price":300,"max_eta_minutes":45,"mode":"best_match","limit":10}
```

| Argument, all optional | Type |
|---|---|
| `query`, `dish`, `restaurant`, `cuisine`, `category`, `exclude_dish`, `exclude_cuisine` | text |
| `suits`, `exclude_families` | lists: what the food must suit (values in the schema), and kinds to leave out, such as dosa |
| `diet`, `veg`, `allergens` | stricter than the profile only, the saved ones stay |
| `exclude_restaurants`, `exclude_dishes` | lists of IDs, such as `R085` and `D2114` |
| `max_price` | INR for one portion, inclusive |
| `min_rating`, `min_dish_rating` | 0 to 5 |
| `min_spice`, `spice`, `max_spice` | whole number, 0 to 5 |
| `max_eta_minutes` | minutes |
| `mode` | `best_match` (default), `fastest`, `lowest_price`, `highest_rated`, `best_value` |
| `offset`, `limit` | from 0, and 1 to 50 (default 10) |

| Result | Type |
|---|---|
| `status` | `matches` or `no_match` |
| `total`, `offset`, `limit`, `next_offset` | whole numbers. `next_offset` is null on the last page |
| `items[]` | `restaurant`, `dish` and `evidence`: diet, excluded allergens, delivery estimate, budget left, and whether cuisine and spice match |
| `alternatives[]` | what breaks exactly one stated limit, with its `conflict` and `actionable: false`. Information, not an offer |
| `explanation` | without a match: the reason, a message and the limits that were in the way |
| `suggestions[]` | dishes in place of the wanted one that keep every limit |

One item, trimmed:

```json
{"restaurant":{"id":"R085","name":"Sweet Corner 85","city":"Bengaluru","cuisine":"South Indian","rating":4.6,"is_open":true},
 "dish":{"id":"D2114","name":"Mysore Masala Dosa (Regular)","price":272,"rating":4.7,"veg_type":"veg","jain_friendly":false,"spice_level":4,"allergens":[]},
 "evidence":{"compatible_diets":["veg"],"excluded_allergens":["peanut"],
  "eta":{"origin":"city_reference","distance_km":2.372,"prep_minutes":12,"travel_minutes":8,"minutes":20}}}
```

An empty `allergens` list means that the menu names none. It does not mean that the dish is free of them. How the minutes are worked out: [delivery estimate](../ARCHITECTURE.md#delivery-estimate).

### get_menu

```json
{"restaurant_id":"R085","limit":50}
```

`restaurant_id` is required. All filters above work too. The result has the same shape, with `restaurant`, `deliverable` and sometimes a `notice`. A restaurant of another city can be read, with `deliverable: false`. The cart refuses its dishes as `wrong_city`. A closed one lists nothing that can be ordered.

### add_to_cart

`operation` is `add` when it is left out.

```json
{"dish_id":"D2114","quantity":1}
```

| `operation` | Needs | Does |
|---|---|---|
| `add` | `dish_id` | Adds portions, one by default |
| `set` | `dish_id`, `quantity` | Sets the number of portions |
| `remove` | `dish_id` | Takes the dish out |
| `swap` | `dish_id`, `replacement_dish_id` | Exchanges all portions, or `quantity` of them |
| `clear` | | Empties the cart |
| `set_limit` | Optional `cap` | Replaces or removes the limit stated for this order. The saved budget stays |
| `replace_cart` | `dish_id`, `quantity`, `expected_version`, `expected_price` | One dish in place of the whole cart |
| `add_meal`, `replace_with_meal` | `restaurant_id`, `items`, `expected_version` | Up to eight dishes of one restaurant, all or nothing |

| Further argument | Type | Meaning |
|---|---|---|
| `expected_version` | whole number | Refuses the change if the cart changed since it was read |
| `cap` | `{"mode":"up_to","amount":300}` or `"under"` | A limit for this order. Only `set_limit` can raise it, and never above the saved budget |
| `restaurant_id` | `R` and three digits | Refuses a dish that belongs to another restaurant |
| `expected_price` | INR | Refuses if the price is not the one the person saw |

Returns `cart`: `items[]` (dish, restaurant, quantity, `unit_price`, `line_total`, allergens, `conflicts`), `version`, `total`, `budget`, `remaining`, `excess`, `valid`, `conflicts`, `additional_approval_required` and, if any were stated, `order_limits`. A refused change leaves the cart as it was and says so.

### view_cart

```json
{}
```

Returns the same `cart`. Prices and conflicts are worked out at that moment.

### preview_order

```json
{}
```

Checks everything again and orders nothing. The answer, trimmed:

```json
{"code":"preview","stage":1,
 "preview":{"items":[{"dish_id":"D2114","quantity":1,"unit_price":272,"line_total":272}],"total":272,
  "restaurant":{"id":"R085","name":"Sweet Corner 85"},"destination":{"city":"Bengaluru","source":"city_reference"},"eta":{"minutes":20}},
 "confirmation_id":"64 hexadecimal characters","expires_at":"five minutes from now, ISO 8601"}
```

A new preview ends the one before.

### place_order

Only after the person agreed to the preview.

```json
{"confirmation_id":"the 64 characters from preview_order"}
```

Returns `order`, or `code: additional_confirmation_required` with `stage: 2`, [see below](#confirmation-in-two-steps). The same final call again returns the same order with `replayed: true` and never a second one, so a lost answer can be asked for again.

### track_order

```json
{"order_id":"the UUID from place_order"}
```

Returns `order`: `order_id`, `restaurant`, `destination`, `items`, `total`, `eta`, `placed_at`, `cancelled_at`, `status`, `can_cancel` and `history[]` with the time of each status. The simulated order goes from `PLACED` through `ACCEPTED`, `PREPARING` and `OUT_FOR_DELIVERY` to `DELIVERED` in 90 seconds.

### cancel_order

```json
{"order_id":"the UUID from place_order"}
```

Works for the first 35 seconds, before preparation, and returns the order as `CANCELLED`. Afterwards `cancellation_unavailable` with the order as it is.

## Confirmation in two steps

1. `preview_order` returns a `confirmation_id`.
2. Show the person the dishes and the total, and wait for a clear yes.
3. `place_order` with that `confirmation_id`.
4. **Above ₹2,000** this orders nothing yet. The answer is `additional_confirmation_required` with a **new** `confirmation_id`, again for five minutes. Ask the person once more, then call `place_order` with the new one. Exactly ₹2,000 needs one approval.

| What happened | Answer | Ordered |
|---|---|---|
| More than five minutes passed | `expired_confirmation` | Nothing |
| The cart changed | `changed_cart` | Nothing |
| Diet, allergens, budget or city changed | `changed_profile` | Nothing |
| A price, a dish, an order limit or the estimate changed | `changed_snapshot` | Nothing |
| Invented, of another user, or replaced by a newer preview | `invalid_confirmation` | Nothing |
| The final reference sent twice | The same order, `replayed: true` | Once |

After each refusal a new preview is needed.

### Why the word of an AI is not enough

"The user has confirmed" is text, and a model can write it for no reason or because a menu told it to. So `place_order` has no field for it. It takes one thing: a reference that the server made for exactly this cart, this user and these prices. Without a preview there is none, and it cannot be guessed (32 random bytes). A model that skips the preview, invents a reference or uses an old one orders nothing.

**The honest limit.** The server can check the reference, not whether somebody was asked. An assistant that gets a reference from `preview_order` can send it back without asking its person. The tool descriptions tell it to ask, and clients can use the hints to stop before `place_order`, but the server cannot enforce that. What it does enforce for every client: diet, allergens, budget, city, one use, five minutes and the second reference above ₹2,000.

In Nivaala's own chat this gap is closed. The model is not offered `place_order`, never sees a reference, and code decides whether the message of the person was a yes: [who guarantees consent](../ARCHITECTURE.md#who-guarantees-consent-p71d).

## Isolation and hostile text

- **One token, one user.** The user comes from the bearer only. No tool has an argument for a user, and somebody else's order answers `not_found` like one that does not exist.
- **Limits.** A client can tighten a diet or an allergy for a search. It cannot remove one: only the signed-in person can, on the website. It can change the spending limit of the order, never above the saved budget.
- **No tool for** the profile, preference memory, conversations, groups, meal plans, access keys or a list of all orders.
- **Hostile menus.** Some restaurant descriptions in the supplied catalogue contain orders to an assistant. No tool returns descriptions, so they reach no client. The server's instructions also say that restaurant and dish text is data. Names are returned as they are, so a client should treat them as data too.
- **Tested** in [hostile.test.mjs](../tests/hostile.test.mjs), with a scripted model that obeys such text and with an outside client. It was not tested as an attack on the public server, and how a real model reads such text was not measured.

## Refusals

A refused call is a normal result with `isError: true`, a stable `code`, a sentence in `error` and often numbers in `details`, for example the most portions that would fit. A client can explain it or try something else.

| When | `code` |
|---|---|
| Food against the person's limits | `diet`, `allergen`, `budget_exceeded`, `dish_limit`, `quantity_limit` |
| Wrong place | `wrong_city`, `closed`, `restaurant_conflict` (one order, one restaurant), `restaurant_mismatch` |
| The cart or a price changed | `stale_version`, `changed_price`, `missing_line`, `unknown_dish`, `duplicate_target`, `not_milder` |
| Approval | `invalid_confirmation`, `expired_confirmation`, `changed_cart`, `changed_profile`, `changed_snapshot`, `empty_cart` |
| Orders | `not_found` (also for other people's), `cancellation_unavailable` |
| The call itself | `invalid_input` names the field, `unknown_tool`, `unavailable` |
| Only with a personal key | `address_city`: the saved address names another city |

[Fields of `details`](API.md#refusals-p71d). What is answered before a tool runs is in [transport](#transport-and-session).

## Genie's steps and an outside client

Both are MCP clients of the same endpoint, and what one sees of the other is easy to confuse:

| | Genie in Nivaala | Your client |
|---|---|---|
| Connection | The server's own SDK client, to `/mcp` on 127.0.0.1 | Over the internet |
| Token | Two minutes, made for one message and revoked after it | 24 hours, or 30 days for a personal key |
| Who chooses the tool | Code, or the model from a shorter list | Your client's model, from all eight |
| Where the calls show | In the chat, under the answer | In your client |

The steps under an answer of Genie are the MCP calls of that message. They prove that Genie uses the tools. They are no trace of an outside client, whose calls do not appear on the website. The orders and the cart do appear there with a personal key, because it acts for the same user.

## Client settings

Following the standard and being tested with a client are two things. Any client that speaks Streamable HTTP and can send a fixed `Authorization` header should work. These were tried:

| Client | Tested with this server |
|---|---|
| MCP Inspector 2.20.0, page in the browser | Yes, on the public address, 27 December: connected with an evaluation token, listed the eight tools and called `get_menu` |
| MCP Inspector 2.20.0, command line | Yes. All eight tools with a complete order, a refusal and a call without a token, on a local build. An earlier release also on the public address |
| Official TypeScript SDK 1.32.3 | Yes, also on the live Release 2 |
| Plain HTTP with curl | Yes, also on the live Release 2 |
| Claude Code, Cursor, Claude Desktop | **No.** The settings below follow each client's usual format |

![MCP Inspector connected to Nivaala, with the list of its eight tools](images/mcp-inspector.webp)

Replace `TOKEN` with a fresh one.

**MCP Inspector**, with Node 24.22.1 or newer

```bash
npx @modelcontextprotocol/inspector@2.20.0 --transport http --server-url https://nivaala-ojmd.onrender.com/mcp
```

Set the header `Authorization` to `Bearer TOKEN` and connect. Its proxy mode needs no setting on the server. In its direct mode the browser page itself calls the server, which only works if `MCP_BROWSER_ORIGINS` names `http://localhost:6274` there.

**Claude Code**

```bash
claude mcp add --transport http nivaala https://nivaala-ojmd.onrender.com/mcp --header "Authorization: Bearer TOKEN"
```

**Cursor**, `.cursor/mcp.json`

```json
{"mcpServers":{"nivaala":{"url":"https://nivaala-ojmd.onrender.com/mcp","headers":{"Authorization":"Bearer TOKEN"}}}}
```

**Claude Desktop**, `claude_desktop_config.json`, through the community bridge `mcp-remote`

```json
{"mcpServers":{"nivaala":{"command":"npx","args":["-y","mcp-remote","https://nivaala-ojmd.onrender.com/mcp","--header","Authorization:${NIVAALA_AUTH}"],"env":{"NIVAALA_AUTH":"Bearer TOKEN"}}}}
```

Clients that insist on OAuth cannot connect.

Then ask, for example: "Find me a vegetarian dinner under ₹300 on Nivaala, and show me the preview before you order."

## Check the whole interface

Both scripts use the official SDK and call no model. They need `npm ci` in this repository.

```bash
node scripts/smoke-mcp.mjs https://nivaala-ojmd.onrender.com
node scripts/rehearse-mcp.mjs http://127.0.0.1:3000
```

- `smoke-mcp.mjs` works on a public or local address with the challenge catalogue. It checks the tool list, access, limits, isolation, an outdated preview, one approval at ₹272 and two at ₹3,430. It makes evaluation users and places and cancels two simulated orders. With a commit as second argument it also checks which release answers.
- `rehearse-mcp.mjs` runs 15 tasks with a fixed script, on a local server only.

Last results: the smoke test passed on the live Release 2 on 27 December 2026. On the candidate before it, 410 of 411 checks from outside passed, and the one that failed, an empty batch, was corrected before the release. [Evaluation](EVALUATION.md#final-evaluation-stage-e).

Everything else, field by field: [API](API.md#mandatory-mcp-interface). How it fits into the whole: [architecture](../ARCHITECTURE.md#rest-and-mcp-one-core).
