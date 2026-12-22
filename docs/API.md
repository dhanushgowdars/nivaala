# Twiggy Genie API contract

**Implemented in P1a.** `GET /health` returns HTTP 200 and `{"status":"ok"}` with JSON content type. It checks HTTP liveness and requires no credentials. Unknown paths return HTTP 404 and `{"error":"Not found"}`. Unexpected handler failures before headers are sent return HTTP 500 and `{"error":"Internal server error"}`.

**P1b** GET /ready runs SELECT 1. It returns HTTP 200 with `{"status":"ready"}` or HTTP 503 with `{"status":"unavailable"}` if unconfigured or unreachable.

Accounts and evaluation access are implemented. Catalogue reads are implemented. Personal cart edits are implemented. Simulated orders are implemented. MCP is planned. Freeze the required path, transport, names, profile and token shape. Reconcile proposed routes, tool arguments and response fields with organizer clarifications and actual SDK schemas before publishing client examples.

## Browser accounts

POST /api/auth/signup with Content-Type application/json and X-Nivaala set to 1. Send the same headers on all browser mutations. Use same-origin requests. Example body follows.

~~~json
{"email":"demo@example.org","password":"replace-with-a-random-password","profile":{"address":"Example street","city":"Bengaluru","latitude":12.9716,"longitude":77.5946,"diet":"veg","allergens":["peanut"],"budget":500}}
~~~

Signup returns 201 with id and normalized email. POST /api/auth/login takes only email and password (12–256 characters) and returns the same fields with 200. Both set a 24-hour HttpOnly SameSite=Lax cookie, Secure in production. GET /api/auth/me returns that identity. POST /api/auth/logout takes {} and revokes the current session with 204.

GET /api/profile returns the profile shape above. PATCH /api/profile accepts a nonempty subset and returns the updated profile. Address is 1–500 trimmed characters. Latitude and longitude use signed degrees within ±90 and ±180. Budget is positive INR up to 21474836.47 with at most two decimals. Unknown fields and unsupported allergens fail validation. Moongfali and peanuts map to peanut. Tree nuts maps to tree_nut.

Errors use an error string with 400 invalid input, 401 invalid credentials or session, 403 missing mutation header, 409 duplicate email, 413 oversized body, 415 unsupported media, 429 throttled or 503 unconfigured database.

## Mandatory evaluation access

Public JSON POST requires no cookie or custom header. Success returns 200. Use Authorization with Bearer and the returned token for future MCP access. Tokens expire after 24 hours. The reference coordinates (latitude, longitude) are Bengaluru (12.9716, 77.5946), Mumbai (19.076, 72.8777), Delhi (28.6139, 77.209), Hyderabad (17.385, 78.4867), Chennai (13.0827, 80.2707) and Pune (18.5204, 73.8567).

`POST /api/eval/token` accepts JSON. Each call creates a new isolated evaluation user even with the same body.

~~~json
{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}
~~~

~~~json
{"token":"<fresh-bearer>"}
~~~

Use veg, jain, eggetarian or nonveg. Support Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune. Allergen vocabulary includes dairy, gluten, soy, peanut, tree_nut, egg and shellfish. Normalize known synonyms. Clarify unsupported exclusions. The evaluation profile omits coordinates, so use documented deterministic city reference points and include the origin in ETA metadata. For normal profiles store address and chosen coordinates. Never derive identity from a tool argument.

## Mandatory MCP interface

Connect a real client to the HTTPS /mcp endpoint using Streamable HTTP and Authorization bearer authentication. For Inspector run `npx @modelcontextprotocol/inspector`, choose Streamable HTTP and enter the deployed URL and a fresh token privately. Confirm tools/list and typed structured outputs, then run the flow below. Remove credentials from evidence.

| Tool | Proposed arguments | Required outcome |
|---|---|---|
| search_restaurants | query, cuisine, city, diet, veg, exclusions, spice, max_price, min_rating, max_eta_minutes, limit | Eligible restaurant and matching dish IDs with price, rating, spice, listed allergens and ETA |
| get_menu | restaurant_id, optional filters | Availability and typed dishes scoped to restaurant and profile |
| add_to_cart | dish_id and quantity for default add, optional operation add/set/remove/swap/clear, replacement_dish_id for swap | Atomic updated cart or reason with old cart preserved |
| view_cart | Empty object | Items, restaurant, quantities, total, remaining budget, version |
| preview_order | Current authenticated cart | Items, total, destination summary, ETA, confirmation_id, expires_at, high-value indicator |
| place_order | confirmation_id | Created order or explicit second approval challenge above ₹2,000 |
| track_order | order_id | Owner-scoped status, history, estimated delivery |
| cancel_order | order_id | Cancelled snapshot or specific state conflict |

Use Zod to derive typed input and output schemas. Default add quantity to one, require positive integers for add/set, reject unknown fields and make operation-specific inputs explicit. Enforce one restaurant. Preserve identifiers such as R001 and D0001. Interpret “under” strictly and “up to” inclusively in production. Compare the complete basket with all active caps. The early probes extract thresholds only. Clarify budget changes instead of assuming consent. Never override diet or allergy for a budget exception.

For the REST high-value flow, consume the first valid ID only to issue a new short-lived second-stage ID. Return a clear additional_confirmation_required outcome without an order. Place only after a second explicit approval using the new ID. Document the final shape and test it with an external client. Recheck ownership, expiry, versions, current availability, price, constraints and spend within the same transaction. A stale ID needs a fresh preview.

## Web routes

| Group | Routes |
|---|---|
| Catalogue | Implemented below |
| Basket | Cart implemented below. POST /api/orders/preview implemented |
| Orders | POST /api/orders, GET /api/orders/:id and POST /api/orders/:id/cancel |
| Conversation | POST /api/chat with streamed events and GET /api/orders/:id/events for SSE |
| Operations | GET /health and a separate database readiness check |

Return concise typed errors for invalid input, unauthenticated access, inaccessible objects, closed stores, dietary conflicts, budget excess, stale approval and invalid transitions. Map these to MCP tool errors and suitable HTTP statuses. Never include another user's data. Test both public interfaces against the same service functions.

## Acceptance sequence

Issue two tokens. Search with the first, select a real eligible menu ID, add, view, preview and place once. Track the result, then cancel early. Repeat with an expired preview, changed cart and second identity. Verify denied access and zero duplicate orders. Confirm a request without a bearer cannot use tools. The internal probe function clarify is a controller decision, never a ninth MCP tool.

## Catalogue reads

GET /api/restaurants returns the best matching dish for each open restaurant. GET /api/dishes returns individual matches. GET /api/restaurants/R001 returns details including is_open and accepts no filters. GET /api/restaurants/R001/menu includes restaurant metadata and a dish page. Closed menus have no actionable dishes.

Browse anonymously or send a session cookie or evaluation bearer. A supplied bearer selects the evaluation profile. Invalid credentials return 401. Profile city, diet, exclusions and budget always apply. Unknown or out-of-profile restaurant IDs return 404. Malformed IDs, unknown filters and invalid values return 400. Missing database configuration returns 503.

| Query | Meaning |
|---|---|
| city, diet | Same vocabulary as evaluation |
| restaurant, dish, exclude_dish | Case-insensitive name substrings |
| cuisine, exclude_cuisine | Case-insensitive whole cuisine |
| allergens, exclude_restaurants, exclude_dishes | Comma-separated exclusions, e.g. peanut,soy or D0001,D0002 |
| max_price, max_eta_minutes | Inclusive INR with up to two decimals and whole minutes |
| min_rating, min_dish_rating | Inclusive restaurant and dish ratings from 0 to 5 |
| spice, min_spice, max_spice | Exact, inclusive minimum and inclusive maximum integers 0 to 5. Bounds must agree with one another and any exact value. |
| mode | best_match (default), fastest, lowest_price, highest_rated or best_value |
| offset, limit | Zero-based offset, page size 1–50, defaults 0 and 10 |

Example GET /api/dishes?city=Bengaluru&diet=veg&allergens=peanut&max_price=300&mode=fastest

Pages contain status (matches or no_match), total before paging, items and alternatives. Each item contains restaurant, dish and evidence with compatible diets, exclusions, remaining INR, match flags and ETA breakdown. Null flags mean no preference. Declared allergens provide no cross-contact guarantee. With no exact matches, an alternative may exceed one explicit price or ETA limit. Its conflict and actionable=false require a new search before selection. Stored caps remain binding.

## Personal cart (P3 REST)

GET /api/cart takes no arguments. POST /api/cart/items accepts one JSON object. No query parameters. Use a valid evaluation bearer or a browser cookie with X-Nivaala set to 1 on edits. A supplied bearer always wins, including when invalid.

| operation | Required fields | Optional fields |
|---|---|---|
| add (default) | dish_id | quantity (delta, default 1), cap |
| set | dish_id, quantity (absolute, existing line) | cap |
| remove | dish_id (existing) | none |
| swap | dish_id (existing), replacement_dish_id (absent from basket) | less_spicy boolean, cap |
| clear | none | none |

All edits also accept expected_version (nonnegative integer). IDs use D plus four digits. Only listed keys are accepted. Quantities and resulting lines must be integers 1 through 99, a two-digit guard against accidental bulk adds that allows ten portions. Swap preserves quantity. A different restaurant requires clearing, removing the last line or explicitly swapping the sole line. With less_spicy true, replacement spice must be strictly lower. Search with max_spice one below the source, stopping at source zero.

Example body for a synthetic Bengaluru profile

~~~json
{"dish_id":"D2114","expected_version":0,"cap":{"mode":"under","amount":500}}
~~~

Cap mode up_to includes the amount. Under subtracts one paise. Amount follows profile budget validation. A successful edit stores the tightest explicit ceiling until the last line leaves. The current profile ceiling also always applies. A failed edit saves nothing, so a future controller must resend any uncommitted constraint. A tighter stored cap counts as an edit.

200 returns {cart}. Cart has items (empty array initially), version (initially 0), total, budget (effective inclusive ceiling), remaining (signed), excess, valid, conflicts (codes), additional_approval_required (total above INR 2000). Each item has dish_id, name, restaurant_id, restaurant_name, quantity, unit_price, line_total, veg_type, jain_friendly, spice_level, allergens and conflicts. Money is numeric INR. An invalid cart still displays its lines. Remove or clear to recover.

409 returns {code,error,cart} with the unchanged state. Codes include stale_version, missing_line, unknown_dish, duplicate_target and not_milder. Full policy failures also include proposal with the same schema and base version. Inspect conflicts for closed, wrong_city, diet, allergen, quantity_limit, restaurant_conflict and budget_exceeded. Input errors use 400 invalid_input, 401 unauthorized, 403 missing_header, 415 media_type or 503 unavailable with code and error. Shared parser errors (400/413/415) and unexpected database failures (500) use error only.

Send the version just read for every conditional write. Omission applies the command to the latest locked cart. Identical valid set and empty clear leave version unchanged. After a lost response read again and reconcile before retrying, especially for additive commands. No automatic retries or order approval occur here.

## Simulated orders (P4 REST)

Use the same authenticated session or evaluation bearer as the cart. Browser POST requires X-Nivaala set to 1. Use same-origin JSON, no query or extra keys. All successes return 200. P5 will map the four operations below to MCP.

| REST | Future tool | Input and result |
|---|---|---|
| POST /api/orders/preview | preview_order | {} returns {code,preview,confirmation_id,expires_at,stage} with code preview and stage 1 |
| POST /api/orders | place_order | {"confirmation_id":"<64 lowercase hex characters>"} returns {order} or the preview envelope with stage 2 and code additional_confirmation_required |
| GET /api/orders/:id | track_order | UUID path, no body. Returns {order} |
| POST /api/orders/:id/cancel | cancel_order | UUID path and {}. Returns {order} including on repeated cancellation |

Preview extends the cart fields above with profile_revision, restaurant {id,name}, destination {city,source} and eta {origin,distance_km,prep_minutes,travel_minutes,minutes}. Source is profile or city_reference. Evaluation needs no street address. ETA combines maximum preparation with one trip. Order includes restaurant, destination, eta, items and total from preview plus order_id, placed_at, cancelled_at (nullable), status, history [{status,at}] and can_cancel. Timestamps use ISO UTC.

Show the exact preview before a deliberate approval. Never put IDs for approval into logs or model prompts. Only the latest pending reference works, for five minutes per stage. Above INR 2000 the first approval rotates the reference and creates zero orders. Require a second deliberate action. If the challenge is lost, preview again. Retry the same final reference after uncertain delivery to recover the current order with replayed true, even after expiry. A new preview cannot recover a lost final reference.

At elapsed seconds 0/15/35/60/90 the demo reaches PLACED/ACCEPTED/PREPARING/OUT_FOR_DELIVERY/DELIVERED. Cancel strictly before 35 seconds. CANCELLED is terminal and leaves the cart alone. ETA is independent.

Errors carry error and normally code. Expect 400 invalid_input, 401 unauthorized, 403 missing_header, 415 media_type, 404 not_found for absent or inaccessible orders, 503 unavailable for connection failures and generic 500 for unexpected errors. Resolve 409 empty_cart or cart conflicts (closed, wrong_city, diet, allergen, quantity_limit, restaurant_conflict, budget_exceeded) before retry. Request a new preview after invalid_confirmation, expired_confirmation, changed_cart, changed_profile or changed_snapshot. A late cancel returns 409 cancellation_unavailable with the reconciled order.
