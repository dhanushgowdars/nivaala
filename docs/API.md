# Twiggy Genie API contract

This describes the released code: **Release 2**, `38a2462`, live since 27 December 2026. `/health` may name a later commit that changed documents only. Marks such as (P7.4A) name the step in which something was built. To connect a client, begin with [MCP](MCP.md).

**Implemented in P1a.** `GET /health` returns HTTP 200 and `{"status":"ok"}` with JSON content type. It checks HTTP liveness and requires no credentials. Unknown paths return HTTP 404 and `{"error":"Not found"}`. Unexpected handler failures before headers are sent return HTTP 500 and `{"error":"Internal server error"}`. Every response has an `X-Request-Id`, which matches the server's error log line. A client may send its own UUID in that header.

**P1b** GET /ready asks the database for the columns of the newest migration, so code that runs before its migration is not ready (P7.4A). It returns HTTP 200 with `{"status":"ready"}` or HTTP 503 with `{"status":"unavailable"}` if unconfigured or unreachable.

Accounts, evaluation access, catalogue, cart, orders and the MCP interface are implemented.

## Browser accounts

POST /api/auth/signup with Content-Type application/json and X-Nivaala set to 1. Send the same headers on all browser mutations. Use same-origin requests. Example body follows.

~~~json
{"email":"demo@example.org","password":"replace-with-a-random-password","profile":{"address":"Example street","city":"Bengaluru","latitude":12.9716,"longitude":77.5946,"diet":"veg","allergens":["peanut"],"budget":500}}
~~~

Signup returns 201 with id and normalized email. POST /api/auth/login takes only email and password (12–256 characters) and returns the same fields with 200. Both set a 24-hour HttpOnly SameSite=Lax cookie, Secure in production. GET /api/auth/me returns that identity. POST /api/auth/logout takes {} and revokes the current session with 204.

Latitude and longitude are optional at signup, but must be sent together. Without them the city's reference point is used and every ETA says `origin: city_reference`, which means approximate. With them the ETA says `profile`. A point that is nearer to another supported city, or more than about 130 km from this one, returns 400. Changing the city or the address without a new point returns to the reference point, so a location never stays behind in the old city. Changing the city without an address also clears the address (P7.2C), so an old street is never shown under a new city. An address sent in the same request is kept.

`name` is an optional display name in the signup profile and in PATCH (8E.1B): 1 to 40 letters of any script, digits, spaces, dots, hyphens and apostrophes, beginning with a letter. `null` removes it, and GET leaves it out when there is none. `/api/eval/token` and MCP do not know it.

GET /api/profile returns the profile shape above. PATCH /api/profile accepts a nonempty subset and returns the updated profile. Address is 1–500 trimmed characters. Latitude and longitude use signed degrees within ±90 and ±180. Budget is positive INR up to 21474836.47 with at most two decimals. Unknown fields and unsupported allergens fail validation. Moongfali and peanuts map to peanut. Tree nuts maps to tree_nut.

**An address that names another city (P7.4A).** Signup and PATCH /api/profile answer 409 and save nothing when the address names a city other than the delivery city:

~~~json
{"code":"address_city","names":"Mumbai","served":true,"error":"Nothing was saved. The address names Mumbai, and the delivery city is Pune. …"}
~~~

No confirmation gets past this (9D). `address_confirmed` is still accepted, so older clients do not break, and it changes nothing: the address is corrected, or another delivery city is chosen. An address that was saved before that rule answers `address_city` at every preview and order, in REST, MCP and Genie, until it is corrected, and its profile carries `address_names: {name, served}`. Other profile changes are not blocked. The check compares names in the text with a short list (`server/auth/place.ts`). It does not show that an address exists or lies in the city, and it misses places that are not in the list, streets, areas and PIN codes.

**Website and evaluator.** The site, its REST routes for an ordinary session and Genie also need a usable street address, else `address_missing`. A user of `POST /api/eval/token` and an assistant with a personal access key work with the city alone. No MCP tool has a new or required argument for an address.

Errors use an error string with 400 invalid input, 401 invalid credentials or session, 403 missing mutation header, 409 duplicate email or address_city, 413 oversized body, 415 unsupported media, 429 throttled or 503 unconfigured database.

**An order from the site needs a street (9C).** `POST /api/orders/preview`, `POST /api/orders`, and those of groups and plans answer 409 `address_missing` in a browser session while the profile has no usable address. A city name, a postcode or a few letters are none. Evaluation tokens and personal access keys are not asked for one.

### Guests, limits and access keys (P7)

| Route | Body and result |
|---|---|
| POST /api/auth/guest | `{"city","diet","allergens","budget"}`. 201 and a 24-hour session. `/api/auth/me` then has `email: null`. Signing up during the visit keeps the same user |
| GET /api/limits | `{"saved":{…},"order":{"allergens":[],"diet"?,"max_total"?,"max_dish_price"?}}` |
| PATCH /api/limits | Any of the `order` fields. `null` removes one, an array replaces the allergens. An amount above the profile budget is stored but has no effect, because the lower one always applies. Session cookie only |
| GET /api/memory | `{"enabled":true,"since":null,"orders":3,"cuisines":[{"name":"South Indian","orders":3}],"spice"?:{"level":"mild","orders":3},"dishes":[{"name":"Masala Dosa","orders":2}]}`. What delivered orders say about taste (8C). Empty while it is off. Session cookie only, as for the next two |
| PATCH /api/memory | `{"enabled":false}` or `true`. Returns the same shape |
| DELETE /api/memory | Orders placed until now no longer count. They stay in the history. Returns the same shape |
| GET /api/keys, POST /api/keys, DELETE /api/keys/:id | Access keys for `/mcp`. POST `{"label"}` returns the token once. 30 days, five at most. Deleting works on the next request |

## Mandatory evaluation access

Public JSON POST requires no cookie or custom header. Success returns 200. Use Authorization with Bearer and the returned token for MCP access. Tokens expire after 24 hours. The reference coordinates (latitude, longitude) are Bengaluru (12.9716, 77.5946), Mumbai (19.076, 72.8777), Delhi (28.6139, 77.209), Hyderabad (17.385, 78.4867), Chennai (13.0827, 80.2707) and Pune (18.5204, 73.8567).

`POST /api/eval/token` accepts JSON. Each call creates a new isolated evaluation user even with the same body.

~~~json
{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}
~~~

~~~json
{"token":"<fresh-bearer>"}
~~~

For this endpoint only, a missing `budget` means ₹500 and missing `allergens` means none. Diet and city ignore case, spaces, hyphens and underscores, so `Non-Veg` works. Also accepted: vegetarian, pure veg, non-vegetarian, eggitarian, Bangalore, Bombay, New Delhi, Madras and Poona. Diet and city are required. Unknown values such as `vegan` or the allergen `nuts` return 400, because dropping a restriction would be unsafe. A budget may also be a plain decimal string such as "500" or "299.99". Signs, units, exponents and a third decimal return 400, and so do `null` and extra fields.

A 400 names what to correct and never repeats a value it was sent:

~~~json
{"code":"invalid_input","error":"No token was issued. Correct allergens.0.","issues":[{"field":"allergens.0","message":"Send an array of accepted allergens, or [] for none.","accepted":["dairy","gluten","soy","peanut","tree_nut","egg","shellfish"]}]}
~~~

**Limits (P7.4A).** No key or account is needed. Beyond these limits the answer is 429 with a `Retry-After` header, and no user is made:

~~~json
{"code":"rate_limited","retry_after":1,"error":"No token was issued, because too many were asked for in a short time. Try again in 1 second. A token already issued works for 24 hours."}
~~~

| Limit | Default | Setting | Why |
|---|---|---|---|
| One client (IPv4 address, or IPv6 /64) | 120 a minute, all at once if wanted | `EVAL_TOKENS_PER_MINUTE` | Three complete runs of the 40 intents with a new token each, at the same moment. A refused caller waits half a second for the next token |
| Whole service | 300 a minute | `EVAL_TOKENS_PER_MINUTE_TOTAL` | Two clients at their limit still leave room. Five database connections are shared with the shop |
| Users made in 24 hours | 5,000 | `EVAL_USERS_PER_DAY` | 125 runs of 40. A user without activity took about 0.6 kB in a local measurement, so about 3 MB a day |

The body limit is 16 KiB (413). The two limits per minute are kept in memory for one process. A setting that is not a whole number from 1 to 9,999,999 is ignored and named in the log. The log line of a refusal holds the limit that was reached and the number of forwarded addresses, never a token, a body or an address.

A misspelled field such as `allergies` is reported, not ignored, because it may be a restriction. Text that is not JSON returns 400 with `error` only.

Use veg, jain, eggetarian or nonveg. Support Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune. Allergen vocabulary includes dairy, gluten, soy, peanut, tree_nut, egg and shellfish. Normalize known synonyms. Clarify unsupported exclusions. The evaluation profile omits coordinates, so use documented deterministic city reference points and include the origin in ETA metadata. For normal profiles store address and chosen coordinates. Never derive identity from a tool argument.

### Fair use of the model (8E.3A)

In any 24 hours, for each provider, counted in PostgreSQL before a request is sent, retries included:

| Limit | Default | Setting |
|---|---|---|
| All calls | 500, in production 90 | `AI_DAILY_CALLS` |
| One guest or account | A third of all | `AI_PERSON_DAILY_CALLS` |
| Left for evaluation users, who have no share of their own | A fifth of all | `AI_EVALUATION_CALLS` |
| Guests of one network together | Twice the share of one person | In memory only, no address is stored, a restart forgets it |

Who reaches a limit is told which one, and Genie goes on without the model. This keeps one person from using up the day. It is no protection against somebody who makes many identities from many networks: `/api/eval/token` is open to everybody, as the challenge asks. The ceiling for all is what holds then.

## Mandatory MCP interface

Connect to the [public MCP endpoint](https://nivaala-ojmd.onrender.com/mcp) over Streamable HTTP. Send `Authorization: Bearer <fresh-token>`, `Content-Type: application/json` and `Accept: application/json, text/event-stream` on POST. The official SDK 1.32.3 uses initialization and JSON responses, with HTTP 202 for accepted notifications. The newest supported revision is `2025-11-25`. The tests also negotiate `2025-03-26`. No session identifier is issued. Authenticated GET and DELETE return 405. Invalid credentials return 401 with a Bearer challenge. An invalid Origin returns 403. Browser pages of other origins can call it only when `MCP_BROWSER_ORIGINS` names them exactly, for example `http://localhost:6274` for the MCP Inspector in its direct mode (8E.3A). It is empty by default, takes no wildcard, and every call still needs the token. In its proxy mode the Inspector needs no setting. The POST JSON limit is 64 KiB. Obtain the challenge-specific credential from the evaluation endpoint above. An empty batch is answered with HTTP 400 and the JSON-RPC error `-32600`.

| Tool | Arguments | Structured result |
|---|---|---|
| search_restaurants | Catalogue filters below, plus optional query and veg | status, total, offset, limit, next_offset, items with restaurant, dish and match evidence, plus non-actionable alternatives |
| get_menu | restaurant_id and optional search filters | Same page shape with restaurant summary, availability and `deliverable`. A closed menu has no actionable items. A restaurant outside the stored city can be read with `deliverable: false` and a `notice`, under the same diet, allergies and budget. Its dishes are still refused as `wrong_city` by the cart |
| add_to_cart | Cart edit fields below with operation add and quantity 1 by default. Optional `restaurant_id` on add and set is checked against the dish and refused as `restaurant_mismatch` if it differs | cart, or code and error with unchanged cart and optional rejected proposal |
| view_cart | {} | cart with line prices, restaurant IDs and names, version, totals, limits and conflicts |
| preview_order | {} | code preview, preview snapshot, confirmation_id, expires_at and stage 1 |
| place_order | confirmation_id, 64 lowercase hexadecimal characters | order and optional replayed, or additional_confirmation_required with a new reference, preview, expiry and stage 2 |
| track_order | order_id, UUID | order snapshot with status, history, ETA, timestamps and can_cancel |
| cancel_order | order_id, UUID | order with CANCELLED status, or cancellation_unavailable with current order |

The tool list publishes the JSON Schemas. Filter defaults are `mode=best_match`, `offset=0`, `limit=10` with a maximum of 50, and empty exclusion lists. `query` matches words from dish, restaurant or cuisine as described under text matching. Words about heat in `query` or `dish`, such as spicy, mild or teekha, become a spice limit (3 and above, or 2 and below) unless a listing contains the exact text or a spice field is already set. `next_offset` is the offset of the next page, or null on the last page. `veg: true` requires vegetarian eligibility. `veg: false` leaves the stored diet binding in force. Amounts are INR and ETA is in minutes. Results carry matching JSON in `structuredContent` and the text block. No match and additional confirmation are normal outcomes. `add_to_cart` publishes a flat object because some model APIs reject a union at the root of a tool schema. Its descriptions say which fields each operation needs, and the server still rejects any other combination. `invalid_input` names the field and the reason. Tool errors set `isError: true` and return `{code,error}` plus applicable owner-scoped state. Unexpected tool failures return `unavailable`.

Above ₹2,000 the first placement issues a second-stage reference and preserves the basket. The client must obtain separate approval before submitting that reference. Retrying a successful final reference returns the existing order with `replayed: true`. An expired or stale reference requires a fresh preview. References expire after five minutes and must stay out of logs and model context. Reconcile the cart before retrying an uncertain additive edit.

Run `node scripts/smoke-mcp.mjs https://nivaala-ojmd.onrender.com <release-sha>` against a seeded deployment. It creates synthetic identities and places and cancels two simulated orders. Use `http://127.0.0.1:3000` for a seeded local service. To reproduce with the official Inspector, use Node 24.22.1 or newer on the Node 24 line and run `npx @modelcontextprotocol/inspector@2.20.0`. Open the private loopback UI, choose Streamable HTTP, set the endpoint URL and enter a fresh evaluation bearer in the Authorization header. List tools and follow the acceptance sequence below. Keep credentials and confirmation references out of shared evidence.

### Refusals (P7.1D)

A refused tool call has `isError: true` and carries `code` (stable), `error` (a sentence, may change) and, where a rule has a value, `details`. REST returns the same body with 409. Dishes and restaurants are named by ID in `error`, because their names are untrusted text. A refused edit changes nothing, not even the limit sent with it.

~~~json
{"code":"budget_exceeded","error":"Cart unchanged. The total would be INR 2280, INR 1980 over the saved budget of INR 300. At most 1 of D0009 fit in total, so no more can be added. Ask the user before changing the quantity.","details":{"limit":300,"limit_source":"profile","total":2280,"excess":1980,"dish_id":"D0009","unit_price":228,"resulting_quantity":10,"max_total_quantity":1,"max_additional_quantity":0}}
~~~

`cart` and `proposal` are left out of the example.

| details field | Meaning |
|---|---|
| limit, limit_source, total, excess | The lowest limit that applies, and whether it is the saved `profile` budget or a limit for this `order` |
| resulting_quantity | Portions the refused edit would have led to. The same meaning for add and set |
| max_total_quantity | Most portions of that dish the cart can hold with everything else in it, 0 to 99 |
| max_additional_quantity | How many of those can still be added to what is there now |
| diet, allergens, city, max_dish_price | The value of the rule that refused the dish |
| restaurant_id | The cart's restaurant for `restaurant_conflict`, the dish's own for `restaurant_mismatch` |
| version | The current cart version for `stale_version` |

Quantities are present only when quantity is all that is wrong, for add and set. The server never reduces a quantity itself. Checkout refusals say "This request placed no order". The text for an unknown reference is the same whether it never existed or belongs to someone else.

### Amounts at their limits

| Rule | At the amount | Above it |
|---|---|---|
| `max_price` filter, one dish | Included | Hidden, or an alternative with `actionable: false`, never above the saved budget |
| Saved budget, whole cart | Allowed | `budget_exceeded` |
| `cap` with `up_to` 300, whole cart | 300.00 allowed | 300.01 refused |
| `cap` with `under` 300, whole cart | 299.99 allowed, 300.00 refused | Refused |
| Second approval | 2,000.00 needs one approval | 2,000.01 needs two |

A search filter is not a budget check. Several dishes that each pass the filter can still exceed the cart's limit, which the cart, the preview and the placement check again.

## Web routes

| Group | Routes |
|---|---|
| Catalogue | Implemented below |
| Basket | Cart implemented below. POST /api/orders/preview implemented |
| Orders | GET /api/orders, POST /api/orders, GET /api/orders/:id and POST /api/orders/:id/cancel |
| Conversation | POST /api/chat as JSON or streamed events, GET /api/chat and GET /api/chat/:id implemented below. GET /api/orders/:id/events streams `status` events with the order, and sends the current one on connect. The event ID is the status. With `Last-Event-ID` only a later step is sent, and 204 answers when that step was the last. The stream closes after DELIVERED or CANCELLED, and when the session or token has ended |
| Operations | GET /health and a separate database readiness check |

Return concise typed errors for invalid input, unauthenticated access, inaccessible objects, closed stores, dietary conflicts, budget excess, stale approval and invalid transitions. Map these to MCP tool errors and suitable HTTP statuses. Never include another user's data. Test both public interfaces against the same service functions.

## Genie conversation (P6a)

POST /api/chat uses the browser cookie with X-Nivaala set to 1, or an evaluation bearer. It acts on that user's existing cart.

~~~json
{"turn_id":"<new UUID per message>","message":"Teekhi biryani dikhao, moongfali nahi","conversation_id":"<after the first reply>","reply_to":"<turn_id of the newest reply>"}
~~~

Omit `conversation_id` and `reply_to` only on the first message. A message is 1 to 500 characters. `reply_to` proves the client has seen the newest reply, so two approvals sent together can never pass two stages.

200 returns `conversation_id`, `turn_id`, `reply`, `awaiting_approval`, `cart`, `trace` (tool, arguments, outcome, milliseconds), `usage` (provider, model, calls, tokens, argument quality, failures, `unaided` when the code read the wish without a model, `combined` for the number of dishes that meals were calculated from) and, when relevant, `approval` {stage, expires_at, total} and `order`. Confirmation references are never returned. Repeating a `turn_id` returns the saved reply.

A search made by Genie uses a price, time or rating only when the person gave that number, in this message or earlier for the same order. "Quick", "cheap" and "well rated" set the order of the list. `trace` shows the arguments that were really used (P7.3B).

| Status and code | Meaning |
|---|---|
| 400 invalid_input | Unknown field, bad UUID, empty or long message |
| 401, 403, 415 | Same rules as the cart |
| 404 not_found | Absent, or another user's conversation |
| 409 busy | The previous message is still running. Retry the same turn_id |
| 409 stale_reply | A newer reply exists. `last_turn` names it. Read it with GET /api/chat/:id |
| 409 turn_conflict | turn_id already used for different text |
| 429 rate_limited | More than 20 messages in a minute |
| 503 interrupted | Not completed. Retry the same turn_id. Completed cart edits and orders are not repeated |

A preview ends the turn. Only a whole-message yes such as "yes", "haan ji" or "confirm" approves it. A friendly but unclear reply such as "ok", "looks good" or "theek hai" orders nothing: Genie asks again and the same preview stays open until its original expiry. Anything else cancels it. Above ₹2,000 the first yes returns stage 2 and orders nothing. Model outages and wrong provider settings return 200 with a plain explanation and the current cart. `usage.switched` {from, reason} appears when the second provider answered.

GET /api/chat/:id returns the owner's `turns`, `last_turn`, `busy` and `awaiting_approval`. Each turn has its message, reply, time, `kind`, `language`, `options`, `approval` and `order`, so a reloaded page can redraw it. Since 9B.2 it has all other parts of the reply too, for example `meals`, `plans`, `repeat`, `receipt`, `said` and `city`, without `cart`, `trace` and `usage`. `said` holds the parts of the text around cards: `lead`, `reason`, `notes`, `checked`, `ask`. GET /api/chat lists the 20 newest conversations with a title.

DELETE /api/chat/:id deletes the owner's conversation with everything said in it and answers 204. The browser cookie needs X-Nivaala set to 1. Somebody else's, an unknown and an already deleted one answer 404, one that is being answered 409 `busy`. The cart, orders, profile and memory are untouched. Calls to the model of the last 24 hours stay counted, in rows that keep nothing of the text, and a deleted `turn_id` is not answered again.

### Reply kinds and streaming (P6c)

`kind` tells a client how to show a reply without reading its text: `options`, `question`, `refusal`, `cart`, `preview`, `order`, `cancelled`, `unavailable` or `answer`. `options` holds the listed dishes in the order shown, so "the first one" and a tapped card mean the same dish. `language` is `en` or `hi`. On a question, `asks` names the subject, such as `scope` (one dish or the whole order) or `replace` (another kitchen), so a client can offer the answers as buttons. With `asks` `avoid` the question is whether a food has to be left out. Food is chosen after the answer, and any other message leaves it out.

`tradeoff` is present when limits hide the food that was named and a person may move one of them (Phase 8A). `choices` holds `id` (A to D), `say`, the `dish` and its `changes`: `limit` (price, time, rating or spice), `kind` (`order` for a limit of this order, `taste` for this search only), `from`, `to`, `by`, and `scope` when an amount is known to be for a dish or the order. `fixed` names what no choice moves: `diet`, `allergens` and the saved `budget`. To choose, send `say` as the next message. Any other message leaves the limits as they are. A search made only for this comparison has `compared: true` in `trace`.

`exchange` is present when the listed dishes are offered in place of one in the cart (D-11): `dish_id`, `name`, `quantity` to be replaced and `left` that stays. Nothing has changed yet. "yes" takes an only offer, "option 2" one of several.

`usage.input` and `usage.output` are null when a request of the message brought no count. `known` then has what was counted and `uncounted` the number of requests without one. `held` counts requests that were not sent because too few tokens were left, `waited_ms` the time spent waiting for them (D-12, D-14).

`memory` is present when past orders moved listed dishes up, or were asked about (8C). `says` is the sentence of `reply` that explains it, `dishes` the IDs that moved. Searches made for it have `remembered: true` in `trace`.

`daytime` is present when the time of day, or a meal the person named, moved listed dishes up (8D.3). `meal` is `breakfast`, `lunch`, `snacks`, `dinner` or `late`, `says` the sentence of `reply` that explains it, `dishes` the IDs that moved. Searches made for it have `timed: true` in `trace`.

`city` is where the person ordered when the reply was written (8E.1A). `looking` is an amount that limits this conversation's searches only, with `max_price` and the order limit it would become. `over` is present when money refused a change: `total`, `proposed`, `limit`, `excess` and `source` (`order` or `saved`).

`weather` is present when the weather moved listed food up, or food was asked for by it (8E.3). `by` is `provider` or `person`, `sky` is `rainy`, `cool` or `hot` and missing when nothing special is known, `says` the sentence of `reply` that explains it, `dishes` the IDs that moved. `report` holds the provider's values with `observed_at`, `valid_until` and `source`, only when they were used. Searches made for it have `weather: true` in `trace`. Show the link in `source` beside the values.

`GET /api/weather` (signed in, no parameters) returns `city` and `weather`, the report for the delivery city of the profile, or `null` when it is not known.

`meals` is present when whole meals are offered (8E.2), with `asks` `meal`, or `meal_replace` when the cart holds food of another kitchen. Each has `restaurant_id`, `restaurant`, `cuisine`, `items` (dishes with `quantity` and `role`), `total`, `minutes`, `limit`, `left` and `why`. Answer in words, such as "Add meal 2" or "Replace Jeera Rice in meal 1".

A request may carry `unsure: true` for words from speech that were not heard clearly (8D.2). They search and set limits like any others, and are never a yes. Any other value is refused with 400.

`scope` is present when a message was not only about food. `outside`: nothing of it was. The reply says so, no tool runs except the `view_cart` every reply needs, and a list, an open question or a waiting preview stays as it was. A preview that is shown again keeps its old `expires_at`. `mixed`: the food part was handled and the rest left out, which the reply says.

Send `Accept: text/event-stream` to the same POST for events:

| Event | Data |
|---|---|
| turn | conversation_id and turn_id |
| thinking | One model call started |
| reply | A part of the reply, in order. Since P7.3C checked sentences come while the model is still writing. The joined parts are the start of the saved reply, and `done` has all of it |
| tool | tool, state (started or done), a readable label in the user's language, then ok, code and ms |
| done | The same object as the JSON response |
| failed | code and error. Retry with the same turn_id |

Errors found before the turn starts keep their JSON body and status. If the connection drops, the turn still finishes. Send the same turn_id again: 409 busy means wait, and 200 returns the saved reply. Nothing is added or ordered twice.

"Cancel my order" and "where is my order" act on orders placed in this conversation, on the same user's other open orders, or on an order ID in the message. When two could be meant, Genie asks. Cancelling a preview never cancels a placed order.

### Failed searches

When nothing matches, `search_restaurants`, `get_menu` and the REST catalogue also return:

~~~json
{"explanation":{"reason":"limits","message":"Matching dishes exist, but the closest ones list shellfish, which the stored profile avoids.","examples":["Prawn Curry (Combo)"],"limits":[{"limit":"allergen","source":"profile","values":["shellfish"]}]},"suggestions":[{"basis":"similar","item":{}}]}
~~~

`reason` is `limits`, `not_listed` or `other_city`. `limit` is closed, allergen, diet, budget, max_price, max_eta_minutes, spice, rating or excluded. Only the limits that blocked the closest dishes are named, not the whole profile. `suggestions` keep every limit. `combined`, present with two or more limits, is true when every one of them holds back the same dish, and false when each holds back another one (P7.3B). Both fields are absent when something matches.

## Acceptance sequence

Issue two tokens. Search with the first, select a real eligible menu ID, add, view, preview and place once. Track the result, then cancel early. Repeat with an expired preview, changed cart and second identity. Verify denied access and zero duplicate orders. Confirm a request without a bearer cannot use tools. The internal probe function clarify is a controller decision, never a ninth MCP tool.

## Catalogue reads

GET /api/restaurants returns the best matching dish for each open restaurant. `menus` gives, for each restaurant ID, the number of different `dishes` that fit and the lowest price `from`, within the same limits and filters (P7.3C). MCP does not have this field. GET /api/dishes returns individual matches. GET /api/restaurants/R001 returns details including is_open and accepts no filters. GET /api/restaurants/R001/menu includes restaurant metadata and a dish page. Closed menus have no actionable dishes.

Browse anonymously or send a session cookie or evaluation bearer. A supplied bearer selects the evaluation profile. Invalid credentials return 401. Profile city, diet, exclusions and budget always apply. Unknown restaurant IDs return 404. Details outside the profile city also return 404, but the menu can be read with `deliverable: false`. Malformed IDs, unknown filters and invalid values return 400. Missing database configuration returns 503.

| Query | Meaning |
|---|---|
| city, diet | Same vocabulary as evaluation |
| restaurant | Case-insensitive name substring |
| dish, exclude_dish | Case-insensitive name substring or words. `exclude_dish` takes several with commas between them, up to 300 characters (8E.3A) |
| cuisine, exclude_cuisine | Case-insensitive whole cuisine, singular or plural |
| category | Kind of the dish, whatever the kitchen: the eight cuisines or Thali (8E.1A) |
| suits | Comma-separated, all must hold: breakfast, lunch, dinner, snacks, late, dessert, filling, light, meal, savoury. From the kind of dish, not from portions or nutrition |
| exclude_families | Comma-separated kinds of food to leave out, e.g. dosa,biryani |
| allergens, exclude_restaurants, exclude_dishes | Comma-separated exclusions, e.g. peanut,soy or D0001,D0002 |
| max_price, max_eta_minutes | Inclusive INR with up to two decimals and whole minutes |
| min_rating, min_dish_rating | Inclusive restaurant and dish ratings from 0 to 5 |
| spice, min_spice, max_spice | Exact, inclusive minimum and inclusive maximum integers 0 to 5. Bounds must agree with one another and any exact value. |
| mode | best_match (default), fastest, lowest_price, highest_rated or best_value |
| offset, limit | Zero-based offset, page size 1–50, defaults 0 and 10 |

Example GET /api/dishes?city=Bengaluru&diet=veg&allergens=peanut&max_price=300&mode=fastest

Text matching for `query` and `dish` first looks for the literal substring among open restaurants in scope. If any row contains it, only literal matches count. Otherwise every remaining word must appear as a whole word in the dish name (or its cuisine, for `query`), in any order. Plurals, a short list of filler words such as food and dish, and spellings such as biriyani and shrimp are normalized. The words veg, vegetarian and jain narrow results by declared dish fields. Any other unmatched word gives no match, so "no peanuts" or "non veg biryani" never returns the opposite. Use the dedicated filters for exclusions, spice, price and time. Exclusions use the literal and word forms together.

Pages contain status (matches or no_match), total before paging, items and alternatives. Each item contains restaurant, dish and evidence with compatible diets, exclusions, remaining INR, match flags and ETA breakdown. Null flags mean no preference. Declared allergens provide no cross-contact guarantee. With no exact matches, an alternative may exceed one explicit price or ETA limit. Its conflict and actionable=false require a new search before selection. Stored caps remain binding.

`GET /api/restaurants` also returns `kinds` (9C): for each kind of food the number of open kitchens with a dish the person can eat, and `Light` for lighter dishes. `GET /api/groups` gives `created_at` and `total` for each group. `POST /api/plans/find` gives `weather` and names it in `why` when it moved a meal.

### Dishes by name (P7)

GET /api/foods takes the discovery filters and groups results by dish name, with the lowest price, shortest time, and number of kitchens and versions. GET /api/foods/:slug returns every orderable version, and `instead` with a cheaper, a milder and a faster dish inside the same limits. Add `?dish=D2114` to choose a version.

With `query`, /api/foods is the site's own search (P7.2C). It is separate from the search of MCP and Genie, which did not change.

| Field | Meaning |
|---|---|
| foods | Dishes whose **own name** matches: whole name first, then its beginning, the beginning of a word, any part, and last the same words in another form |
| matched | `dish`, or `cuisine` when no dish has the name and the word is a cuisine or means sweets |
| kitchens | Kitchens whose name matches, apart from the dishes |
| why | Only when nothing is found. `not_listed`: no dish or kitchen here has the name. `filters`: it can be ordered, and `clear` names a filter that hides it. `limits`: the person's own diet, allergens or budget hide it, and no removal is offered. The other reasons, such as closed, are as before |

## Personal cart (P3 REST)

GET /api/cart takes no arguments. POST /api/cart/items accepts one JSON object. No query parameters. Use a valid evaluation bearer or a browser cookie with X-Nivaala set to 1 on edits. A supplied bearer always wins, including when invalid.

| operation | Required fields | Optional fields |
|---|---|---|
| add (default) | dish_id | quantity (delta, default 1), cap, restaurant_id |
| set | dish_id, quantity (absolute, existing line) | cap, restaurant_id |
| remove | dish_id (existing) | none |
| swap | dish_id (existing), replacement_dish_id (absent from basket, unless quantity is given) | quantity (how many portions change, all when omitted), less_spicy boolean, cap |
| clear | none | none |
| set_limit | none | cap |
| replace_cart | dish_id, quantity, expected_version, expected_price | restaurant_id, cap |
| add_meal | restaurant_id, items, expected_version | cap |
| replace_with_meal | restaurant_id, items, expected_version | cap |
| replace (site only, not in MCP) | lines, 1 to 50 of {dish_id, quantity} with unique dish IDs | none |

Replace exchanges the whole cart in one transaction, for "Replace order and add" and for undo. The site sends the version it last saw, so an order that changed elsewhere is not replaced, and an undo after a later change returns `stale_version`. Every rule is checked on the new cart first. A refusal of any line keeps the old cart as it was. It touches no placed order, and it raises the version, so an open preview becomes invalid.

`replace_cart` (P7.2B) deletes every line and puts one dish in, in one transaction, to change restaurant without a moment in which the cart is empty. Any refusal keeps the old cart and its version: `stale_version`, `unknown_dish`, `restaurant_mismatch`, `changed_price` (`expected_price`, the price shown to the user, is no longer right), `closed`, `wrong_city`, `diet`, `allergen`, `dish_limit`, `budget_exceeded`. The limits stated for this order stay, and a tighter stored cap stays too. It raises the version, so an open preview ends. It never touches a placed order.

**Consent.** The server requires a version and a price, not a yes. A version protects against a cart that changed. Neither it nor a flag could prove that a person agreed, so there is no such flag. The tool's text tells a client to name what would be lost and to call only after the user agrees. An external client must do that itself. See [who guarantees consent](../ARCHITECTURE.md#who-guarantees-consent-p71d).

`add_meal` and `replace_with_meal` (8E.2) take 1 to 8 different dishes of one restaurant in `items`, each with `dish_id`, `quantity` and the `expected_price` the user saw. They happen fully or not at all, with the refusals of `replace_cart`. `add_meal` keeps the cart and is refused with `restaurant_conflict` when it holds food of another restaurant. `replace_with_meal` deletes it first, so the client must have asked. Both are additions: no existing call changes.

**Compatibility.** Still eight tools. `replace_cart` is live since Release 1, `add_meal` and `replace_with_meal` since Release 2. Since P7.2C `expected_price` is required for `replace_cart`: without it the call returns `invalid_input` and changes nothing. In the published flat schema the field stays optional, because no other operation uses it. Every other call is as before.

All edits also accept expected_version (nonnegative integer). IDs use D plus four digits. Only listed keys are accepted. Quantities and resulting lines must be integers 1 through 99, a two-digit guard against accidental bulk adds that allows ten portions. Swap preserves quantity. With `quantity` only that many portions change and the rest stays, in one transaction (D-11). More than there are is refused with `missing_line`, and the new portions join a line that already has that dish. A different restaurant requires clearing, removing the last line or explicitly swapping the sole line. With less_spicy true, replacement spice must be strictly lower. Search with max_spice one below the source, stopping at source zero.

Example body for a synthetic Bengaluru profile

~~~json
{"dish_id":"D2114","expected_version":0,"cap":{"mode":"under","amount":500}}
~~~

Cap mode up_to includes the amount. Under subtracts one paise. Amount follows profile budget validation. A successful edit stores the tightest explicit ceiling until the last line leaves. The current profile ceiling also always applies. A failed edit saves nothing, so a future controller must resend any uncommitted constraint. A tighter stored cap counts as an edit.

set_limit (P6d) is the only way to raise that ceiling without emptying the basket. It replaces the stored ceiling with cap, or removes it when cap is absent, and changes no line. The profile budget still applies, and a ceiling below the current total is refused with budget_exceeded. It raises the version, so an open preview becomes invalid. Use it only when the user changes their own limit. Genie decides that from the user's words and never offers the operation to the model.

200 returns {cart}. Cart has items (empty array initially), version (initially 0), total, budget (effective inclusive ceiling), remaining (signed), excess, valid, conflicts (codes), additional_approval_required (total above INR 2000). Each item has dish_id, name, restaurant_id, restaurant_name, quantity, unit_price, line_total, veg_type, jain_friendly, spice_level, allergens and conflicts. Money is numeric INR. An invalid cart still displays its lines. Remove or clear to recover.

409 returns {code,error,cart} with the unchanged state. Codes include restaurant_mismatch, stale_version, missing_line, unknown_dish, duplicate_target and not_milder. Full policy failures also include proposal with the same schema and base version. Inspect conflicts for closed, wrong_city, diet, allergen, quantity_limit, restaurant_conflict and budget_exceeded. Input errors use 400 invalid_input, 401 unauthorized, 403 missing_header, 415 media_type or 503 unavailable with code and error. Shared parser errors (400/413/415) and unexpected database failures (500) use error only.

Send the version just read for every conditional write. Omission applies the command to the latest locked cart. Identical valid set and empty clear leave version unchanged. After a lost response read again and reconcile before retrying, especially for additive commands. No automatic retries or order approval occur here.

## Simulated orders (P4 REST)

Use the same authenticated session or evaluation bearer as the cart. Browser POST requires X-Nivaala set to 1. Use same-origin JSON, no query or extra keys. All successes return 200. Four operations are also MCP tools. The list is REST only.

| REST | MCP tool | Input and result |
|---|---|---|
| GET /api/orders | none | Optional `limit` (1–50, default 20) and `offset`. Returns {orders,total,limit,offset,next_offset}, newest first, with only the caller's orders. Each entry has the {order} shape below with its current status |
| POST /api/orders/preview | preview_order | {} returns {code,preview,confirmation_id,expires_at,stage} with code preview and stage 1 |
| POST /api/orders | place_order | {"confirmation_id":"<64 lowercase hex characters>"} returns {order} or the preview envelope with stage 2 and code additional_confirmation_required |
| GET /api/orders/:id | track_order | UUID path, no body. Returns {order} |
| POST /api/orders/:id/cancel | cancel_order | UUID path and {}. Returns {order} including on repeated cancellation |
| GET /api/orders/:id/repeat | none | [Repeat](#repeat-and-safety-receipt-8f). Returns {plan}, changes nothing |
| GET /api/orders/:id/receipt | none | [Safety receipt](#repeat-and-safety-receipt-8f) of one own order |

Preview extends the cart fields above with profile_revision, restaurant {id,name}, destination {city,source} and eta {origin,distance_km,prep_minutes,travel_minutes,minutes}. Source is profile or city_reference. Evaluation needs no street address. ETA combines maximum preparation with one trip. Order includes restaurant, destination, eta, items and total from preview plus order_id, placed_at, cancelled_at (nullable), status, history [{status,at}] and can_cancel. Timestamps use ISO UTC.

Show the exact preview before a deliberate approval. Never put IDs for approval into logs or model prompts. Only the latest pending reference works, for five minutes per stage. Above INR 2000 the first approval rotates the reference and creates zero orders. Require a second deliberate action. If the challenge is lost, preview again. Retry the same final reference after uncertain delivery to recover the current order with replayed true, even after expiry. A new preview cannot recover a lost final reference.

At elapsed seconds 0/15/35/60/90 the demo reaches PLACED/ACCEPTED/PREPARING/OUT_FOR_DELIVERY/DELIVERED. Cancel strictly before 35 seconds. CANCELLED is terminal and leaves the cart alone. ETA is independent.

Errors carry error and normally code. Expect 400 invalid_input, 401 unauthorized, 403 missing_header, 415 media_type, 404 not_found for absent or inaccessible orders, 503 unavailable for connection failures and generic 500 for unexpected errors. Resolve 409 empty_cart or cart conflicts (closed, wrong_city, diet, allergen, quantity_limit, restaurant_conflict, budget_exceeded) before retry. Request a new preview after invalid_confirmation, expired_confirmation, changed_cart, changed_profile or changed_snapshot. A late cancel returns 409 cancellation_unavailable with the reconciled order.

## Group orders (8E.4)

For people in a browser: only the session cookie counts, and a request with `Authorization` gets 401. Writes need `X-Nivaala: 1` and JSON. Amounts are INR. Rules and privacy are in [ARCHITECTURE](../ARCHITECTURE.md#group-orders-8e4).

| Route | Who | Body | Does |
|---|---|---|---|
| GET `/api/groups` | Member | | The last 50 groups: id, title, status, city, kitchen, host, people, and `order_status` once ordered |
| POST `/api/groups` | Account | `restaurant_id`, `city`, `budget`, optional `title`, `name`, `hours` (1–24, 6), `meal` with `for` (`me`, `everyone`) and `items` as for `add` | 201 with `group` and `invitation`. The invitation is shown only here, by `invite` and by `remove`. The meal becomes a suggestion, or the whole request is refused |
| POST `/api/groups/invitation` | Anyone | `invitation` | Title, city, kitchen and end of the link. `group_id` for a member. Works without a session |
| POST `/api/groups/join` | Session | `invitation`, optional `name`, `diet`, `allergens`, `budget` | `group`. Repeating it changes nothing |
| GET `/api/groups/:id?since=` | Member | | `group`, or 204 when its `stamp` is still the one given. Once ordered, `group.order` has `status`, `history` with the time of each step, `number`, `placed_at`, `city` and `total` for everybody, and `order_id` for the host alone |
| GET `/api/groups/:id/receipt` | Member | | `placed_at`, `cancelled_at` and `receipt`, or `null` for an order from before receipts. What was checked, without the full order number, an address or anybody's limits. 404 before the order, and for whoever left or was removed |
| GET `/api/groups/:id/menu` | Member | | Dishes that fit this person, for the host `table` when they fit everybody, and `meals` for `mine` and, for the host, `table` |
| POST `/api/groups/:id/items` | Member | `operation` `add` with `items` of `{dish_id, quantity, expected_price}`, `set` with `dish_id` and `quantity`, or `remove`. `shared: true` for the table, host only | Changes the person's own choice, fully or not at all |
| POST `/api/groups/:id/me` | Member | `name`, `diet`, `allergens`, `budget`, and the wishes `heat` (`hot`, `mild`) and `appetite` (`light`, `filling`) | The person's name, what they add to their limits for this group, and what suggestions should look like |
| POST `/api/groups/:id/leave` | Guest of the group | `{}` | Leaves and takes their food along |
| POST `/api/groups/:id/remove` | Host | `person` | Takes a person out for good. A working link is replaced: `invitation` |
| POST `/api/groups/:id/invite`, `/revoke` | Host | `hours`, `{}` | A new link that ends the old one, or none |
| POST `/api/groups/:id/budget` | Host | `budget` | Up to the saved budget |
| POST `/api/groups/:id/lock` | Host | `expected_version`, optional `everyone_ready: true` | Ends the choosing, only when everything fits. With the option also only when every guest is ready, else `not_ready` with `details.waiting` |
| POST `/api/groups/:id/plans` | Host | `{}` | Works plans out and changes nothing. `version`, `checked`, `fitting`, up to five `plans` with `key`, `kind`, `kitchen`, `total`, `minutes`, counts, `shared`, `mine`, `why`, and a `problem` (`group_budget` with `least`, or `limits`) |
| POST `/api/groups/:id/plan` | Host | `expected_version`, `plan` (a `key`), optional `give_up_choices: true` | Sends suggestions to everybody without food. Another kitchen needs the option once food was chosen, else `choices_lost` with `details` |
| POST `/api/groups/:id/proposal` | Member | `operation` `accept` with `expected_total`, or `dismiss`, and `proposal` | Answers the own suggestion (`mine.proposal`), or for the host the one for everyone (`suggested`) |
| POST `/api/groups/:id/ready` | Member | `ready: true` with `review` from `mine.review`, or `ready: false` | Says that the person is done with exactly what they saw |
| POST `/api/groups/:id/unlock`, `/cancel` | Host | `{}` | Opens the choosing again, or ends the group. A group is ordered from itself, [below](#a-group-ordered-from-itself-and-its-messages-9b), and no longer through the host's cart |

A refusal has `code` and `error`, sometimes `details` and the `group` as it is now. 400 `invalid_input`. 401 `unauthorized`. 403 `account_needed`, `host_only`, `missing_header`. 404 `not_found` (also for other people's groups) and `invitation_invalid`. 429 `rate_limited` with `Retry-After`: 240 requests a minute for a person, 60 tries of invitations a minute for an address, 12 plans a minute for a person. 409 for the rest: `stale_version`, `group_closed`, `group_full`, `not_locked`, `empty_group`, `over_saved_budget`, `wrong_city`, `closed`, `restaurant_conflict`, `changed_price`, `diet`, `allergen`, `dish_limit`, `budget_exceeded`, `personal_budget`, `quantity_limit`, `missing_line`, `too_many_groups`, `host_stays`, `member_limits`, `stale_plan`, `choices_lost`, `stale_proposal`, `stale_review`, `not_fitting`, `not_ready`.

`member_limits` stands for any limit of somebody else and has no details. It replaces `personal_budget` and `dish_limit` where they were about another person. In a group, `table` and other people's `attention` are sent to the host only. `people[].state` is `ready`, `chosen`, `proposed` or `choosing`. A suggestion has its `items` at today's prices, `was` when one changed, `total`, `why`, and `problem` when it cannot be taken now.

Additions elsewhere, all optional: `cart.group` and `order.group` with `id` and `people`, on REST and MCP. A Genie reply has `group: true` when the person asks to order together or about their group, and `group_id` when one is going on. `personal_budget` can appear in `conflicts` of a group.

### Who eats, who pays, who is done (9D)

| Route | Who | Body | Does |
|---|---|---|---|
| POST `/api/groups/join` | Session | also `accept_city` | Needed, with the group's city, when the person's own city is another one. Without it 409 `other_city`. Their own profile stays as it is, and only the host needs an address |
| POST `/api/groups/:id/items` | Host | `shared: true` with `split`, or `operation` `share` with `dish_id` and `split` | `split.eat`: the people who eat it, `null` for everybody. `split.pay`: `equal`, `host` or `custom`, the last with `parts` as portions for each person. The dish has to fit everybody who eats it, whoever pays |
| POST `/api/groups/:id/involve` | Member | `dish_id`, `in` | Takes oneself off a shared dish, or back on |
| POST `/api/groups/:id/settle` | Host | `expected_version`, `mode` `individual`, `equal`, `host` or `custom`, the last with `parts` | How the bill of the whole order is divided |
| POST `/api/groups/:id/lock` | Host | also `leave_unfinished`: how many are not done | Without it, and with somebody not done, 409 `not_ready`. 409 `unreviewed_share` when one of them would pay for shared food or a part of a common bill, which nobody can say yes to for them |

Parts are worked out on the server in paise and always add up to the order. `people[].total` is what each of them pays. A change of somebody's amount ends their "done". `profile.budget_from` is `start`, `person` or `null` (before this was kept): who set the order limit.

### A group ordered from itself, and its messages (9B)

| Route | Who | Body | Does |
|---|---|---|---|
| POST `/api/groups/:id/preview`, `/order` | Host | `{}`, `confirmation_id` | The preview and approval of every order, for a locked group. The host's own cart is neither read nor changed. Above ₹2,000 the first approval answers with a second `confirmation_id` |
| GET `/api/groups/:id/messages?after=` | Member | | `messages` with `seq` above `after`: `id`, `seq`, `name`, `host`, `mine`, `text`, `at`. `open: false` once the group was cancelled |
| POST `/api/groups/:id/messages` | Member | `id` (a new UUID, so a repeat writes nothing twice), `text` of 1 to 500 characters | 201. 429 `rate_limited` above 12 a minute, 409 `group_closed` |

Everybody else, somebody who left and somebody who was removed get 404. The newest 200 messages of a group are kept. Text is plain, control and direction marks are taken out. No message is read by Genie, reaches a model or an MCP client, or changes food.

## Meal plans of several kitchens (9B)

For the session of the site only. Answers only for the person's own plans, 404 otherwise. No MCP tool.

| Route | Body | Does |
|---|---|---|
| POST `/api/plans/find` | See `planQuery` in `server/genie/planner.ts`: people, budget, food, sides, dessert, time, one or several kitchens | The planner of Genie without words and without a model. Saves nothing. `mode` is `one`, `several` or `both`, `match` is `either` or `both` for two cuisines. Returns `{limit,limited_by,checked,kept,asked,reason?,also?,note?,changes,options}`: `options` are all complete, or at most two that say what is `missing`. `changes` are requests that were tried and work |
| GET `/api/plans`, `/api/plans/:id` | | The person's plans, or one with today's prices, problems, orders and what was spent |
| POST `/api/plans` | `people`, `budget`, `parts` of two to four kitchens with `items` of `{dish_id, quantity, expected_price}` | 201. Changes no cart |
| POST `/api/plans/:id/budget`, `/close`, `/reopen` | `expected_version` and `budget`, or `{}` | |
| POST `/api/plans/:id/parts/:part/items`, `/skip` | `expected_version` and `items` or `skipped` | Changes one kitchen |
| POST `/api/plans/:id/parts/:part/preview`, `/order` | `{}`, `confirmation_id` | One order. What the plan has ordered and still wants stays within its amount and the saved budget, and a plan above ₹2,000 needs the second approval at each kitchen |
| POST `/api/plans/:id/preview`, `/order` | `{}`, `confirmation_id` | Every kitchen that is still to be ordered, together (9D). The preview has `kitchens` with items, estimate and total, `total` of what is ordered now, `spent` before, `combined`, `limit` and `remaining`. All orders are placed in one transaction or none is: `orders`. The same `confirmation_id` again returns the same orders with `replayed: true`. A combined sum above ₹2,000 answers with a second `confirmation_id`. When one kitchen cannot be ordered nothing is, and `parts` names it with a `code` |

## Repeat and safety receipt (8F)

Both routes take the sign-in of the other order routes, answer only for the caller's own order, and are not MCP tools.

`GET /api/orders/:id/repeat` returns `{plan:{order_id,placed_at,restaurant,items,budget,beside,cart_version,cart_from?}}`. Each item has `dish_id,name,quantity,was,price?,in_cart`, `problems` (`gone`, `closed`, `city`, `diet`, `allergen`, `dish_limit`) and sometimes `replacement {dish_id,name,price,restaurant_id,restaurant}`. 404 for a group order, an unknown order and another person's. The cart is then changed with `POST /api/cart/items`, operation `add_meal` or `replace_with_meal`, with the expected prices and version.

`GET /api/orders/:id/receipt` returns `{order_id,placed_at,cancelled_at,restaurant,receipt}`. `receipt` is null for an order placed before receipts were kept. Otherwise: `checked_at,kitchen,diet?,allergens?,budget{total,limit,from,each?},prices,listed_allergens,nothing_listed,approvals,source?,group?`. `source` is `cart`, `group` or `plan`. `group` is `{people,checked?}`, where `checked` names what was held for every person (`diet`, `allergens`, `own_limits`), without whose or what. Receipts from before 9B.2 have neither `source` nor `checked`. A group order has no `diet`, `allergens` or `each`. No other order response changed.

## Compared plans in chat (8G)

A reply of `POST /api/chat` may carry `plans:{text,limit,spent,until,options}`. `until` is when Genie stops counting the kitchens together. Checkout limits each order by itself, before and after. Each option has `kind` (`recommended`, `one`, `cheaper`, `faster`), `total`, `left`, `minutes`, `covers`, `missing`, `why` and `parts`, one for a kitchen, in the shape of an offered meal. `text` is the part of `reply` that says the same, and the page shows cards in its place. `plan_id` appears when Genie has saved a plan for review (9B).
