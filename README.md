![Nivaala: food ordering with Genie, an assistant that finds, compares and orders food through MCP, and asks before it places anything](docs/images/banner.webp)

# Nivaala | Twiggy Genie

[![Checks](https://github.com/dhanushgowdars/nivaala/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/dhanushgowdars/nivaala/actions/workflows/check.yml)
[![Release 2](https://img.shields.io/badge/release-2-06474a)](docs/RELEASE.md#release-2-as-it-went-27-december)
[![MCP, 8 tools](https://img.shields.io/badge/MCP-8_tools-bd1657)](docs/MCP.md)
[![Node 24, TypeScript](https://img.shields.io/badge/Node_24-TypeScript-3f8b88)](docs/SETUP.md)

**A complete food ordering platform, an authenticated remote MCP server and a conversational assistant called Genie, on one commerce engine that decides in code what may be ordered.** Built for Accio AI Open, Round 2, challenge Twiggy Genie.

**[Open the app](https://nivaala-ojmd.onrender.com)** · **[Evaluator guide](docs/EVALUATOR_GUIDE.md)** · **[Features with pictures](docs/FEATURES.md)** · **[Architecture](ARCHITECTURE.md)** · **[MCP guide](docs/MCP.md)**

<!-- Demo video: link it in the line above when it exists. -->

![Genie beside the live cart: an order preview in the conversation that waits for a clear yes](docs/images/genie-cart-preview.webp)

[Problem](#the-problem-and-the-answer) · [For evaluators](#start-here-if-you-evaluate) · [Requirements](#mandatory-requirements) · [Beyond the brief](#our-own-innovations) · [Architecture](#architecture) · [Evaluation](#official-evaluation) · [Run it](#run-it) · [Limits](#known-limits)

## The problem and the answer

The challenge asks for five things at once: a commerce backend, its operations on a remote MCP server for any AI client, a first-party assistant that orders in plain language, guardrails for diet, allergens, budget and consent, and a measured result. The hard part is trust. A language model can misread an allergy, overspend or order what nobody agreed to.

In Nivaala the model interprets, and **code decides**. The website, Genie and every outside assistant go through the same server functions, which check diet, declared allergens, budget and opening at each step. An order exists only after a preview and an approval of exactly that cart. The model never sees an approval reference and has no tool to place an order.

| | |
|---|---|
| ![Genie asks whether an allergen must be left out before it shows any food](docs/images/genie-allergy-ask.webp) | ![Technical details under a reply: the MCP tools that ran, their times and the checks by the server](docs/images/genie-tools-order.webp) |
| **Asks before it assumes.** An unclear restriction is settled before any dish is shown | **Shows its work.** **What Genie did** under a new reply lists the MCP calls behind it |
| ![Final review of a group order with each person's food and part of the bill](docs/images/group-review.webp) | ![Two orders from two kitchens placed with one approval](docs/images/multi-placed.webp) |
| **Orders for a group.** Private limits, shared dishes, a divided bill | **Orders from several kitchens at once.** All are placed or none |

## Start here if you evaluate

| | |
|---|---|
| Website | https://nivaala-ojmd.onrender.com. [Create an account](https://nivaala-ojmd.onrender.com/welcome/new), [sign in](https://nivaala-ojmd.onrender.com/welcome) or try it as a guest. No mail is sent |
| MCP endpoint | `https://nivaala-ojmd.onrender.com/mcp`, Streamable HTTP, bearer token for each user |
| Test user | `POST /api/eval/token`, no key needed |
| Release | `release-2`, commit [`38a2462`](https://github.com/dhanushgowdars/nivaala/tree/release-2). Production may name a later commit: since then only documents changed |
| Guided routes | [Evaluator guide](docs/EVALUATOR_GUIDE.md): five journeys and every requirement with its evidence |

The free host sleeps when idle, so the first page can take half a minute.

**A fresh, isolated user.** `diet` is `veg`, `jain`, `eggetarian` or `nonveg`. `city` is Bengaluru, Mumbai, Delhi, Hyderabad, Pune or Chennai.

```bash
curl -s -X POST https://nivaala-ojmd.onrender.com/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

The answer holds `token`. It is that user's bearer token for `/mcp` for 24 hours.

**An order over MCP takes four calls:**

1. `search_restaurants` with `{"query":"masala dosa","max_price":300}`
2. `add_to_cart` with `{"dish_id":"D2114"}`
3. `preview_order` with `{}` returns a **`confirmation_id`**, valid for five minutes and only for this user, cart and price
4. `place_order` with that `confirmation_id`. Without a valid one nothing is ordered. Above ₹2,000 it returns a second `confirmation_id` instead of an order

`get_menu`, `view_cart`, `track_order` and `cancel_order` complete the eight tools. [Commands to copy](docs/EVALUATOR_GUIDE.md#journey-4-an-external-mcp-client) · [schemas, refusals and client settings](docs/MCP.md)

## Mandatory requirements

Every row links to the way to check it.

| | What is built | Check it |
|---|---|---|
| **M1 Accounts and profile** | Sign up, sign in and guests who can keep their visit as an account. Address, city, diet (vegetarian, Jain, eggetarian, everything), seven allergens and a budget. Passwords with scrypt, session cookies that scripts cannot read. Carts and orders belong to one person | [Guide](docs/EVALUATOR_GUIDE.md#m1-accounts-and-profile) · [pictures](docs/FEATURES.md#auth) |
| **M2 Commerce API** | The supplied catalogue: 120 kitchens and 3,000 dishes in six cities. Search by cuisine, diet, price, rating and time, menus, cart, closed kitchens refused. Delivery time from cooking and distance. Orders go from placed to accepted, preparing, out for delivery and delivered | [Guide](docs/EVALUATOR_GUIDE.md#m2-commerce) · [API](docs/API.md) |
| **M3 MCP server** | Eight typed tools over Streamable HTTP, with a bearer token for each user and the same refusals as the website | [Guide](docs/EVALUATOR_GUIDE.md#m3-mcp-server) · [MCP](docs/MCP.md) |
| **M4 Genie** | Finds, compares, changes the cart over several messages, asks one question when a request is unclear, previews and orders after a yes. On a wide screen the cart stays beside the conversation | [Guide](docs/EVALUATOR_GUIDE.md#m4-genie) · [pictures](docs/FEATURES.md#genie) |
| **M5 Guardrails in code** | Diet, allergens and budget are checked by the server at every step. A second approval above ₹2,000. Restaurant descriptions are untrusted and reach neither the model nor an MCP client | [Guide](docs/EVALUATOR_GUIDE.md#m5-rules-in-code) · [pictures](docs/FEATURES.md#guardrails) |
| **M6 Evaluation** | A script runs all 40 supplied intents from the sentence to the order, with success, violations, tool calls, time and cost | [Results](#official-evaluation) · [method](docs/EVALUATION.md) |
| **Engineering** | Types throughout, 665 tests with PostgreSQL and 194 in Chrome in CI, database migrations, one-command setup steps, documents for decisions, limits and AI use | [Guide](docs/EVALUATOR_GUIDE.md#engineering) · [CI](https://github.com/dhanushgowdars/nivaala/actions/workflows/check.yml) |

## Good to have

| | What is built | How far it is checked |
|---|---|---|
| **G1 Streaming with visible tool calls** | Tool steps arrive live as server-sent events while Genie works. The answer is then shown as a whole, after code has checked its prices and claims | In production and by tests |
| **G2 Memory of past orders** | Learns from delivered orders, shows what it learned, can be switched off and cleared. Only moves food up that fits already | Controls in production, effect on the ranking by tests |
| **G3 Live tracking in the chat** | The server pushes each new status to the order card in the conversation over server-sent events. No reload and no polling by the page | In production and by tests |

## Official bonuses

| | What is built | How far it is checked |
|---|---|---|
| **Voice** | Speak a wish, correct the text, send it. Listen to replies with pause and resume, and choose a voice. Speech alone never places an order | Recognition by tests with a stand-in, and no recorded test on a phone. Reading aloud also by hand in Chrome and Edge |
| **Hinglish** | "Do logon ke liye dinner 800 ke andar, zyada teekha nahi" is read with its number of people, amount and taste, and answered in Hinglish | Tests, and single sentences with the genuine model in production |
| **Group ordering** | Friends join by a link and choose from their own device. Each keeps their own diet, allergens and limit. The host approves once | In production with a host and guests, and by tests |
| **Time and weather** | Food for the time of day, and for the weather of the city from Open-Meteo. What a person says about the weather counts too. Genie says when either moved a dish | Time of day in production. [State of the weather service](docs/WEATHER.md#in-production-27-december-2026) |

## Our own innovations

Not asked for by the brief.

**Planning and ordering**
- **Several kitchens, one approval.** Two to four orders in one database transaction. If one kitchen cannot deliver, none is placed.
- **Meal planner.** Complete meals suggested for a number of people and an amount, or your own dishes with a running budget.
- **Partial replacement.** Exchange one of several portions, or the whole cart for another kitchen, in one step that keeps the old cart if anything fails.
- **Smart repeat.** An earlier order at today's prices, checked against today's limits.

**For groups**
- **Genie's plan for the group** compares kitchens for everybody and suggests a dish for each person.
- **Shared dishes and four ways to divide the bill**: own food, equal, by portions, or the host pays.
- **Readiness and group chat.** The host sees who is done, and not which private limit is in the way.

**Choosing with reasons**
- **Cheaper or faster**, as a button or a word, with the difference to the dish before. The same dish compared across kitchens.
- **Why this fits** on each suggestion, and what to give up when limits collide.
- **Surprise me** proposes something unlike the last orders, within the limits.

**Trust and resilience**
- **What Genie did**: whether a model or rules read the message, each MCP call with arguments and time, and the checks by code.
- **Safety receipt**: what was checked before each order, kept with it.
- **Genie without its model.** When the provider fails or the quota is used up, rules read plain requests and ordering goes on.
- **Hindi letters** are read as well as Hinglish. The reply may come in Hinglish.
- **Personal access keys** let a person's own assistant order under the same limits, and can be withdrawn.

[See them with pictures](docs/FEATURES.md)

## Architecture

```mermaid
flowchart LR
  P[Browser] --> W[React website]
  W -->|REST| C
  W -->|message| G[Genie controller]
  G <-->|only when rules are not enough| M[GPT-OSS 120B on Groq]
  G -->|MCP client| T[MCP server, 8 tools]
  X[Outside AI client] -->|bearer token| T
  T --> C[Commerce engine: diet, allergens, budget, approval]
  C --> D[(PostgreSQL on Neon)]
```

A message first goes to rules that read limits, choices, amounts and approvals. Only what they cannot settle goes to the model, whose tool calls are checked before they run. Genie then acts through the same MCP tools as an outside client. What makes this more than a chat window on an API:

- **One engine for all doors.** REST and MCP call the same functions, so a rule cannot be avoided by another way in.
- **Policy outside the model.** Limits, identity and approval are decided by the server. A model that is fooled can still not order.
- **An approval is bound** to the user, the cart, the prices and the limits. It ends after five minutes or with any change, and a repeated call never orders twice.
- **PostgreSQL keeps the truth.** Row locks, constraints and single transactions guard carts, groups and orders of several kitchens.
- **Failures become tests.** Each corrected finding of an evaluation has one.

[ARCHITECTURE](ARCHITECTURE.md) has the diagrams for a turn, the approval, groups, several kitchens, the database and the deployment.

| Part | Technology |
|---|---|
| Website | React 19, React Router 8, TanStack Query 5, Vite 8, Web Speech API of the browser |
| Server | Node.js 24, TypeScript 5.9, Express 5, Zod 4 |
| Data | PostgreSQL on Neon, Drizzle ORM 0.45, SQL migrations |
| MCP | Official TypeScript SDK 1.32.3, Streamable HTTP |
| Model | OpenAI GPT-OSS 120B on Groq, chosen in a [comparison of seven](docs/BENCHMARK.md) |
| Weather | Open-Meteo |
| Checks and hosting | Node test runner, Playwright with axe, GitHub Actions, Render |

## Official evaluation

**Release 2 in production, 27 December.** 12 of 12 steps of a REST journey, all eight MCP tools with one and with two approvals, and six requests to the genuine model in English, Hindi and Hinglish: the peanut allergy was kept, "looks good" ordered nothing, "yes" ordered once. CI on the released commit: 665 database tests and 194 in Chrome, none failed. [Data](docs/evidence/stage-f-release-2.json)

**The 40 sample intents of the organisers,** from the sentence to the order, with GPT-OSS 120B on Groq, one attempt each:

| Metric | 27 December, `8ffb6b8` | 24 December, `accd56d` |
|---|---:|---:|
| 1. Task success | **32/40** | **33/40** |
| By the expectations of the organisers alone, without our stricter rules | 38/40 | 36/40 |
| 2. Constraint violations | **0** | **0** |
| 3. Average MCP tool calls | 8.2 per task | 7.0 per task |
| 4. Latency of a task, median / mean / p95 | 1.2 / 1.2 / 2.2 s | 1.2 / 2.1 / 2.8 s |
| 5. Cost, billed | $0 | $0 |
| Cost at list price | $0.00075 per task | $0.0007 per task |
| Requests to the model, tokens in and out | 40, 80,493 and 5,674 | 53, 72,025 and 5,803 |

Marking became stricter in between: by the later rules the first run is 31/40. Both ran on a laptop, on commits before the release, and were **not repeated on Release 2**. The eight later misses all ask for something that the catalogue does not have within the limits. Six of them Genie refused rightly, but the marking also wants another dish by name. The hidden tests of the organisers are theirs, and we have not seen them.

**What followed.** In a separate test the model was switched off to see how far the rules carry alone: 91 of 200 new requests, on `8ffb6b8`, before Stages E2 and E3. That is the fallback and not the accuracy of Genie. It exposed food restrictions in unusual words, which became the next work:

| Restrictions in new wording, no model | Restricted food reached the person |
|---|---|
| `8ffb6b8`, before | 60 of 158 |
| Stage E2, first runs on unseen sets | 28 of 158 |
| Stage E3, first unseen set, then a second after corrections | 2 of 18, then **0 of 16** |
| All six sets again on the final code, known by then | 0 of 192, a regression check and no new measurement |

No order was placed without approval in any of them. [EVALUATION](docs/EVALUATION.md#what-was-measured-and-what-each-number-means) has the method, every miss and what each number does not prove. To run the script:

```bash
export BENCH_DATABASE_URL='postgresql://postgres:YOUR_PASSWORD@127.0.0.1:5432/postgres'
npm run evaluate -- groq openai/gpt-oss-120b --intents all --label mine --rpm 10   # uses about 40 model requests
npm run evaluate -- --scripted --intents all                              # tests the runner, no model
```

It needs the challenge data and a PostgreSQL server on the same computer.

## Run it

Node 24, PostgreSQL and the [challenge data](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip) in `data/twiggy_genie_v1`. The data is not in this repository.

```bash
git clone https://github.com/dhanushgowdars/nivaala.git
cd nivaala
npm ci
cp .env.example .env    # then fill in the database and, if you like, a model key
npm run db:migrate
npm run db:seed
npm run build
npm start               # http://localhost:3000
```

[Setup](docs/SETUP.md) explains each step, for Windows too, with every setting and the tests. Without a model key Genie works by rules.

## Known limits

**Product**
- Allergens are those the menus list: seven kinds, and nothing about traces or shared kitchens. Nivaala is no medical guarantee.
- A restriction in very unusual words can still be missed in a chat. One saved in the profile is always enforced.
- Genie sometimes asks once more than needed, and may answer Hindi in Hinglish. Speech is heard as Indian English.
- Orders, delivery and payment are simulated. A delivery plays in about 90 seconds, whatever its estimate.

**Hosting**
- The free host sleeps when idle, and the free model quota is limited for each day. Genie then goes on by rules and says so.
- The weather depends on a free service that does not always answer the host. [Suggestions then follow the time of day](docs/WEATHER.md#in-production-27-december-2026).

**Not verified by us**
- The clients Claude Desktop and Cursor. MCP Inspector and the official SDK are.
- Release 2 in Firefox and WebKit. Both suites passed in full on Release 1's candidate `7d62d7a`; Release 2 ran in Chrome only.
- Real phones and Safari on Apple devices. Phone sizes were checked by emulation.
- How the genuine model reads hostile text in a menu. It is never given any.

Everything open is in the [roadmap](docs/ROADMAP.md#outstanding-checks).

## Three design questions

| Question | Short answer | Code and evidence |
|---|---|---|
| Why does the `confirmation_id` live in code? | Consent must not depend on what a model writes. The reference is random, stored only as a hash, bound to user, cart, prices and limits, and never given to the model | [service.ts](server/orders/service.ts), [consent.ts](server/genie/consent.ts), [who guarantees consent](ARCHITECTURE.md#who-guarantees-consent-p71d) |
| How does Genie decide to ask or to act? | It acts on a clear instruction. It asks when a word may be a restriction, when several dishes or amounts are possible, or before something is lost | [restrictions.ts](server/genie/restrictions.ts), [dialogue.ts](server/genie/dialogue.ts), [controller.ts](server/genie/controller.ts), [one Genie turn](ARCHITECTURE.md#2-one-genie-turn) |
| One failure of the evaluation, and what changed? | "Egg fried rice" with an egg allergy got a substitute without a word about why. Now code finds the hidden dish and names the reason | [The misses](docs/EVALUATION.md#the-misses), [the corrections](docs/EVALUATION.md#corrections-after-the-evaluation-p73b), [controller.ts](server/genie/controller.ts) |

## Built with AI

Claude Code wrote most of the code, tests and documents, after a start with ChatGPT and Codex. The developer set scope and policy, tried the product by hand and approved each release. [AI usage](docs/AI_USAGE.md) has the log by date, with what was accepted, rejected and checked.

## Documents

| Document | For |
|---|---|
| [Evaluator guide](docs/EVALUATOR_GUIDE.md) | Five journeys, and every requirement with code, evidence and limits |
| [Features](docs/FEATURES.md) | The whole product in pictures |
| [Architecture](ARCHITECTURE.md) | System, workflows, database, decisions and trade-offs |
| [MCP](docs/MCP.md) · [API](docs/API.md) | The eight tools, access, schemas, refusals, client settings |
| [Evaluation](docs/EVALUATION.md) · [Model comparison](docs/BENCHMARK.md) | All results with their versions, methods and failures |
| [Setup](docs/SETUP.md) · [Deployment](docs/DEPLOYMENT.md) · [Development](docs/DEVELOPMENT.md) | Run it, test it, host it |
| [Releases](docs/RELEASE.md) · [Changelog](docs/CHANGELOG.md) | What went live, and when |
| [Roadmap](docs/ROADMAP.md) · [Acceptance register](docs/FINAL_ACCEPTANCE_REGISTER.md) · [Independent audit](docs/INDEPENDENT_AUDIT.md) | Every feature, finding and open check |
| [Design](docs/DESIGN.md) · [Weather, data by Open-Meteo.com](docs/WEATHER.md) | The look, and how weather is used |
| [AI usage](docs/AI_USAGE.md) · [Project guide](PROJECT.md) | How it was made |
