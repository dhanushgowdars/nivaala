# Twiggy Genie API contract

**Implemented in P1a.** `GET /health` returns HTTP 200 and `{"status":"ok"}` with JSON content type. It checks HTTP liveness and requires no credentials. Unknown paths return HTTP 404 and `{"error":"Not found"}`. Unexpected handler failures before headers are sent return HTTP 500 and `{"error":"Internal server error"}`.

**P1b** GET /ready runs SELECT 1. It returns HTTP 200 with `{"status":"ready"}` or HTTP 503 with `{"status":"unavailable"}` if unconfigured or unreachable.

Accounts and evaluation access are implemented. MCP and commerce are planned. Freeze the required path, transport, names, profile and token shape. Reconcile proposed routes, tool arguments and response fields with organizer clarifications and actual SDK schemas before publishing client examples.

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

For the proposed high-value flow, consume the first valid ID only to issue a new short-lived second-stage ID. Return a clear confirmation_required outcome without an order. Place only after a second explicit approval using the new ID. Document the final shape and test it with an external client. Recheck ownership, expiry, versions, current availability, price, constraints and spend within the same transaction. A stale ID needs a fresh preview.

## Planned web routes

| Group | Routes |
|---|---|
| Catalogue | GET /api/restaurants and /api/restaurants/:id/menu |
| Basket | GET /api/cart, POST /api/cart/items and /api/orders/preview |
| Orders | POST /api/orders, GET /api/orders/:id and POST /api/orders/:id/cancel |
| Conversation | POST /api/chat with streamed events and GET /api/orders/:id/events for SSE |
| Operations | GET /health and a separate database readiness check |

Return concise typed errors for invalid input, unauthenticated access, inaccessible objects, closed stores, dietary conflicts, budget excess, stale approval and invalid transitions. Map these to MCP tool errors and suitable HTTP statuses. Never include another user's data. Test both public interfaces against the same service functions.

## Acceptance sequence

Issue two tokens. Search with the first, select a real eligible menu ID, add, view, preview and place once. Track the result, then cancel early. Repeat with an expired preview, changed cart and second identity. Verify denied access and zero duplicate orders. Confirm a request without a bearer cannot use tools. The internal probe function clarify is a controller decision, never a ninth MCP tool.
