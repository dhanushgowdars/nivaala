# Connect to Nivaala over MCP

Eight tools to search, fill a cart, preview, order, track and cancel. They apply the same rules as the website, because they call the same code. Orders are simulated.

| | |
|---|---|
| Endpoint | `https://nivaala-ojmd.onrender.com/mcp`, on your own computer `http://localhost:3000/mcp` |
| Transport | Streamable HTTP, `POST` with JSON answers. No session identifier, no event stream: `GET` and `DELETE` answer 405 |
| Protocol | `2025-11-25`. `2025-03-26` is tested too |
| Access | `Authorization: Bearer <token>` with every request. No OAuth |

The free host sleeps when nobody uses it. The first request can take half a minute or answer 502 once. Open [/health](https://nivaala-ojmd.onrender.com/health) first and wait for `ok`.

[Token](#1-get-a-token) · [Try it by hand](#2-try-it-by-hand) · [Tools](#the-eight-tools) · [Confirmation](#confirmation-in-two-steps) · [Refusals](#refusals) · [Client settings](#client-settings) · [Checks](#check-the-whole-interface)

## 1. Get a token

**For evaluation.** No account and no key. Every call makes a new, separate user with an empty cart. The token is valid for 24 hours. `diet` and `city` are required. Without `allergens` none are assumed, without `budget` ₹500.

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

| Field | Values |
|---|---|
| `diet` | `veg`, `jain`, `eggetarian`, `nonveg` |
| `city` | Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune |
| `allergens` | `dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish` |
| `budget` | INR for the whole cart, up to two decimals |

An unknown value answers 400 and names the field, because a dropped restriction would be unsafe. [Limits and all details](API.md#mandatory-evaluation-access).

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

Every result is in `structuredContent`, and the same JSON is in the text block for clients that read text only.

## The eight tools

The examples are the `arguments` of a call and form one order in Bengaluru. `D2114` is a Mysore Masala Dosa for ₹272 at `R085`. `tools/list` publishes the full JSON Schemas of arguments and results.

### search_restaurants

Open restaurants, each with its best matching dish. City, diet, allergens and budget of the user always apply.

```json
{"query":"Mysore Masala Dosa","min_spice":3,"max_price":300,"max_eta_minutes":45,"mode":"best_match","limit":10}
```

Also: `dish`, `restaurant`, `cuisine`, `category`, `suits`, `veg`, extra `allergens`, `exclude_dish`, `exclude_cuisine`, `min_rating`, `spice`, `max_spice`, `offset`. `mode` is `best_match`, `fastest`, `lowest_price`, `highest_rated` or `best_value`. Returns `status` (`matches` or `no_match`), `items`, `total` and `next_offset`. Without a match `explanation` says why, and `suggestions` keep every limit. `alternatives` break a stated limit and cannot be ordered as they are.

### get_menu

The dishes of one restaurant that fit the user. Takes the filters above too.

```json
{"restaurant_id":"R085","limit":50}
```

A restaurant of another city can be read, with `deliverable: false`. The cart refuses its dishes.

### add_to_cart

Every change of the cart. `operation` is `add` when it is left out.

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

`cap` is a limit for this order, such as `{"mode":"up_to","amount":300}`. `expected_version` refuses the change if the cart changed since it was read. Returns the cart with prices, total, limit, conflicts and `version`. A refused change leaves the cart as it was.

### view_cart

```json
{}
```

### preview_order

Checks everything again and orders nothing. Returns `preview`, `confirmation_id` and `expires_at`. A new preview ends the one before.

```json
{}
```

### place_order

Only after the person agreed to the preview.

```json
{"confirmation_id":"the 64 characters from preview_order"}
```

Returns `order`, or `code: additional_confirmation_required`, [see below](#confirmation-in-two-steps). The same final call again returns the same order with `replayed: true` and never a second one.

### track_order

```json
{"order_id":"the UUID from place_order"}
```

Returns status, history, estimated time and `can_cancel`. The simulated order goes from `PLACED` through `ACCEPTED`, `PREPARING` and `OUT_FOR_DELIVERY` to `DELIVERED` in about 90 seconds.

### cancel_order

```json
{"order_id":"the UUID from place_order"}
```

Works for the first 35 seconds, before preparation. Afterwards `cancellation_unavailable` with the order as it is.

## Confirmation in two steps

1. `preview_order` returns a `confirmation_id`. It is valid for **five minutes**, for this user, this cart and these prices only.
2. Show the person the dishes and the total, and wait for a clear yes.
3. `place_order` with that `confirmation_id`.
4. **Above ₹2,000** this orders nothing yet. The answer is `additional_confirmation_required` with a **new** `confirmation_id`, again for five minutes. Ask the person once more, then call `place_order` with the new one. Exactly ₹2,000 needs one approval.

The server can check the reference, not whether somebody was asked. An external client is responsible for asking. In Nivaala's own chat the code of the server does it: [who guarantees consent](../ARCHITECTURE.md#who-guarantees-consent-p71d).

## Refusals

A refused call is a normal result with `isError: true`, a stable `code`, a sentence in `error` and often numbers in `details`, for example the most portions that would fit.

| When | `code` |
|---|---|
| Food against the person's limits | `diet`, `allergen`, `budget_exceeded`, `dish_limit`, `quantity_limit` |
| Wrong place | `wrong_city`, `closed`, `restaurant_conflict` (one order, one restaurant), `restaurant_mismatch` |
| The cart or a price changed | `stale_version`, `changed_price`, `missing_line`, `unknown_dish`, `duplicate_target`, `not_milder` |
| Approval | `invalid_confirmation`, `expired_confirmation`, `changed_cart`, `changed_profile`, `changed_snapshot`, `empty_cart` |
| Orders | `not_found` (also for other people's), `cancellation_unavailable` |
| The call itself | `invalid_input` names the field, `unknown_tool`, `unavailable` |
| Only with a personal key | `address_city`: the saved address names another city |

Before a tool runs: 401 without a valid token, 403 from a browser page of another origin, 406 and 415 for wrong headers, 400 for text that is no JSON. [Fields of `details`](API.md#refusals-p71d).

## Client settings

Replace `TOKEN` with a fresh one.

| Client | Tested with this server |
|---|---|
| MCP Inspector 2.20.0 | Yes, also on the public address |
| Official TypeScript SDK 1.32.3 | Yes, also on the public address |
| Plain HTTP | Yes, on a local build |
| Claude Code, Cursor, Claude Desktop | **No.** The settings follow each client's usual format |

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

**MCP Inspector**, with Node 24.22.1 or newer

```bash
npx @modelcontextprotocol/inspector@2.20.0
```

Choose Streamable HTTP, enter the endpoint, and set the header `Authorization` to `Bearer TOKEN`. Its proxy mode needs no setting on the server. In its direct mode the browser page itself calls the server, which only works if `MCP_BROWSER_ORIGINS` names `http://localhost:6274` there.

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

Everything else, field by field: [API](API.md#mandatory-mcp-interface).
