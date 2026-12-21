# Twiggy Genie API contract

**Implemented in P1a.** `GET /health` returns HTTP 200 and `{"status":"ok"}` with JSON content type. It checks HTTP liveness and requires no credentials. Unknown paths return HTTP 404 and `{"error":"Not found"}`. Unexpected handler failures before headers are sent return HTTP 500 and `{"error":"Internal server error"}`.

**P1b** GET /ready runs SELECT 1. It returns HTTP 200 with `{"status":"ready"}` or HTTP 503 with `{"status":"unavailable"}` if unconfigured or unreachable.

The remaining contracts below describe the design. Freeze the required path, transport, names, profile and token shape. Reconcile proposed routes, tool arguments and response fields with organizer clarifications and actual SDK schemas before publishing client examples.

## Mandatory evaluation access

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
| Account | POST /api/auth/signup, /api/auth/login, /api/auth/logout and GET/PATCH /api/profile |
| Catalogue | GET /api/restaurants and /api/restaurants/:id/menu |
| Basket | GET /api/cart, POST /api/cart/items and /api/orders/preview |
| Orders | POST /api/orders, GET /api/orders/:id and POST /api/orders/:id/cancel |
| Conversation | POST /api/chat with streamed events and GET /api/orders/:id/events for SSE |
| Operations | GET /health and a separate database readiness check |

Return concise typed errors for invalid input, unauthenticated access, inaccessible objects, closed stores, dietary conflicts, budget excess, stale approval and invalid transitions. Map these to MCP tool errors and suitable HTTP statuses. Never include another user's data. Test both public interfaces against the same service functions.

## Acceptance sequence

Issue two tokens. Search with the first, select a real eligible menu ID, add, view, preview and place once. Track the result, then cancel early. Repeat with an expired preview, changed cart and second identity. Verify denied access and zero duplicate orders. Confirm a request without a bearer cannot use tools. The internal probe function clarify is a controller decision, never a ninth MCP tool.
