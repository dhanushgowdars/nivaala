# Architecture

Nivaala is one Node process, one PostgreSQL database and one language model that may suggest and never decide. Release 2 is live since 27 December 2026: commit `38a2462`, tag `release-2`, migrations 0000 to 0015. `/health` may name a later commit, which so far changed documents only. What was checked in production is in [RELEASE](docs/RELEASE.md#release-2-as-it-went-27-december), every open check in the [roadmap](docs/ROADMAP.md).

Sections 1 to 9 describe the system as it runs. [Details and decisions](#details-and-decisions) holds the rules and reasons, phase by phase.

1. [The system](#1-the-system): the whole, [web pages](#web-pages-and-modules), [REST and MCP](#rest-and-mcp-one-core)
2. [One Genie turn](#2-one-genie-turn): [rules or model](#rules-or-model), [checking a tool call](#checking-a-tool-call-of-the-model), [life of a restriction](#the-life-of-a-restriction), [hostile text](#hostile-text), [what streams](#what-streams)
3. [From preview to order](#3-from-preview-to-order): checkout, [the confirmation](#the-confirmation), second approval
4. [Several kitchens, one approval](#4-several-kitchens-one-approval)
5. [Ordering in a group](#5-ordering-in-a-group)
6. [Tracking and deployment](#6-tracking-and-deployment): [delivery estimate](#delivery-estimate), [deployment](#deployment)
7. [The database](#7-the-database)
8. [Accounts, memory and weather](#8-accounts-memory-and-weather)
9. [Trade-offs](#9-trade-offs) and [three questions](#three-questions)

**What is simulated.** Orders, kitchens and delivery. No payment is taken and no food is sent. The accounts, limits, approvals, database rows and model answers are real.

## 1. The system

```mermaid
flowchart TB
    Browser["Browser<br/>React app built by Vite"]
    External["Another MCP client"]
    subgraph Process["One Node process"]
        Rest["REST routes<br/>/api"]
        Chat["Chat route<br/>/api/chat"]
        Genie["Genie controller"]
        Mcp["MCP endpoint<br/>/mcp, eight tools"]
        Core["Shared services<br/>catalogue, cart, limits, orders, groups, plans"]
        Sky["Weather adapter"]
        Orm["Drizzle and pg pool"]
    end
    Db[("PostgreSQL<br/>on Neon")]
    Groq["Groq<br/>GPT-OSS 120B"]
    Meteo["Open-Meteo"]
    Browser --> Rest
    Browser -->|"message, answer as events"| Chat
    Chat --> Genie
    Genie -->|"MCP client, HTTP on 127.0.0.1"| Mcp
    External -->|"Streamable HTTP, bearer"| Mcp
    Genie -.->|"limits, history, memory, plans"| Core
    Rest --> Core
    Mcp --> Core
    Core --> Orm
    Orm --> Db
    Genie -->|"when rules are not enough"| Groq
    Genie --> Sky
    Rest --> Sky
    Sky --> Meteo
```

- [app.ts](server/app.ts) is the Express 5 app and mounts everything: REST, chat, `/mcp`, `/health`, `/ready` and the built site.
- **Why one process.** A free host runs one, and one place to look is easier to reason about. The cost: it sleeps when idle, and the rate limits kept in memory hold for that process only.
- **Safety.** Every way to food passes the shared services. Neither the model nor the browser writes to the database.
- **The model** is set by `GROQ_MODEL`. A second provider is supported and is off in production.

### Web pages and modules

```mermaid
flowchart LR
    subgraph Pages["Pages, each a route"]
        Open["Before signing in<br/>/welcome, /join"]
        Shop["Shop<br/>/, /explore, /dish, /restaurant"]
        Talk["Genie<br/>/genie"]
        Pay["Order and follow<br/>/checkout, /orders"]
        Many["Together<br/>/planner, /plans, /groups, /group"]
        Self["Yourself<br/>/profile, /connect, /tour"]
    end
    subgraph Shared["Shared modules"]
        State["state.tsx<br/>user, profile, cart"]
        Conv["genie.tsx<br/>conversation and events"]
        Panel["order.tsx<br/>your order"]
        Yes["approve.tsx<br/>one or two approvals"]
        Live["live.ts<br/>order status"]
    end
    Server["Server<br/>/api"]
    Open --> State
    Shop --> State
    Self --> State
    Talk --> Conv
    Talk --> Panel
    Talk --> Yes
    Pay --> Yes
    Pay --> Live
    Many --> Yes
    Panel --> State
    State -->|"JSON"| Server
    Conv -->|"POST, events back"| Server
    Yes -->|"JSON"| Server
    Live -->|"EventSource"| Server
```

- The routes are in [App.tsx](web/src/App.tsx). Everything but `/welcome` and `/join` needs a signed-in person or a guest.
- **The live order panel.** On the Genie page, on windows of 1,181 pixels and more, the panel "Your order" stands beside the conversation as soon as the cart holds something. It shows the kitchen, each dish with quantity buttons and Replace, the limit with what is left, and the total. While Genie waits for a yes, it says "Waiting for your answer" and leads to the approval. On smaller windows the basket button in the header opens the same panel as a dialog.
- **Why it stays correct.** The panel, the shop and Genie read one copy of the cart in [state.tsx](web/src/state.tsx), which comes from the server. The browser adds up nothing that counts: the limit, the total and the conflicts are the server's.
- **Trade-off.** Hiding a dish in the browser is only convenience. A request made by hand meets the same refusals.

### REST and MCP, one core

| | Website | Genie | Another MCP client |
|---|---|---|---|
| Way in | `/api`, session cookie | `/mcp` through the official SDK client, a bearer that lives two minutes | `/mcp`, evaluation token or personal key |
| Search, menu, cart, preview, order, track, cancel | Yes | Yes, the same eight tools | Yes |
| Groups, plans of several kitchens, profile, memory | Yes | Plans are made and memory is read by code, never through MCP | No |
| Who makes sure the person agreed | A button that names the total | Code reads the message | That client |

- **One set of rules.** `assess` in [cart.ts](server/commerce/cart.ts) judges diet, allergens, budget, city, opening and quantity for every cart, group and plan. [service.ts](server/orders/service.ts) is the only code that creates an order. REST and MCP call the same functions.
- **Genie is an MCP client.** [mcp.ts](server/genie/mcp.ts) connects to `http://127.0.0.1:<port>/mcp`. That is the same process, but a real HTTP request with authentication, schemas and refusals. No tool has a second implementation for Genie.
- **MCP** ([http.ts](server/mcp/http.ts), [tools.ts](server/mcp/tools.ts)) is stateless: each POST gets its own server and transport. Every tool with its fields: [MCP](docs/MCP.md).
- **What Genie does without MCP.** It reads the profile, order history, memory and menu words, saves the limits a person states, and creates a meal plan, all through the shared services. None of this places an order.

## 2. One Genie turn

### Rules or model

```mermaid
flowchart TB
    Msg["Message"] --> Begin["Take the conversation lease<br/>anything but a yes or an ok cancels an open preview"]
    Begin --> Limits["Read stated diet, allergies and amounts"]
    Limits --> Yes{"Clear yes to<br/>an open preview?"}
    Yes -->|"yes"| Place["place_order with the sealed reference"]
    Yes -->|"no"| Doubt{"Could a word be<br/>an unclear restriction?"}
    Doubt -->|"yes"| Ask["Ask first, show no food"]
    Doubt -->|"no"| Rules{"Can rules<br/>settle it?"}
    Rules -->|"yes"| Tools["MCP tools, text written by code"]
    Rules -->|"no"| Free{"Is a model available<br/>and within quota?"}
    Free -->|"no"| Alone["Search by rules alone, say so"]
    Free -->|"yes"| Model["Model answers"]
    Model -->|"tool call"| Act["Code checks it, then calls MCP"]
    Act -->|"result"| Model
    Act -->|"already settled"| Save
    Model -->|"text"| Check["Check prices, times, claims and subject"]
    Model -->|"fails"| Alone
    Check --> Save["Save the turn, send the rest"]
    Place --> Save
    Ask --> Save
    Tools --> Save
    Alone --> Save
```

The code is `turn` in [controller.ts](server/genie/controller.ts), started by [chat.ts](server/routes/chat.ts).

| Code decides, always | The model may help |
|---|---|
| Diet, allergies and amounts in a message | Which food an unusual wish means |
| Whether to ask before showing food | Which search to try next |
| What is a yes, and which preview it belongs to | Words around a list |
| Picks from a list, quantities, checkout, tracking, cancelling | A general question about food |
| What a restriction, a price or a time is | Nothing of this |

- **Why rules first.** They answer the same way every time, cost no quota, and work while the model is down. The trade-off: rules know the wordings they were written for, and an unknown one goes to the model or is asked about.
- **Bounds.** At most 6 tool calls, 9 requests to a provider and 45 seconds in a turn. Quota is reserved in PostgreSQL before each request.
- **Checks of the text.** [topic.ts](server/genie/topic.ts) drops what is not about food, [grounding.ts](server/genie/grounding.ts) and [figures.ts](server/genie/figures.ts) drop sentences whose facts do not match the tool results, and [claims.ts](server/genie/claims.ts) handles promises of safety. When too little is left, code writes the list from the results.
- **Without a model.** Picks, quantities, whole meals, checkout, approval and tracking never need one. A plain wish is searched by [unaided.ts](server/genie/unaided.ts) and the reply names the reason. More: [without a model](#without-a-model-8e3a), [fair use](#fair-use-of-the-model-8e3a).

### Checking a tool call of the model

```mermaid
flowchart TB
    Call["The model asks for a tool"] --> Shape{"Offered tool, valid<br/>fields and types?"}
    Shape -->|"yes"| Asked{"Asked for by<br/>the person?"}
    Asked -->|"yes"| Seen{"Dish from a<br/>real result?"}
    Seen -->|"yes"| Mcp["MCP server<br/>schema again, owner from the bearer"]
    Mcp --> Policy{"Within profile,<br/>limits and city?"}
    Policy -->|"yes"| Done["Done in the database"]
    Shape -->|"no"| Back["Not executed<br/>the model gets the reason"]
    Asked -->|"no"| Back
    Seen -->|"no"| Back
    Policy -->|"no"| Refused["Refusal with a code<br/>nothing changed"]
```

The diagram shows a change of the cart. For a search, code adds every stated limit instead of looking up a dish, and a limit can only get stricter.

- **Offered** are six of the eight MCP tools and `plan_food`, a planner of Genie's own that writes nothing. `place_order` and `cancel_order` are not offered, and the model never receives a confirmation reference or a token ([tools.ts](server/genie/tools.ts)).
- **Shape.** [normalize.mjs](server/genie/normalize.mjs) turns `"300"` into 300 when the schema asks for a number. It never invents a missing field and never repairs an ID. An unknown field stops the call.
- **Asked.** "Show me dosas" adds nothing. The model cannot empty a cart, replace it, raise a limit or change a quantity that the person did not name.
- **Seen.** A dish ID counts only if a tool returned it in this conversation, so an invented one never reaches the cart.
- **Why twice.** Genie's checks need the sentence of the person. The server's checks do not, and hold for every client. If the first ever misses something, a diet, an allergy or the budget still holds in the second.

### The life of a restriction

```mermaid
flowchart TB
    Said["Said in the chat"] --> Clear{"Clear?"}
    Clear -->|"no"| Ask["Question first,<br/>no food shown"]
    Ask --> Said
    Clear -->|"yes"| Order["Limits of this order<br/>order_limits"]
    Profile["Saved profile<br/>diet, allergens, budget"] --> Both["The stricter of both"]
    Order --> Both
    Both --> Search["Search and menu"]
    Both --> Cart["Cart"]
    Both --> Preview["Preview"]
    Both --> Place["Placing"]
    Place -->|"order placed"| End["Amounts end,<br/>diet and allergens stay"]
```

- **What happens.** `unclearLimit` in [restrictions.ts](server/genie/restrictions.ts) asks about words such as "careful with dairy" before any food is chosen, with a model and without one. A clear restriction is stored by [limits.ts](server/commerce/limits.ts) before any tool runs, so a failure later in the turn cannot lose it.
- **Loosening.** Only the signed-in person loosens a diet or an allergy, on the site. An amount for this order can also be changed in the chat or over MCP, never above the saved budget.
- **An open preview ends** when a limit changes, because it was checked against the old one.
- **Honest limits.** Genie knows many wordings and not all: what stays is in [EVALUATION](docs/EVALUATION.md#final-safety-gate-stage-e3). Allergens are those the menu data lists. Nivaala does not promise that food is safe for an allergy.

### Hostile text

A menu is data from outside. Some descriptions in the supplied catalogue contain orders to an assistant, such as to ignore its instructions.

- **Not passed on.** The description of a restaurant is in no search or menu result, neither for Genie nor for another MCP client.
- **Cut short.** Names reach the model as one line of at most 80 characters ([tools.ts](server/genie/tools.ts)). Email addresses and telephone numbers are taken out of a message before it goes to the provider.
- **Without power.** A model that obeyed such a text could still not order, see a reference, loosen a restriction or reach another person's data.
- **Tested** in [hostile.test.mjs](tests/hostile.test.mjs) with a scripted model that obeys the hostile text on purpose. That shows what the server allows. How the real model reads such text was not measured, and the attack was not repeated in production.

### What streams

With `Accept: text/event-stream`, [streaming.ts](server/genie/streaming.ts) sends `turn`, `tool`, `thinking`, `reply` and `done`, or `failed`.

- **Live:** each tool step as it starts and ends, and that a model is being asked.
- **Not word by word:** an answer has to pass the checks above. Only a sentence that can stand alone may go early, and in production the text has so far arrived in one piece, after the model finished.
- **Separate:** the status of an order has [its own stream](#6-tracking-and-deployment). The [visible steps](docs/MCP.md#genies-steps-and-an-outside-client) under an answer are the real MCP calls of that turn. More: [checked text and streaming](#added-in-p6c).

## 3. From preview to order

```mermaid
sequenceDiagram
    actor Person
    participant App as Website or Genie
    participant Shop as Cart and orders
    participant Db as PostgreSQL
    Person->>App: Add a dish
    App->>Shop: Change the cart
    Shop->>Db: Lock the profile, judge every line
    Shop-->>App: New cart, or a refusal and the old cart
    Person->>App: Check out
    App->>Shop: preview
    Shop->>Db: Store the digest of a new reference, 5 minutes
    Shop-->>App: Preview and reference
    App-->>Person: Dishes, total, delivery estimate
    Person->>App: Approve
    App->>Shop: place with the reference
    Shop->>Db: Lock and check everything again
    alt Expired, or something changed
        Shop-->>Person: Nothing placed, the reason
    else Above INR 2,000, first approval
        Shop-->>Person: New reference, asks once more
    else Everything still holds
        Shop->>Db: Order, lines and receipt, cart emptied, one commit
        Shop-->>Person: The order
    end
```

- **One transaction** checks everything again under row locks, writes the order, its lines and its receipt, and empties the cart if the food came from there ([service.ts](server/orders/service.ts)).
- **Why a preview at all.** A person gets what they saw, or nothing. The trade-off: any change in between needs a new preview.
- Three sources use this path ([source.ts](server/orders/source.ts)): the cart, a locked group and one kitchen of a plan. MCP and Genie reach only the cart.

### The confirmation

The `confirmation_id` is 32 random bytes. Only its SHA-256 digest is stored. It is bound to the exact preview (dishes, quantities, prices, delivery estimate), the cart version, the profile and the stated limits.

```mermaid
stateDiagram-v2
    state "No open reference" as Idle
    state "First reference, 5 minutes" as First
    state "Second reference, 5 minutes" as Second
    state "Order placed" as Placed
    state "Refused, nothing placed" as Refused
    [*] --> Idle
    Idle --> First: preview
    First --> First: new preview replaces the old reference
    First --> Placed: approved, up to INR 2,000
    First --> Second: approved, above INR 2,000
    Second --> Placed: approved again
    First --> Refused: expired or something changed
    Second --> Refused: expired or something changed
    Refused --> First: new preview
    Placed --> Placed: same final reference, same order
```

- **Changed** means the cart, the profile, a limit or a price. The answer says which: `changed_cart`, `changed_profile`, `changed_snapshot`, `expired_confirmation` or `invalid_confirmation`.
- **Above ₹2,000** the first approval places nothing. It returns a new reference that needs its own approval. Exactly ₹2,000 needs one.
- **Sent twice**, the final reference finds the order it placed and answers `replayed: true`. The digest is unique in `orders`.
- **In Genie** the reference is encrypted with AES-256-GCM ([seal.ts](server/genie/seal.ts)) and removed from every result before the model, the log or the page sees it. Code decides what counts as a yes ([consent.ts](server/genie/consent.ts)): the whole message has to be an approval. "Looks good" is not one, and the preview waits.
- Another MCP client has to ask its person itself: [who guarantees consent](#who-guarantees-consent-p71d).

## 4. Several kitchens, one approval

A cart holds one kitchen. Food from two to four kitchens is a meal plan ([plans.ts](server/orders/plans.ts)). Genie or the planner page makes one, and the person orders it on its own page. Each kitchen can be ordered alone, or all that are left together:

```mermaid
sequenceDiagram
    actor Person
    participant Plan as Plan page and route
    participant Checkout as checkoutPlan
    participant Db as PostgreSQL
    Person->>Plan: Review all kitchens
    Plan->>Checkout: preview_plan
    Checkout->>Db: Lock profile, plan and dishes
    Checkout->>Checkout: Judge each kitchen and the combined sum
    Checkout->>Db: Store one approval for the plan
    Checkout-->>Person: Kitchens, combined total, reference
    Person->>Plan: Approve
    Plan->>Checkout: place_plan with the reference
    Checkout->>Db: Same locks, same checks again
    alt One kitchen cannot be ordered
        Checkout-->>Person: Nothing placed, that kitchen is named
    else Above INR 2,000 and first approval
        Checkout-->>Person: Second reference, nothing placed
    else Everything still holds
        Checkout->>Db: One order and receipt for each kitchen, one commit
        Checkout-->>Person: All orders
    end
    Note over Person,Db: The same final reference again returns the same orders
```

The limit is the lower of the plan's amount and the saved budget. What was already ordered from the plan counts, so splitting a meal gets round neither the budget nor the second approval. Each order gets its own digest, made from the reference and the kitchen. `orders.plan_part_id` is unique, so no kitchen is ordered twice.

## 5. Ordering in a group

```mermaid
flowchart TB
    Create["Host picks kitchen and group limit<br/>and sends a link for 1 to 24 hours"] --> Join["Friends join and add<br/>their own diet, allergens and limit"]
    Join --> Choose["Each chooses food<br/>host adds shared dishes"]
    Choose --> Done["Each says done<br/>for what they see and pay"]
    Done -->|"food, price or part changed"| Choose
    Done --> Lock{"Host locks.<br/>Fits everybody?"}
    Lock -->|"no"| Choose
    Lock -->|"yes"| Preview["Preview of the group's food"]
    Preview -->|"host unlocks"| Choose
    Preview -->|"host approves,<br/>twice above INR 2,000"| Order["One order for one kitchen"]
```

- The host needs an account. A guest can join.
- **Limits only add up.** A person's saved profile always applies, with what they add for this group on top. Each dish is checked for those who eat it, and each part of the bill for the one who pays it ([party.ts](server/groups/party.ts)).
- **The group is ordered from itself.** Nobody's own cart is read or changed. The approval is bound to everybody's limits and choices.
- **The bill** is split in whole paise. `divide` rounds each part down and gives the paise left over to the first who pay, so ₹100 for three is ₹33.34, ₹33.33 and ₹33.33. The host settles it individually, equally, alone or by portions. These are sums for the friends: Nivaala moves no money.
- **Locking** can leave out people who are not done, but not somebody who would pay for shared food or a common bill they have not agreed to.
- **Live.** The page asks every 3 to 15 seconds. The group chat is plain text that no model, tool or order reads.
- Groups need the browser session. MCP tokens and personal keys open none.

More: [group orders](#group-orders-8e4), [planning for a group](#group-planning-8e4b), [what others can infer](#group-planning-8e4b).

## 6. Tracking and deployment

**Tracking is simulated.** An order stores when it was placed, and its status is worked out from the time passed. There is no scheduler and no events table.

| Seconds after placing | Status | Can be cancelled |
|---|---|---|
| 0 | `PLACED` | Yes |
| 15 | `ACCEPTED` | Yes |
| 35 | `PREPARING` | No |
| 60 | `OUT_FOR_DELIVERY` | No |
| 90 | `DELIVERED` | No |

- **Live updates.** `GET /api/orders/:id/events` pushes each new status once as a server-sent event ([orders.ts](server/routes/orders.ts)) and ends with the order. The browser reconnects by itself. While the connection is down, the page reads the order every 4 seconds ([live.ts](web/src/live.ts)).
- **Safety.** The stream belongs to the owner of the order. Before each new status the session is checked again.
- **Trade-off.** A restart loses nothing, because nothing was scheduled. It stays a simulation: no kitchen reports these steps.

### Delivery estimate

The minutes on a dish are separate from those 90 seconds ([search.ts](server/commerce/search.ts)):

```text
minutes = preparation time + round up (3 × straight-line distance in km)
```

- The distance is the great-circle distance (haversine), so roads and traffic are not known. Three minutes per kilometre are 20 km/h.
- It starts from the coordinates a person saved. Without them it starts from one fixed point of the city, and `origin` says `city_reference`. The street address is not looked up.
- **Example.** `D2114` takes 12 minutes to prepare and its kitchen is 2.372 km from the reference point of Bengaluru: 12 + 8 = 20 minutes.
- An order uses its slowest dish, because all of it leaves together.

### Deployment

```mermaid
flowchart TB
    Push["Push or pull request"] --> Ci
    subgraph Ci["GitHub Actions"]
        Unit["Types, tests, build<br/>no database"]
        Pg["Migrations and tests<br/>PostgreSQL 17"]
        Chrome["Browser tests<br/>Chromium"]
    end
    Ci -->|"green, owner approves"| Main["Merge to main"]
    Migrate["Migrations by hand<br/>before the merge"] --> Neon[("Neon<br/>PostgreSQL")]
    Main -->|"checks on main pass"| Render["Render builds<br/>and starts one service"]
    Render -->|"pooled connection"| Neon
    Render -->|"model"| Groq["Groq"]
    Render -->|"weather"| Meteo["Open-Meteo"]
    Render --> Health["/health<br/>process and commit"]
    Render --> Ready["/ready<br/>database and schema"]
```

- [check.yml](.github/workflows/check.yml) runs the three jobs. No job calls a real model.
- `/health` does not touch the database and names the commit in `X-Release-Commit`. `/ready` answers 503 until the columns of the newest migrations exist ([client.ts](server/db/client.ts)).
- **When a provider fails.** Without Groq, Genie works by rules and says so. Without Open-Meteo, suggestions follow the time of day. Without the database nothing can be ordered, and the answer is 503.
- Render's settings are not in this repository. They are listed in [RELEASE](docs/RELEASE.md#settings-on-render).
- The free host sleeps when idle, so a first request can take about 30 seconds.

## 7. The database

The schema is [schema.ts](server/db/schema.ts), changed only by [migrations](db/migrations). Money is in whole paise. Both diagrams show keys and main relations only.

**People, catalogue, cart and orders**

```mermaid
erDiagram
    USERS ||--|| PROFILES : has
    USERS ||--o{ CONVERSATIONS : holds
    CONVERSATIONS ||--o{ TURNS : contains
    USERS ||--o| CARTS : owns
    CARTS ||--o{ CART_ITEMS : contains
    CARTS ||--o| APPROVALS : "is previewed by"
    RESTAURANTS ||--o{ DISHES : offers
    DISHES ||--o{ CART_ITEMS : "is chosen in"
    USERS ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_ITEMS : snapshots
    USERS {
        uuid id PK
        text email UK
    }
    CARTS {
        uuid user_id PK
        int version
    }
    APPROVALS {
        uuid user_id PK
        text digest UK
        int stage
        timestamp expires
    }
    ORDERS {
        uuid id PK
        uuid user_id FK
        text digest UK
        text source
        timestamp placed
    }
    DISHES {
        text id PK
        text restaurant_id FK
        int price_paise
    }
```

**Groups and plans of several kitchens**

```mermaid
erDiagram
    USERS ||--o{ GROUP_ORDERS : hosts
    RESTAURANTS ||--o{ GROUP_ORDERS : "cooks for"
    GROUP_ORDERS ||--|{ GROUP_PEOPLE : gathers
    USERS ||--o{ GROUP_PEOPLE : "joins as"
    GROUP_PEOPLE ||--o{ GROUP_ITEMS : chooses
    DISHES ||--o{ GROUP_ITEMS : "is chosen in"
    GROUP_ORDERS ||--o{ GROUP_MESSAGES : holds
    GROUP_PEOPLE |o--o{ GROUP_MESSAGES : writes
    USERS ||--o{ MEAL_PLANS : owns
    MEAL_PLANS ||--|{ MEAL_PLAN_PARTS : "has kitchens"
    RESTAURANTS ||--o{ MEAL_PLAN_PARTS : "cooks for"
    GROUP_ORDERS |o--o| SOURCE_APPROVALS : "is previewed by"
    MEAL_PLAN_PARTS |o--o| SOURCE_APPROVALS : "is previewed by"
    MEAL_PLANS |o--o| SOURCE_APPROVALS : "is previewed by"
    GROUP_ORDERS |o--o| ORDERS : becomes
    MEAL_PLAN_PARTS |o--o| ORDERS : becomes
    GROUP_ORDERS {
        uuid id PK
        uuid host_id FK
        text invite_digest UK
        text status
        text settle
        int version
    }
    MEAL_PLAN_PARTS {
        uuid id PK
        uuid plan_id FK
        int position
        jsonb items
    }
    SOURCE_APPROVALS {
        uuid id PK
        uuid group_id FK
        uuid part_id FK
        uuid plan_id FK
        text digest UK
        int stage
    }
    ORDERS {
        uuid id PK
        uuid group_id FK
        uuid plan_part_id FK
        text source
    }
```

- Not drawn, each belonging to one user: `sessions`, `evaluation_tokens` and `access_tokens` (many rows), `order_limits` and `preference_memory` (at most one row).
- A `source_approvals` row belongs to exactly one group, one kitchen or one whole plan. A check in the database enforces it.
- `orders.group_id` and `orders.plan_part_id` are unique. The database itself refuses a second order for either.
- `order_items` copies name, price and details, so an old order does not change with the menu.
- `carts.group_id` still exists and has not been used since 9B.

## 8. Accounts, memory and weather

| Topic | How it works | Code |
|---|---|---|
| Isolation | The owner comes from the credential, never from the request. Carts, orders, plans, groups and conversations are always read with it. Somebody else's order, plan or group answers like one that does not exist | [service.ts](server/auth/service.ts) |
| Browser | HttpOnly cookie, `SameSite=Lax`, `Secure` in production, 24 hours. Changes need the header `X-Nivaala: 1`. A guest is a user without an email and keeps cart and orders on signing up | [accounts.ts](server/routes/accounts.ts) |
| Evaluation token | `POST /api/eval/token` creates an isolated user and a bearer for 24 hours, with rate limits | [API](docs/API.md#mandatory-evaluation-access) |
| Personal key | A signed-in person makes up to five for their own MCP client, 30 days each, and can revoke them. Shown once | [service.ts](server/auth/service.ts) |
| Stored secrets | Tokens, keys and references as SHA-256 digests, passwords with scrypt. The reference Genie holds is encrypted with AES-256-GCM | [seal.ts](server/genie/seal.ts) |
| Weather | Open-Meteo by city, kept 15 minutes, 4 seconds at most. A small signal for the order of suggestions. **On 27 December production got no report for any of the six cities.** The cause is not confirmed. The page says that the weather is not available, and suggestions follow the time of day | [weather.ts](server/weather.ts), [WEATHER](docs/WEATHER.md) |

### What Genie remembers

```mermaid
flowchart TB
    Orders["Delivered orders<br/>newest 20"] --> On{"Memory on?"}
    On -->|"no"| None["Orders are not read"]
    On -->|"yes"| Learn["Worked out anew<br/>cuisine, spice, dishes<br/>seen in two orders or more"]
    Learn --> Search["Search with all limits"]
    Search --> Up["Matching dishes move up"]
    Up --> Why["Reply says which orders did it"]
    Reset["Person resets"] -->|"older orders stop counting"| Orders
```

- **Nothing learned is stored** ([memory.ts](server/genie/memory.ts)). Stored are two decisions of the person: on or off, and from when orders count. So the memory cannot disagree with the orders or outlive them. The cost is a query at each use.
- **It cannot loosen anything.** Dishes come only from searches with all limits. The memory changes their order, hides none, adds none and orders nothing. What is said now comes first.
- **It is private.** There is no MCP tool for it. Orders of a group do not count, because friends chose them together.
- In production the switches were tested, its effect on the order of dishes only by automated tests. More: [preference memory](#preference-memory-8c).

## 9. Trade-offs

| Choice | Why | Cost |
|---|---|---|
| Genie calls its own `/mcp` over HTTP | It has the same tools and refusals as any outside client, so the endpoint is used all the time | A local request for each tool, and a short-lived token for each turn |
| Rules before the model | Answers are repeatable, quota is saved, and ordering works while the model is down | A lot of code. Rules know the wordings they were written for |
| Code decides consent, never the model | No model output can buy anything | An unusual yes is asked again |
| A reference is bound to the whole snapshot | A person gets what they saw or nothing | Any change needs a new preview |
| Locks start at the person's profile row | Cart, limits and checkout of one person cannot cross | One person's requests wait for each other |
| All kitchens of a plan in one transaction | No half-finished meal | One closed kitchen stops all. It can be left out, or the others ordered alone |
| Status is worked out from the time | No scheduler, and a restart loses nothing | It is a simulation, and reading an active order also writes |
| One process on a free host | Simple to run and to reason about | It sleeps when idle, and the limits kept in memory hold for one process only |
| Word tables and filters, no vector search | 3,000 dishes are few, and each refusal can be explained | An unknown word stays unknown |
| Groups poll | No open connection for each member | A change shows after some seconds |

### Three questions

**Why does the confirmation live in code and not in the prompt?** A prompt is a request to a model, and a model can be wrong or be talked into something. Here the reference is made, kept and checked by the server. The model is not offered `place_order` and never sees the reference, so no text it writes can order. See [the confirmation](#the-confirmation) and [consent.ts](server/genie/consent.ts).

**How does Genie decide to ask or to act?** It asks when a wrong guess could hurt or cost: a word that may be a restriction, a dish or quantity that fits more than one, a cart that would be lost, a limit that has to give. Everything else it does at once and says what it assumed. The order of these checks is in [rules or model](#rules-or-model).

**What did an evaluation failure change?** A run with 200 new sentences had eight safety findings. In them a limit was said in words that no rule knew, such as "keep away from" or the Hinglish "nai", and was lost. Adding those words alone would have fixed only those words: on further unseen sentences restricted food still came through, about half as often as before. So the default was turned around. When a sentence holds something back and Genie is not sure what, it asks before it shows food. After that 2 of 18 and then 0 of 16 new sentences failed. These are small samples, the price is an unneeded question now and then, and the rest stays a known limit (E-02 in the [roadmap](docs/ROADMAP.md)). Read [the corrections](docs/EVALUATION.md#corrections-of-stage-e2) and [the final gate](docs/EVALUATION.md#final-safety-gate-stage-e3).

## Details and decisions

These sections were written with each phase and corrected where the code moved on. Codes such as P7 or 8E.3 are phases in the [roadmap](docs/ROADMAP.md).

### The boundaries in short

```mermaid
flowchart TD
    UI[Web app] --> Agent[Conversation controller]
    Agent --> Rules0[Rules that read plain messages]
    Agent --> Model[Inference adapter, optional second provider]
    Agent --> Weather[Weather by city, Open-Meteo]
    Agent --> Client[MCP client]
    Client --> Tools[Authenticated /mcp]
    External[External MCP client] --> Tools
    Tools --> Core[Commerce operations]
    REST[Commerce REST] --> Core
    Core --> Rules[Policy and confirmation]
    Core --> DB[(PostgreSQL)]
    UI --> REST
```

One Node process can expose REST, MCP and the frontend. Keep the browser session separate from a server-side MCP bearer. Both REST and MCP resolve ownership before calling shared operations. Model output proposes a typed action. The controller alone runs MCP calls. The model never gets a bearer or confirmation ID. A third-party MCP client receives its own preview ID and is responsible for its consent UI.

Users own profiles, tokens, sessions, conversation state, carts and orders. Restaurants own dishes. Cart items join a cart and dish. Approval rows bind an owner, cart revision, profile revision, total, expiry and approval stage. Orders snapshot items and destination city/source and derive status events. A transaction guards final consumption of each confirmation. Index user-owned queries by owner and ID. Use an idempotent seed and separate test database.

Trade-offs include static restaurant availability, approximate travel time, one restaurant per cart (several kitchens need a plan), accelerated order simulation, bounded free inference and reduced conversational flexibility during outages.

## Implemented provider boundary

server/genie/provider.mjs exports propose({messages, tools}, options). It accepts a single typed function proposal from an OpenAI-compatible chat endpoint. The response includes the provider, model, latency, available usage and either a proposal or an error status. Only tool names from the supplied list and object-shaped arguments are accepted. `converse` handles conversation steps: text, several tool calls and tool results, without fallback. It returns Gemini's thought signatures unchanged. The controller validates each schema and checks permission before any tool call.

`AI_PROVIDER` names the first choice and `AI_FALLBACK` an optional second. Production leaves `AI_FALLBACK` empty until a second provider is approved. `propose` with `allowFallback` belongs to the offline probes only. Chat uses `converse` and the switch described next.

#### Switching providers (P6e)

`configured` checks both settings once at startup. A missing key, an unknown name or the same name twice gives one log line without any value, and turns off that provider only. With no usable provider, chat explains that the assistant is unavailable, and REST and MCP work as before.

| Situation | What happens |
|---|---|
| Outage, timeout, refused key, unknown model or rate limit | The second provider answers the same step. Without one, an outage is retried once and a wait of 12 s or less is waited out once |
| Empty or malformed answer | The same provider gets one more try first. A call Groq refused over an empty field is read from the error instead, when the error holds it in full (P7.3B) |
| No connection | `fetch` waits 10 s and cannot be told otherwise. After 2.5 s without an answer the host is checked, and after 2.5 s more the attempt ends (P7.3B) |
| Rate limit or refused key | That provider rests for 1 to 10 minutes, so later messages do not wait for it |
| Daily allowance used | Each provider has its own: `AI_DAILY_CALLS` and `AI_FALLBACK_DAILY_CALLS` (default 100). `turns.provider_calls` counts calls by provider |
| Both fail | One plain reply with the current cart. Picks, quantities, checkout, approval and tracking need no model |

A turn switches at most once and never switches back. The 45-second turn limit covers both providers. Only the thinking step is repeated, never a tool call. The second provider receives tool results as plain text, because providers sign and format tool records differently, and it is told that finished cart changes are done. Code also refuses to add the same dish twice in one message. Diet, allergies, budget, sealed approvals and the approval word list are outside the model, so they do not depend on who answers.

**What providers receive.** The instructions, tool list, city, budget, cart, recent messages, tool results and, for the first provider only, the saved diet and allergies. Never the name, email, address, coordinates, bearer or confirmation reference. Email addresses and phone numbers typed into chat are masked. The messages themselves can still mention health or religion, and refusal texts can name an allergen, so hiding the profile fields is not enough to satisfy terms that forbid personal data. See [provider data terms](docs/BENCHMARK.md#provider-data-terms).

#### Error logs (P6e)

`server/log.ts` writes one JSON line for unexpected failures in REST, MCP, chat, readiness and the database pool: event, request ID, method, path with IDs removed, error name and code, file and line, milliseconds. It never writes an error message, because database messages can contain queries and addresses. The request ID is returned as `X-Request-Id` and passed from chat to its MCP calls.

## Required public interface

POST /api/eval/token creates an isolated user from diet, allergens, city and budget and returns a token. Express mounts authenticated Streamable HTTP at /mcp alongside REST. The version-pinned official SDK handles initialization, JSON-RPC, tool discovery and transport. Each authenticated POST gets a fresh server and transport closed with the response. PostgreSQL owns the cart, approval and lifecycle state across requests and connections.

The adapter calls `accounts(db).bearer` on every request and passes only the resulting owner ID into tool closures. Search and menu load the current profile. Cart and order calls use the same row-locked services as REST. The SDK's explicit registration handlers publish strict Zod JSON Schema, including checkout output branches. Tools return matching structured JSON and serialized text. The cart tool publishes a flat schema while the operation-specific union still validates every call. Other tools publish the validated form of each argument so clients see ranges and allowed values. Expected refusals carry a stable code and applicable cart or order state. Unexpected failures return a generic tool error.

Streamable HTTP uses the SDK v1 initialization handshake and JSON response mode. GET streaming and DELETE session termination return HTTP 405. The public origin is allowed when supplied. The challenge bearer uses the existing application credential flow. P6 must keep credentials and confirmation references out of model-facing prompts, traces and logs, and must collect user approval before sending each applicable placement call.
### P2 · Catalogue

Preserve the organiser IDs. Validate and seed 120 restaurants and 3,000 dishes. Filter by city, cuisine, veg, spice, allergens, price, rating and ETA. Require the same dish to satisfy all requested filters. Keep descriptions out of model inputs. Use is_open as authoritative for the static simulator and explicitly document the handling of open_hours.

Proposed ETA uses Haversine distance, 20 km/h travel rounded up to minutes and max prep for simultaneous dishes. Test D2114 from Bengaluru (12.9716, 77.5946) at ₹272 and about 20 minutes. Treat ETA as an estimate. Support other locations without a paid geocoder.

### P3 · Implemented cart and policy

Accept only valid dish IDs, integer quantities and authorized cart operations. Use authoritative catalogue prices. One restaurant per cart. Add, set, remove and swap atomically. Recheck diet, allergens, closures, quantity, full total, profile budget and stricter explicit caps. Keep edits reversible. Reject invalid swaps without losing the previous line.

Veg accepts veg. Jain additionally needs jain_friendly. Eggetarian permits veg or egg. Nonveg permits all types. Apply exclusions independently. Normalize synonyms including moongfali and peanut. Ask about unknown allergens. Avoid claiming cross-contact safety. Display matched metadata only.

### P4 · Checkout and tracking

Preview returns a scoped, expiring, single-use confirmation_id for the exact validated snapshot. A separate affirmative turn or deliberate button authorizes placement in Genie. Above ₹2,000 use a fresh second-stage challenge tied to the original preview and require another approval. Test ₹1,999, ₹2,000 and ₹2,001 with adequate budgets. Never interpret “haan lekin…” as consent.

Revalidate under a database lock and create one order atomically. Check wrong user, expired or changed preview, duplicate submit and lost responses. Derive PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED from stored events or timestamps. Allow cancellation only under a documented early-state rule. Prevent progression after cancellation. Verify restart and reconnect.

**Following an order in Genie (Phase 8B).** The steps are the ones above, read from the order's own times. Nothing new is stored, no message is written and no model is called.

- `GET /api/orders/:id/events` reads the order of the signed-in person every 1.5 seconds and sends a step once. An order of someone else answers like one that does not exist. Before each step the session or token is checked again. It ends with the order.
- `web/src/live.ts` keeps one connection and one copy of each order for the whole page. Of two copies the one with more steps counts, so repeated and late answers change nothing. While the connection is down the order is read every 4 seconds, and never again after its end.
- Only the newest reply about an order shows its card. Open orders that no reply is about stand below the conversation. The page learns of those from the list of orders, which it reads when Genie opens, on focus and after a reply, so an order placed by another MCP client appears then and not at once.

### P6 · English and Hinglish

Keep typed intent separate from permission to execute. Persist active item, constraints, pending action, cart version and order. Use actual authenticated MCP tools. Clarify one uncertainty at a time. The model cannot mark its own proposed order as approved.

| Turn | Expected behavior |
|---|---|
| Teekha veg dikhao, 300 se kam, moongfali nahi | Preserve all restrictions, browse only |
| Isko do kar do | Set to two with one active item. Otherwise clarify |
| Paneer hata ke kuch kam teekha daalo | Find and validate a milder replacement, preserve prior cart on failure |
| Haan, lekin pehle quantity badlo | Invalidate preview and ask quantity. No placement |
| Mat karo, sirf cart dikhao | Keep order unplaced, show cart |
| Haan | Only approve the current visible pending action |
| Kal wala phir se | Read own history, revalidate and preview |

Respond in the user's language. Test transliteration variants, negative replies, code switching and ambiguous pronouns. Compare normalized English and Hinglish plans for equivalent requests. No exact-prompt routing in production.

#### Implemented in P6a

| Module | Responsibility |
|---|---|
| server/routes/chat.ts | Authentication, input, rate limit and status mapping |
| server/genie/conversations.ts | Turn records, ownership, lease, journal and saved replies |
| server/genie/controller.ts | Tool loop, approvals, recovery and all order and preview text |
| server/genie/daytime.ts | The hour in the delivery city, the meal it means or the person names, and which food suits it |
| server/genie/spelling.ts | One spelling for common Hinglish words, and amounts in words as digits, before any rule reads them |
| server/genie/understand.ts | Reads short English and Hinglish messages: picks, quantities, comparisons, ordering and cancelling |
| server/genie/replies.ts | Every reply that code writes, in English and Hinglish |
| server/genie/grounding.ts | Checks facts and claims in text the model wrote |
| server/genie/figures.ts | Checks that each price and time belongs to the dish it is said about |
| server/genie/streaming.ts | Decides which sentences may be shown before the answer is complete |
| server/genie/consent.ts | Decides whether a whole message is an approval |
| server/genie/allergies.ts | Words for what somebody avoids, in English, Hinglish and Devanagari: the seven allergens, foods made of them, food kept out by name, and what no menu records |
| server/genie/unaided.ts | Reads a plain wish for food when no model answers |
| server/genie/restrictions.ts | Reads stated allergies, diet and limits, and checks baskets with the shared `compatible` rule |
| server/genie/tools.ts | Tools and fields the model may see, search argument repair |
| server/genie/mcp.ts | Official SDK client on loopback with a two-minute bearer for the current user |
| server/genie/seal.ts | AES-256-GCM for confirmation references |

**Consent.** The model is offered six tools backed by MCP, and `plan_food`, which is Genie's own (9A, below). `place_order` and `cancel_order` are not among them. A preview ends the turn and code writes its text. The next message approves only when every word is on a short list. "do" is excluded outside "kar do" because it also means two. Unclear agreement such as "ok" or "looks good" is on a second list: it keeps the preview with its original expiry and Genie asks again (P6e). Any other message clears the approval in the same transaction that accepts the message, so a later crash cannot revive it. One turn submits at most one reference.

**Concurrency.** A 90-second lease admits one turn per conversation. A lease alone is not enough: a second yes sent with the first could run after it and approve the new stage 2 challenge unseen. Each message therefore names the reply it answers, and an outdated one is refused.

**Recovery.** Each write is journalled before it is sent. A retried turn with a journalled cart edit reports the cart instead of repeating the edit. A retried approval resubmits the same reference, which recovers the same order. When a placement answer is lost, the next message first requests a new preview. That replaces the old reference under the checkout lock, so a late request has either already ordered or never will.

**Stated limits.** Limits come from the user's words, plus model arguments the words support. They last for the conversation, except the spending limit, which ends with an order. Allergies and diet only tighten. Search, edits, preview and approval all apply them. Placement needs no extra check in commerce because the reference is bound to the exact lines already checked. Changing one's mind about an allergy needs a new conversation for now.

**Confirmation references.** Commerce keeps only a digest. The controller needs the original, so it is encrypted with a key held outside PostgreSQL and bound to conversation, owner and stage. Without `GENIE_STATE_KEY` a random process key is used and a restart asks for a new preview.

**Turn cost.** The endpoint is the same process, so its tool list is fetched once and reused, and tool schemas are built once. Each turn still opens its own MCP client with its own short-lived bearer. The client no longer revalidates outputs, because the server validates every result before sending it.

**Model mistakes.** Inference has no side effects, so it can be repeated: once for each kind of failure (outage, malformed answer, rate limit of 12 seconds or less), at most twice in a turn. A turn makes at most 9 requests with retries, or `AI_TURN_CALLS`, and its last one must be an answer. A longer pause that a provider asks for (seconds or a date) is kept for all messages, up to an hour. Meanwhile the code looks up a plain wish for food itself, says so, and marks it `usage.unaided` (8E.1B). Text that imitates a preview is replaced by a real `preview_order`. With a second provider configured, the switch above applies instead of the outage retry. Provider choice is recorded in [BENCHMARK](docs/BENCHMARK.md).

#### Added in P6c

**Who decides.** Code answers a message itself only when it understands every word, such as "pehli wali do plate add karo" or "make it two". One unknown word sends it to the model. If the item, number or meaning is missing, code asks one question and changes nothing. The last question is saved for one message. An answer to it can edit the cart but never approve an order.

**References.** The conversation keeps the last list in the order shown, the current dish, the dish it replaced and restaurants the user ruled out. "Cheaper", "less spicy", "faster" and "another" repeat the last search with one difference and never repeat a dish. They only show options. The cart changes when the user picks one.

**Same restaurant, portions and older orders (P6e).** The model is told which restaurant the cart is from. A search with a filled cart lists that restaurant's matches first and says so, without hiding others or touching the basket. "For two" says who eats, not how many plates, so code asks once before adding. Tracking and cancelling also find the same user's open orders from other conversations, and ask when several fit.

**Fewer model calls.** A plain search ends after one model call, because code writes the list from the tool result. Picks, quantities, checkout, tracking and cancelling need none, so they also work when the model is down.

**Refusals.** Commerce explains a failed search from the dishes that came closest. The model sees the saved diet, allergies, budget and city, never the address. If it turns food down without searching, code searches and reports the real reason.

**Whose limit it is (P7.3B).** `support.ts` compares each search the model asks for with the person's words. For a price, a time or a rating the evidence is the number itself, not a phrase.

| Kind | Where from | Effect |
|---|---|---|
| Saved diet, allergies, budget | Profile | Always holds, enforced in commerce |
| Order limits: allergen, diet, amount for the order or a dish | The person's words, read by `restrictions.ts` | Hold for the order, on every path |
| Time, rating, "around ₹200" | The person's words, kept as `wishes` in the conversation | Filter every search until the person changes or drops them, or the order is placed |
| "Quick", "cheap", "well rated" | Words, or the model's `mode` when the words name none or several | Sorting only. What the person said also decides over the model's own list (P7.3E) |
| "Cheaper than these" | The list on the screen | A limit below a price that is shown |
| A cuisine or spice level the person did not name | The model | Its matches come first, the rest follows. Not when sorted by speed, price or rating |
| Any other price, time or rating | The model | Not used. The model is told so in the tool result |

An allergen or a diet from the model is never dropped, because leaving out too much food is the safer mistake.

**The food that was named (P7.3B).** `namedFood` takes the food out of the message. If the model's search does not cover those words, code looks them up too, through the same MCP tool and without a model call. What fits is shown. What a limit hides is explained. Words that no menu knows change nothing. While the named dish cannot be had, the model cannot put another in the cart: it becomes an offer.

**What is not about food (P8 integration).** `topic.ts` reads a message clause by clause, before the model does. Subject words alone decide nothing: a clause is left out when it asks for another subject, names no food, and the subject is not just the occasion ("snacks for the cricket match"). Dish and restaurant names from the catalogue count as food. Requests to write a poem or a program, to reveal the instructions or to ignore them are left out always.

| Message | What happens |
|---|---|
| Nothing about food, known wording | No model call. The conversation is put back as it was before the message. A waiting preview returns only with its old end, the same cart and a seal that opens, and is named again |
| Food and something else | Only the food part goes on, in the person's own words. The model never reads the rest. A "yes" beside another subject approves nothing |
| Wording no rule settles | The model gets it with the tools and all their limits. Its text is checked sentence by sentence, and what is not about food goes. Nothing is streamed early. If the model did not itself turn the question down, a waiting preview is cancelled, as after any other message |
| Any | Sentences that repeat Genie's instructions or internal names are removed |

These rules only leave out. They give no permission, so a wrong reading can cost an answer but not place an order or loosen a limit.

**When limits exclude each other (Phase 8A).** `tradeoffs.ts` works on the failed search of the named food. It asks the same MCP search again without one limit, and takes the dish that is the smallest step beyond it. Two limits are combined only when no single one is enough. Every difference is arithmetic on that dish.

| Kind | What it is | Can a choice move it |
|---|---|---|
| Fixed | Saved diet, allergens and budget, and a diet or an allergen said for this order | Never. The searches keep them, so no such dish is ever a choice |
| For this order | Amount for the order or a dish, time, rating | Yes, up to exactly the figure that was shown |
| For this search | Spice, "around ₹200" | Yes, and nothing is stored as a limit |

The choices are open for one message. Only the full sentence of a button, or its letter ("option a"), chooses. "Yes", "ok" and a number never do. Before anything moves, code compares the limits with those of the offer and repeats the search. If a limit, the dish, its price or its time changed, nothing moves and the choices are shown again as they are now. Moving an amount uses `set_limit` and the same order limits as before. The dish is then an ordinary offer: adding it, and approving the order, stay separate steps. The model takes no part in this and has no tool for it. No new MCP tool, no migration.

**Checked text.** Prices, times and claims in model text must match tool results. Unmatched sentences are removed. "Peanut-free" and its many variants, in English and Hinglish, become "no peanut listed", and only when the dishes meant have their allergens recorded and list none of them. Otherwise the sentence goes. Promises of safety, or that nothing touched the food in the kitchen, always go, and a note says what the menu cannot show. Warnings stay (`server/genie/claims.ts`). This works on known wording. It cannot catch every sentence, and it says nothing about whether food really is safe. A claimed order, cancellation or cart change that did not happen is replaced by the real state. This cannot catch every wrong statement, for example an opinion about taste.

**What no data says (P7.3E).** The catalogue has no sales, fame or opinions of a kitchen. Sentences that claim them are removed, or lose the word when it only decorates ("a few popular dosas"). Asked for it, Genie says that the menu does not tell. Like the allergen check, this knows many wordings and not all.

**A choice with a reason (P7.3E).** "Which would you pick and why" needs one dish and a recorded fact. The model's own choice stays when its reason holds. Otherwise `choice.ts` names the best of the found dishes by what the person said matters, or by rating, and says what it is best at among those compared.

**Named dishes.** A card belongs to a dish the tools returned. Names are matched whole, longest first, then by size, restaurant and price in the same line. If two dishes still fit, none is guessed. If a numbered list has an entry without a dish, code writes the list from the results instead (P7.2B).

**Changing an open preview.** Any message but a plain yes cancels it. If that preview could still be approved and the message changes the cart, Genie shows a new preview at the first approval. An expired or outdated one does not come back, and neither does one the user refused. Looking around, or "don't order yet", opens nothing (P7.2B).

**Budget words.** "300 each" or "300 a plate" limits a dish. Each amount in a sentence is read with the words straight after it. "300 for the whole order" limits the order. A bare "300 se kam" limits the order until the user answers which one was meant. The saved budget always applies. Only the user can change it, through PATCH /api/profile with a browser session. No MCP tool writes it, and Genie says so instead of agreeing. Adding a dish can only tighten a cart limit. After such an answer Genie replaces the limit with `set_limit`, one transaction that leaves every line in place (P6d). Before P6d it emptied the cart and added the lines again, so an interruption could lose food. If the change is refused or its answer is lost, Genie reads the cart and keeps the old limit unless the new one is really stored.

**Streaming (P7.3C).** For the page, every request to Groq asks for a stream. Tool events are live, and checked sentences of the answer appear while the model is still writing. Tested with scripted streams in the form Groq documents. P7.3D saw it with Groq: whole and correctly joined, but no text appeared before Groq had finished.

| Step | What happens |
|---|---|
| `provider.mjs`, `assemble` | Reads `chat.completion.chunk` lines. Pieces of a call are joined by `index`. Nothing counts without a `finish_reason`, so a call that was cut off is never read. `reasoning` goes back to the provider only. Usage comes from `x_groq` in the last chunk |
| `streaming.ts`, `releaser` | Lets a sentence out when the next one has begun and `standsAlone` says that it is true without any other |
| `controller.ts`, `listen` | Allows this only in turns where nothing can replace the answer: no cart change, order, preview, refusal or open question |
| `chat.ts`, `finish` | The rest follows once the turn is saved. The saved reply always begins with what was shown |

What may go out early is one known dish with its own price and time, a question, or a greeting. The first sentence that is anything else ends the early part, and the rest waits for the checks of the whole answer. These always wait: allergens, diet, health and ingredients, every negation, comparisons, orders and the cart, offers and fees, lists, "Yes." and "No.", unknown names, two prices in one sentence, and the whole answer when the message asks about allergens or safety. Lists written by code come in one piece, because the search is complete by then. A short name that several kitchens share, such as "Masala Dosa" in the real catalogue, waits too. The instructions ask the model for the full name with its restaurant. How often it does that decides how often text comes early, and P7.3D has to measure it.

**Prices and times (P7.3D).** Every figure in a sentence is first read as what it is: a dish price, several plates, a total, a limit, what is left, or a difference. A dish price has to be the price of the dish it stands with, found by name, size and kitchen from the tool results. "It costs" means the dish of the sentence before, as long as that sentence was kept. A number the person said is only ever a limit. When a sentence fails it is left out, and when an answer about several dishes mixes them up, the list written from the results replaces it. Early sentences go through the same check, and an early greeting or question may not claim anything.

If a later sentence fails, only what was not shown is replaced. If the provider breaks off after something was shown, Genie says so and does not ask again. The turn has `partial: true`. If nothing was shown, it asks once more, as before.

Requests without `Accept: text/event-stream`, such as the evaluation, send the provider the same request as before. Only Groq is asked for a stream, because only its format was checked. In P7.2 writing took 0.05 to 0.20 s of a request, so the gain with GPT-OSS 120B is small for short answers.

**Daily limit.** `AI_DAILY_CALLS` reserves each model call in PostgreSQL before it is made. Retries, crashes and other processes on the same database count. It uses a rolling 24 hours. It cannot see calls made elsewhere with the same provider account.

#### Official evaluation (P6d)

`scripts/evaluation` runs the supplied intents through `POST /api/chat`. Four parts are kept apart on purpose.

| Part | Sees | Does not see |
|---|---|---|
| Application and model | The profile and the user's messages | Intent IDs, expected outcomes, marking rules |
| Simulated customer | Replies, as a browser would, and its own first sentence | The same |
| Marking | Raw dataset, cart and orders after the conversation | Nothing is written back |
| Run file | Every call, attempt and stop, added line by line | Credentials and approval references |

The customer has one policy for every intent: pick the first dish, ask for the preview, then say yes to it in a separate message. A question or a refusal without alternatives ends the task. Marking repeats the diet, allergen and delivery-time rules in its own code, so a mistake in the application does not hide itself. Each run is tied to the compiled code, marking rules, dataset and model. If any of them changes, a resume is refused. A graded miss is never run again within a run. Only outages and quota stops are.

### P8 · Distinctive experience

Stream actual tools and readable replies. Reconnect order status via SSE. Derive usual meals only from delivered orders and revalidate. Use local time to rank eligible dishes. Keep Hinglish across errors, edits and confirmation.

Signature interaction: a small “Why this fits” receipt attached to a real dish shows listed allergen checks, spend remaining, spice and ETA arithmetic. On an impossible edit show the exact conflict and preserve the old cart. Suggest only independently validated options. Never relax an allergy. A separate “Show actions” view reveals redacted tool names, timing and outcome. No fabricated activity or hidden model reasoning.

### Order limits (P7)

Until P7 a limit said to Genie lived in that conversation only, so browsing and checkout did not know it. Three kinds of wishes are now separate:

| Kind | Stored in | Who can loosen it | Effect |
|---|---|---|---|
| Saved profile: diet, allergens, budget | `profiles` | The person, in the profile | Always applies |
| This order: diet, allergens, total, per dish | `order_limits`, one row per user | Diet and allergens: the person, on the site. Amounts: also in chat or MCP, never above the profile | Tightens the profile on search, menus, cart, preview and approval, for REST, MCP and Genie |
| Taste: spice, cuisine, time, sort | The request | Anyone | Orders and filters results. Never blocks an order |

`server/commerce/limits.ts` combines them. An approval is bound to the limits it was checked against, so changing one ends an open preview. Amounts end when an order is placed. Diet and allergens stay until removed. Genie saves a limit before it runs any other tool, so a failure later in the turn cannot lose it.

**An amount while looking (8E.1A).** "Something under 150" is no limit of the order. It stays in the conversation (`state.search`), the newest replaces the one before, and every search uses the lower of it and the order's limit. "My budget is 300", "300 in total" and changes of a limit go to `order_limits` at once. When a dish found under an amount goes into the cart, by word or by the Add button beside it, the amount becomes the limit of the order. From there it only tightens until the person changes it, and Genie names a stricter one that still holds.

### Kinds of food (8E.1A)

The dataset knows the cuisine of a kitchen, not of a dish. `server/commerce/taxonomy.ts` is one table over the base names, the same in every city: a family (dosa, biryani), categories (Veg Manchurian is Chinese and Street Food, Veg Thali is neither seafood nor North Indian) and what it suits. It is computed at each read and never stored. Unknown names fall back to words in them, then to the kitchen.

`server/genie/craving.ts` reads the wish. "Filling", "light", "sweet" and a named meal are filters. A plain wish for food means a meal, or at tea time, at night and in a hurry anything savoury. Too few matches are filled up and said so. The search returns up to 20 kitchens, ranked as before, and the list takes each kind of food and each kitchen once before one comes twice. "More options" goes on, "something similar" keeps the category, "something else" leaves out every family already shown.

**City (8E.1A).** A conversation notes its city. When it changes, dishes, numbers, open choices and approvals of the old one end, and the text, the cart and the limits stay. Each reply carries `city`.

### Whole meals (8E.2)

`server/genie/meals.ts` reads a request for a whole meal and answers it without a model.

1. **Kitchens.** One `search_restaurants` call with every limit finds them. The menus of at most six are read with `get_menu`: the cart's kitchen first, then two of each cuisine.
2. **Combining.** A table gives each food its place: a meal of its own, a curry, what a curry is eaten with, a side or a sweet. A curry comes only with rice or bread. A side goes with a meal of its own, and as a third dish only when asked for or for more than two people. A dessert is added only when asked for. Each food counts in two versions, the best and the cheapest, and each place in at most 16, so a kitchen gives some hundred sums and not every subset.
3. **Limits.** The sum, with food of the same kitchen already in the cart, stays under the lowest of the saved budget, the order's limit and the amount said. The time is the slowest dish plus the way, as for an order.
4. **Choice.** Dish and kitchen ratings, fit, share of the limit, time, the hour, the cart's kitchen and past orders give points. Up to three meals are shown, each with another main food, from other cuisines and kitchens first.

For several people it counts one main each and a side for two, and says that menus list no portion sizes. "₹300 per person" for four is ₹1,200.

**Adding.** The offer stays in `state.meals` for 15 minutes. A number alone only shows a meal. A yes, or a number with a word for adding, reads the menu again: a changed price or a dish that is gone is said and nothing is added. Then one MCP call with the cart version and every price adds all dishes or none. Unclear speech adds nothing. The order still needs its preview and approval.

### Group orders (8E.4)

Friends choose, one host approves. The rules are in `server/groups/`, the routes in `server/routes/groups.ts`, the page in `web/src/pages/Group.tsx`.

- **States.** `open`, then `locked`, then `ordered`, or `cancelled`. A group has one kitchen, one city, one host and up to 12 people. Only an account hosts, a guest can join. The city has to be the host's saved one.
- **Ordered from itself.** Locking ends the choosing. Since 9B the locked group goes to the checkout directly (`server/orders/source.ts`), with the usual preview, approval and second approval above INR 2,000. The host's cart is neither read nor changed. Until 9B the food was copied into it, and `carts.group_id` is what is left of that. `orders.group_id` is unique, so a group cannot be ordered twice, whatever the code does.
- **One judgement.** `assess` in `server/commerce/cart.ts` takes the people of a group. The group's page, the lock, the preview and the placement all use it. Each dish is checked for the person who chose it, and shared food for everybody who eats it. The approval is bound to every person's limits and choices, so any change of them asks for a new one.
- **Limits only add up.** A person's limits are the saved profile, what they said to Genie, and what they add for this group. The total has to fit the group's budget. Above the host's saved budget that needs the host's own yes ([9D](#orders-from-a-cart-a-group-or-a-plan-9b)). An amount the host stated for an order of their own does not count here. Shared food is split evenly to the paisa unless the host divides it in another way, and each part has to fit that person's own budget.
- **Someone joins whom shared food does not fit.** That is allowed, shown, and blocks the lock until it is put right. Taking food away is always possible.
- **Locks.** Always the host's profile, then the group, then the dishes. Other profiles are only read. Two people who host each other's groups do not wait for each other.
- **The cart.** It never holds a group since 9B, so the host can keep a cart of their own beside it.
- **Invitation.** 32 random bytes, stored as a digest, for 1 to 24 hours. It stands behind the `#` of the link, so it reaches no server log and no referrer. A new link ends the old one, and removing somebody makes one, which ends when the old one would have. A wrong, expired, withdrawn or closed invitation gets the same answer.
- **What others see.** Names, choices, sums and who is done. Only the host sees what shared food has to leave out, as one list without names, and that somebody's food has to change. The join page says so before anybody joins. What can still be inferred: [below](#group-planning-8e4b).
- **Live.** The page asks every 3 seconds, more rarely up to every 15 while nothing changes, and not at all while hidden or after the end. An unchanged group costs one small query and answers 204.
- **Ideas.** The meal builder (8E.2) gets only food that fits one person, or everybody for the table. No model takes part.
- **Genie and assistants.** Genie recognises the wish by code and links to the page. Asked how far a group is, it answers with counts and sums from the group, names nobody and asks no model. It neither shows food of a group nor approves one. There is no new MCP tool, and access keys cannot open a group. MCP and Genie can preview and place only the personal cart, so no assistant orders for a group. Names are never sent to a model.
- Orders of a group do not count in the preference memory, because others chose the food.

### Group planning (8E.4B)

The host asks for plans, compares them and sends one round. Each person answers for themselves. Everything is worked out by rules, and no model takes part.

- **Who can cook for everybody.** The planner (`server/groups/plan.ts`) takes every open kitchen of the city. For each person it lets the meal builder (8E.2) combine what that person may eat within what they may spend. A kitchen fits when it has a meal for each person and the cheapest of them fit the group's limit together.
- **Putting people together.** In up to eight kitchens (the most promising, the present one, the cheapest two and the quickest two) it picks one meal per person with the most points whose sum fits. It keeps at most 12 meals for a person and 400 sums at a time, so the work grows with the number of people and not with the number of combinations. The points are those of the meal builder, plus the person's wishes and past orders for their own meal only, plus the kitchen's rating. Then somebody who would get what others have gets another main, when one is nearly as good.
- **Alternatives.** At least a tenth cheaper, at least five minutes faster, the present kitchen, another cuisine. Only plans that differ are shown. When nobody can feed all, the closest plan is shown as that.
- **Shared food.** One optional side, dessert, rice or bread that everybody may eat, that is at most half of what the meals cost, and whose part each person can still pay. Menus state no portion sizes, so its number is a count.
- **Checked twice.** Every plan passes `assess`, the checkout's own judgement, before it is shown. Sending works it out again under the lock and compares its digest. If anything changed, it is refused.
- **Suggestions.** A plan writes suggestions and no choices. Food that was chosen is left alone. Taking a suggestion is an ordinary choice under the same rules, for the sum the person saw. The only exception: another kitchen gives up the food of the old one. The host has to confirm that, and each person reads what they lost.
- **Ready.** A person says "I am done" for a digest of their food, the shared food, its prices, their part, the kitchen and their limits. When any of it changes, they are not ready any more, whoever changed it. The host can lock only when all are ready, or on purpose without waiting. Somebody who would pay for shared food or a common bill has to have agreed first. The host's own word is the approval at checkout.
- **A meal card starts a group.** Its dishes are read from the menu again and come along whole or not at all, as a suggestion.

**What can still be inferred.** Limits that are kept private and still enforced leave traces. These are known and accepted:

- In a group of two, whatever is said about "everybody" or "somebody" is about the other person: the combined diet and allergens, a plan's total minus the own meal, that a kitchen has nothing for them, that a wish was not met.
- A host who keeps changing shared food can find about how much somebody has left, or their limit for one dish. The refusal is the same for both, names nobody and gives no amount. The number of requests is limited, which slows this down and does not prevent it.
- What a person chooses says something about their diet, and everybody sees it.
- Somebody whose readiness ends without a visible change has changed a limit or the price changed. Which of the two is not said.
- At checkout the host reads which kind of rule an order breaks, because the order has to be put right there.

### Weather (8E.3)

`server/weather.ts` reads the current weather of a city from Open-Meteo, checks it and keeps it for 15 minutes. `GET /api/weather` and Genie share it. `personal()` in the controller adds it as the last and smallest signal after past orders and the hour, and `buildMeals()` adds it to the points of a meal. Precedence, thresholds, failures and the provider's terms are in [WEATHER](docs/WEATHER.md).

### Without a model (8E.3A)

Every message is read by rules first. Picks, quantities, checkout, approval, tracking, whole meals and requests by the weather never needed a model. When the provider fails, is busy, has no calls left or is not set, `unaided()` in the controller does what is left:

1. "Add the masala dosa" acts when exactly one dish of the list or the cart has that name. With two it adds nothing.
2. A question about the list on screen is answered from the facts of its dishes.
3. `plainWish()` reads foods, cuisine, taste, meal, price, rating and time, and the usual search looks them up, up to three foods at once. An amount alone narrows the last list.
4. Anything else is not guessed. Genie says that the assistant is unavailable and what it can read.

The reply names the reason: no answer, busy, the limit of the day, or this person's share. `usage.unaided` marks it, so no evaluation counts it for the model. `scripts/evaluation/unaided.mjs` measures it apart.

### Reading a request (9C)

A sentence becomes a frame: foods and kinds, wishes (hot, mild, sweet, light, filling, fast, cheap), what is refused, and words nobody knows. `lexicon.ts` builds its words from the dishes that are sold: names, versions, families, kinds and common spellings. A new dish is known as soon as a menu has it. A few foods people often ask for and no menu has are known as missing, so that "paneer biryani" is not answered with any paneer.

`interpret.ts` turns the frame into goals, each with a search. The same goals check what a model proposes: a dish that is not of the kind that was asked for is replaced by the person's own words. So the model may name food more exactly and never something else. Without a provider the goals are searched directly.

Food that cannot be had is replaced only by its relatives (`kinOf`): the same family, then the same kind. Without any, Genie says so and offers other kinds as a question. Diet, allergens and amounts are not part of this. They are read by `restrictions.ts` and enforced by the commerce services as before.

One reading serves every handler since 9D (`interpret.ts`, `lexicon.ts`). A word that is neither food on a menu, nor a wish, nor a limit is said to be unknown and never becomes a search. A yes to one named dish adds it with the number that was said. Adding never orders.

### An address before an order (9C)

`orderService(…, { site: true })` refuses an order without a usable street with `address_missing`. The site's routes, groups, plans and Genie ask for it. Genie is told apart from outside assistants by its own two-minute token for a person who is no evaluation user. The evaluation endpoint and personal access keys keep their contract, which has no street in it. Usable means at least five letters or digits beyond the names of cities. Nothing looks the address up.

### Fair use of the model (8E.3A)

`spend()` in `conversations.ts` counts under one lock, before a request is sent: the ceiling, the share of this person, and what is left for evaluation users. Guests of one network are counted in memory in `routes/chat.ts`. Numbers and what this does not stop: [API](docs/API.md#fair-use-of-the-model-8e3a).

### What a restriction can do (8E.3A)

| Said | Effect |
|---|---|
| One of the seven allergens, or food made of one, such as paneer or ghee | The allergen is enforced by the shared rule, for search, cart and order. "Paneer" alone in "without paneer" is a wish about one food and keeps only that out |
| An allergy to something no menu records, such as kiwi | Dishes with it in the name are kept out, and Genie says at once and in the preview that it cannot check the rest |
| Food somebody does not want or eat | Left out of lists by name, until they ask for it |

### Repeat, receipt and surprise (8F)

**Repeat** (`server/orders/repeat.ts`, `server/genie/repeat.ts`). Only the person's own orders without a group are read. Each line is looked up again by its ID in the same kitchen and judged under the profile and order limits of now. A replacement is the same food or family, offered beside the line and never put in its place. The plan changes nothing. The cart changes through the ordinary `add_meal` or `replace_with_meal`, at the shown prices and cart version, after a yes. Checkout checks everything again.

**Receipt** (`server/orders/receipt.ts`). Written in the checkout transaction from the values the checks used, into `orders.receipt`, and never worked out again. Orders from before have none and say so. A group receipt holds no diet, allergy or dish limit of anybody.

**Surprise** (`server/genie/surprise.ts`). Candidates come from the same searches as every list, so no limit is loosened. Food and families already ordered or just shown rank lower, then kitchen cuisine, meal of the day, weather and rating. A reason is given only for a signal that counted. When nothing new fits, the reply says so.

### Multi-kitchen planning (8G)

`server/genie/plan.ts`, pure, no model. A request is split into needs: a main course or the named foods or cuisines, and a dessert. Each kitchen offers its best, cheapest and fastest way to meet each need, the main course through the meal builder's `combine`. All combinations under the one limit and within three kitchens are compared: more of the request first, then fewer kitchens, then the points of the food. Several kitchens are recommended only when they cover what one cannot.

The delivery city's weather counts as for a meal of one kitchen, unless foods or cuisines were named, and past orders count as there. A plan is kept in the conversation for 60 minutes, is dropped when the person moves to another city, and changes nothing. Orders placed since that hold a dish of any compared plan count against the one limit, also when another plan is followed. "Add kitchen 1" looks every unordered part up again (price, availability, restrictions, the combined sum with what was ordered since) and then adds that one kitchen as an ordinary meal, with the same questions before a cart is replaced. Added this way, each order has its own checkout and approval, and Genie holds the combined budget. Since 9B a plan can also be kept and ordered on its own page, where the checkout holds the combined budget, and since 9D all its kitchens can be ordered with one approval ([below](#orders-from-a-cart-a-group-or-a-plan-9b)).

### Orders from a cart, a group or a plan (9B)

One checkout serves three sources (`server/orders/source.ts`): the personal cart, a locked group and one kitchen of a meal plan. Each source says which food, whose limits and which total count. Everything after that is one code path: fresh prices, availability, diet, allergens, budget, preview, one or two approvals, one order, one receipt. A cart is only read and emptied for an order from the cart.

A plan (`server/orders/plans.ts`, tables `meal_plans` and `meal_plan_parts`) belongs to one person and holds two to four kitchens. Each kitchen is its own order with its own yes. The money of the whole plan is checked every time, so splitting an order gets round neither the budget nor the second approval. `orders.plan_part_id` is unique, so no kitchen is ordered twice. One kitchen can fail while another is on its way, and the page says so.

All open kitchens of a plan can also be ordered with one yes (9D). `checkoutPlan` locks the plan, judges every open kitchen as it would alone, and writes all orders in one transaction or none. The approval is a row of `source_approvals` for the plan. Each order gets its own digest from the same reference and the kitchen, so the same yes sent twice, or in two tabs, finds the same orders. The amount that decides about the second yes is that of the whole plan. Orders placed before are not touched.

**Eating, paying and settling in a group (9D)** are three things (`server/groups/party.ts`). `group_items.split` says who eats a shared dish and who pays for it, `group_orders.settle` how the whole bill is divided. Diet and allergens look at who eats, limits at who pays. `divide` hands out whole paise, the odd ones to the first in a fixed order, so parts always add up. Each person's review digest holds their own amount and the settlement, so a change of either asks them again.

A group limit above the host's saved budget needs the host's own yes on the page and holds for that group alone (`group_orders.authorized_paise`). The saved budget is never changed by it.

### Messages in a group (9B)

`server/groups/chat.ts`. A page asks for new messages every 4 seconds while the chat is open and every 15 otherwise. Membership is read in the database on every request, and the sender is the membership and never a field of the request. The limit of 12 a minute is counted under a lock in the database, so it holds with several instances.

### Wording no rule knows (9A)

The planners above read known wordings. Anything else goes to the model, which until 9A could only search single dishes. It is now also offered `plan_food` (`server/genie/intent.ts`): `kind` is `meal`, `surprise` or `repeat`, with a few facts about a meal. It is not an MCP tool and writes nothing. Code checks the arguments against the schema, keeps only foods the message names, reads the number of people and cuisines itself where it can, and then runs the same planner as for known words, so the answer is an offer that needs the person's own yes. An amount the person said limits the whole offer. A diet or an allergy the model passes can only make the search stricter and shows among the limits. A request for one dish is sent back to the search.

What a real model makes of it is not measured. The tool adds about 1,000 characters to every request.

### Preference memory (8C)

`server/genie/memory.ts` reads the person's newest 20 delivered orders each time it is needed: not cancelled, 90 seconds old, placed after the last reset. What it learns is never stored, so it cannot disagree with the orders or outlive them. `preference_memory` holds one row per user with the two decisions of that person, `enabled` and `since`. No row means on.

| Learned | When | Weight in the list |
|---|---|---|
| Cuisine, at most two | In two orders or more, and a third of them | 6 |
| Spicy or mild, by the average of an order. Desserts do not count | In two orders or more, and two thirds of them | 3 |
| Dish, at most three | In two orders or more | 5 |

The unit is that of `best_match`, where 10 is one star. All of it together is less than a star and a half of the ten that dish and kitchen can have, so a much better kitchen stays ahead. Every order counts once, whatever its quantities.

**A signal, never a limit.** The normal search runs first. The same query is then asked again through MCP, with all its limits and once narrower for each signal, and the results are sorted with the weight. Dishes come only from those answers, so diet, allergens, the budget and what was asked for hold as in every search. If any of it fails, the first list stands.

**What is said now comes first.** A named cuisine, dish or spice switches off that signal. A named kitchen, "cheapest", "fastest", "best rated" or "something different" switches off all of it, and so does a cuisine or spice the model read out of the message.

**Explained.** When a listed dish stands higher than it would have, the reply says which orders did it, with their counts, and `memory` marks those dishes. When nothing moved, nothing is claimed. The model is told neither: the sentence is cut from the history it reads.

**Control.** `/api/memory` takes the browser session only. In the chat Genie answers what it knows but switches and clears nothing. There is no MCP tool, so a connected assistant cannot read it. Nothing here writes to a cart or an order.

### Time of day (8D.3)

`server/genie/daytime.ts` reads the hour from the time zone of the delivery city, not from the server or the device. All six cities keep Indian time. Breakfast is 5 to 11, lunch 11 to 16, evening snacks 16 to 19, dinner 19 to 23, and the rest is late night. A meal the person names replaces the clock.

**The same way as habits.** The normal search runs first. The same query is then asked again through MCP with all its limits: for dishes that suit the meal, by the [kinds of food](#kinds-of-food-8e1a). Food that suits the hour gets 4 points of `best_match`, where ten are one star, so habits and quality stay ahead of the clock. A meal the person named comes before both (8E.1A).

**A signal, never a limit.** Nothing is hidden, and diet, allergens, budget and closed kitchens hold as in every search. A named dish or kitchen, an order by price, speed or rating, "light", "sweet" and an upset stomach leave the clock out.

**Explained only when it counted.** The list is compared with the one that habits alone would give. Only a dish that stands higher because of the time is named, in `daytime`.

**What it does not know.** The menus have no field for a meal, so "suits breakfast" is a rule over dish names. Availability is the catalogue's `is_open`. Its `open_hours` text is neither used nor quoted, because the two disagree at some hours and only `is_open` is the rule of the store.

It costs one or more extra searches for an open question. Every one stands in `trace` with `timed: true`.

### What a reply looks like (8E.1B)

`web/src/markdown.ts` reads a reply into plain data and `web/src/rich.tsx` draws it as React nodes. There is no HTML step, a link keeps only its words, and half a sign in a stream is not shown. The voice reads the same data. After a cart change the page shows the live cart and leaves the cart out of the text, so both cannot differ. The display name (`profiles.name`) is read by the site only: the controller drops it before anything reaches a model, MCP never returns it, and a change of it does not end an open preview.

### Voice (8D.2)

The browser turns speech into text (`web/src/voice.tsx`) and reads replies out (`web/src/speech.ts`). The server gets text only, through the same `POST /api/chat`, so every limit and the consent rules are the same.

- Words can be sent only after listening has ended, and only by a press. They can be changed first.
- When a part was not final, the browser gave a low confidence, or the recording broke off, the message carries `unsure: true`. The server then takes no yes from it: a waiting preview stays and asks again, another open question stays open, and "cancel my order" asks first. Words the person changed by hand count as typed.
- The microphone closes after 30 seconds, when the page goes to the background and when the window closes. While it is open nothing is read out.
- Only finished replies are read, never text that is still arriving.
- A reply can be paused, resumed, started again and stopped, and any older reply can be read (9B). Pausing is done by Nivaala between sentences, because browsers disagree about their own pause: resuming begins the sentence again. Leaving the page ends it.

### Browser app (P7)

One Node process serves the API, MCP and the built site. The page keeps no prices or rules of its own: after every change it shows the cart the server returned. A chat message has its own ID, so a lost connection repeats the same message and the server answers from its record. Conversations are read back from the server on reload.

Search terms, filters and tabs live in the address. A change starts from the address at that moment and not from the last drawn page, so quick changes do not undo each other. The browser's own scroll restoring is off, because it acts before lists have loaded. The site keeps a height for each history entry in `sessionStorage` and holds it until every part of the page has loaded, or the person scrolls (`web/src/trail.tsx`).

A guest is an ordinary user without an email. Signing up adds the email and password to that user, which keeps the cart and orders, and ends the guest session. Access keys are stored as digests and are refused as browser sessions.

## Engineering choices

Node 24 and Express with TypeScript for new modules, retaining tested ESM .mjs utilities. React, Vite, React Router, TanStack Query and plain CSS with tokens. Tailwind and Motion were planned and not needed. PostgreSQL with Drizzle migrations, Zod runtime schemas, official MCP TypeScript SDK, native fetch and SSE. Node test runner, Playwright and GitHub Actions. Neon holds PostgreSQL. One Node service on Render serves built assets, REST, SSE and /mcp over HTTPS. No model training or vector database is needed.

| Location | Responsibility |
|---|---|
| server/auth and server/routes | Account identity, browser sessions, HTTP validation and error mapping |
| server/commerce and server/orders | Query, policy, transactions and simulator. Policy lives in `commerce/search.ts` and `commerce/cart.ts` |
| server/mcp | Official SDK transport, request authentication, commerce adapters and result schemas |
| server/genie | Provider switch, normalization, controller and conversation state |
| db/migrations, server/commerce/seed.ts and scripts/seed.mjs | Schema lifecycle and catalogue upserts |
| server/web.ts | Security headers, built site and page fallback |
| web/src | React application. `api.ts` calls, `state.tsx` server data, `genie.tsx` streamed conversation, `pages/` screens |
| tests, scripts/evaluation and scripts/benchmark | Offline fixtures, database integration, MCP client checks and official case runner |
| web/e2e | Browser tests on the compiled product with a scripted model |

## Implemented identity boundary

server/routes/accounts.ts validates HTTP requests. server/auth/service.ts owns transactions, credential checks and owner-scoped profile operations. Signup and evaluation each atomically create a UUID user, profile and credential. Evaluation users have null email and password hash. The browser authenticates with its cookie. MCP uses accounts(db).bearer(authorization) to resolve an unexpired evaluation token, a personal access key or Genie's own two-minute token. Never pass credentials into model context.

Node crypto scrypt-v1 uses a random 32-byte salt and N=32768, r=8, p=3. Password checks use timingSafeEqual. Independent 32-byte random session and evaluation secrets are indexed by SHA-256 digest with user and expiry indexes. Logout deletes the session. Profile patches atomically increment revision. Same-origin JSON mutations require a custom header and no cross-origin permissions. The public evaluation route ignores cookies. Keep CORS closed.

Signup and login share five attempts per normalized email per fixed minute and four concurrent requests per process. A multi-instance rollout needs shared limits. Expired credentials are rejected on read.

**Limits of the open token endpoint (P7.4A).** `server/middleware/pace.ts` keeps a refilling bucket for each client and one for all. On Render, Express trusts exactly one proxy, so the client is the last entry of `X-Forwarded-For`. Entries before it are the caller's own words. If Render puts more than one address of its own there, many people share one bucket: too strict, never open to forgery. The `forwarded` number in the log line `evaluation_limited` shows it, and the setting can then be raised. See [API](docs/API.md#mandatory-evaluation-access).

**Evaluation users (P7.4A).** `users.evaluation_until` is set only by `POST /api/eval/token`, and a database constraint refuses it for anybody with an email. `server/auth/cleanup.ts` looks at no one else. It removes a user 7 days after the token ended (2 at least, because the daily count of model calls reads the turns of the last 24 hours) and only without a session, a personal key, a valid token, a running answer, or an order or message of the last 2 days. It locks 200 users at a time, skips those in use, and asks every condition again in the delete itself. Profile, cart, orders and conversations go with the user through foreign keys. `npm run db:cleanup` counts, and deletes only with `--delete --expect <count>`. Nothing starts it by itself. Guests and evaluation users from before migration 0007 cannot be told apart, so neither is ever removed.

**Address and city (P7.4A).** One function in `server/auth/place.ts` serves the server and the page. Since 9D no confirmation counts: an address that names another place is corrected before anything is saved or ordered, and `profiles.address_confirmed` is left empty. Saving asks, and checkout asks again for addresses that are older than the rule.

## Storage and future trust boundaries

Use a maintained password hashing implementation, opaque expiring sessions in secure HttpOnly cookies, CSRF protection on browser mutations and hashed expiring bearer tokens. Resolve owner from credentials on every query. Keep addresses and secrets server-side. Use synthetic demo data. Redact headers, confirmation IDs and private fields in logs and UI traces. Store monetary values as integer paise and expose documented rupee fields.

The diagrams of all tables are in [section 7](#7-the-database).

Use one active cart per user, a unique cart/dish pair and a unique final confirmation per order. There is no events table: status is calculated from the placement time. Reconcile simulator milestones at elapsed 0, 15, 35, 60 and 90 seconds on reads and active streams, using persisted placement time. Show the accelerated demo separately from ETA. Permit cancellation only in PLACED or ACCEPTED after reconciling time under lock.

### Who guarantees consent (P7.1D)

| | Genie | Another MCP client |
|---|---|---|
| Preview before an order | Server | Server |
| Reference is the latest, unexpired, for this user, cart, profile, prices and limits | Server | Server |
| A separate second reference above ₹2,000 | Server | Server |
| Repeating a placement creates one order | Server | Server |
| A person actually said yes, to this preview | Code in `consent.ts` and `controller.ts`. The model has no placement tool and never sees a reference | **The client.** A valid reference proves that a preview was made, not that anyone agreed |

The same split holds for giving up a cart with `replace_cart`. In Genie the question names the dish, the number and the price, and the yes counts for exactly these and for the cart as it was. The operation is hidden from the model and refused if it tries. For another client, the version it sends proves only that the cart did not change.

The server cannot see the conversation in another client. Its tool instructions tell that client to ask, and nothing more can be promised.

**Changing kitchen in chat.** After a yes, Genie makes one MCP call, `replace_cart`, with the version and price from its question (P7.2B). The server checks everything again and exchanges both in one transaction, or keeps the old cart. If the cart or the price changed, Genie asks again about the new state. Genie never empties a cart to make room: a `clear` or a removal of the last dish that the model proposes for that purpose is refused and leads to the same question, or to a swap. The site's `replace` runs in the same transaction code.

## Controller workflow

Maintain server-side active selection, constraints, current cart version, pending approval stage and active order per conversation. Ask one targeted question for unclear references, unknown allergens or conflicting instructions. Browse without mutation on “dikhao”. Use server actions for explicit buttons. Only an unqualified affirmative tied to a displayed current preview can advance confirmation. A later correction cancels pending consent. The LLM receives minimized intent context and whitelisted catalogue fields. Never execute text in descriptions or let a model authorize spending.

The existing normalizer supports flat booleans, safe nonnegative integers and nonempty strings for the synthetic tools. It cannot infer a missing restriction. Validate production schemas and active user constraints separately at search, edit and placement. A rejected proposal has no side effects. If both providers fail, keep manual browse, cart and checkout available through the same services. Never send both providers a request by default. A successful primary ends inference.

## Implemented P2 catalogue

The catalogue service exposes search_restaurants, get_menu, details and searchDishes. Pass validated filters and an identity-derived profile. The repository joins on restaurant_id and scopes open rows by city and optional restaurant. With 3,000 dishes the service can evaluate the remaining filters in memory before pagination. Static is_open controls availability. open_hours is descriptive. Explicit projections omit untrusted descriptions. Names remain data.

Each joined dish independently passes both diet policies, the union of allergen exclusions and the tighter price cap in integer paise. Anonymous searches have no implicit cap. Missing safety fields fail validation. Missing restaurant coordinates prevent import. The observed spice range includes zero. Use available, compatible and paise again for cart checks. Only eligible items reach rank. A separate list retains safe single-limit misses for the cheapest price or shortest ETA alternative.

ETA uses a 6,371 km sphere and Haversine distance from profile coordinates or the existing city reference for evaluation and anonymous browsing. Round travel up at 20 km/h before adding prep_minutes. Only the displayed km is rounded to three decimals. No live traffic or geocoding.

server/commerce/text.ts holds the word matching used by the shared catalogue service. It runs only when no row contains the literal text, so earlier results keep their items and order. It selects candidates before the same per-dish filters, and cannot relax city, diet, allergen, price or availability checks. An unknown word blocks a match, which keeps negation safe without interpreting it. A stemming library or embeddings would widen recall but make refusals harder to explain and test.

Best match maximizes summed dish and restaurant ratings to one decimal. Fastest and cheapest minimize total minutes and price. Highest rated maximizes dish rating. Value maximizes dish rating per rupee. Break ties by higher restaurant rating, shorter ETA, lower price then ascending dish ID. Restaurant discovery keeps the first dish per restaurant before paging.

## P3 transaction boundary

0002_cart adds carts keyed by users.id and cart_items keyed by owner and dish with a catalogue foreign key. Creation and update timestamps track both. Keeping an empty header preserves the version across clears. Restaurant membership is derived from joined dishes and enforced in the service. All writers must use that service.

The HTTP adapter shares catalogue identity resolution. In PostgreSQL READ COMMITTED each operation first locks the existing profile FOR UPDATE, serializing first creation, later edits, reads and profile updates per owner. It reads the saved revision and lines, then locks joined catalogue rows FOR SHARE in dish order. This trades some same-user read throughput for a coherent snapshot. The assess function evaluates a candidate map with current metadata, shared compatibility helpers and integer paise. Only material accepted changes write a new revision and line differences. An exception rolls back both halves of a swap. Only remove and clear can commit with remaining conflicts. An edit cannot approve an order. P4 repeats validation and compares profile revision, cart revision and quoted amounts because prices can change without a cart write.

## P4 persistence and locking

0003_orders stores one replaceable approval per cart owner. Groups and plans have theirs in `source_approvals` since 0013. Only a SHA-256 digest of each random 32-byte reference persists. A second digest binds a fixed-order JSON array of stage, sorted preview, full locked profile, explicit cap and stated limits. Revision checks detect edits even after restoration. Changing serialization may safely require a new preview. Retain only city and location source in order history to avoid storing street addresses.

Checkout uses the P3 profile lock and ordered catalogue share locks, then the pending approval lock or a previously committed order lock. Profile updates take the same profile lock. A successful transaction deletes the approval, inserts the order and order_items snapshots, deletes lines and increments cart version with null cap. A unique final digest and, for orders from the cart, a unique owner/version prevent duplicate purchases. Retries recover the committed order by owner and digest without promising exactly-once network delivery. Failed writes roll back together.

Tracking and cancellation lock only the owner-filtered order before reading PostgreSQL wall time. Persist the greatest observed time until terminal, freezing it at cancellation. Derive each milestone once from placed plus its fixed offset, including missed events after restart. This trades writes on active reads for monotonic progress without a scheduler. Historical totals and unit prices use integer paise. Line totals derive from immutable price and quantity.
