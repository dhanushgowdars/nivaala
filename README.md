# Nivaala | Twiggy Genie

A food-ordering assistant for India AI Open. The backend is built and deployed: accounts, evaluation access, catalogue search and ranking, carts, simulated checkout and tracking, an authenticated MCP server with eight tools, and the Genie conversation API, which orders in English and Hinglish through those same tools. Orders and payments are simulated. The browser app is built and tested on branch `p7-web` and not deployed yet.

## Quick start

Use Node 24. In VS Code, open a Command Prompt terminal in the folder containing package.json.

~~~cmd
node --version
npm ci
npm run typecheck
npm test
npm run build
npm run dev
~~~

Open a second CMD terminal and run `curl.exe -i http://localhost:3000/health`. Expect HTTP 200 and `{"status":"ok"}`. If PORT is configured, use that port. The default is 3000 and the valid range is 1–65535. Press Ctrl+C in the server terminal to stop watch mode. Run `npm start` to serve the production build. If startup reports EADDRINUSE, stop the earlier server or use `set PORT=3001` in the server terminal and retry on that port.

## Browser app

`npm run build` builds the server and the site, and `npm start` serves both on one port. For development run `npm run dev` and `npm run dev:web`.

Browser tests need Google Chrome and an empty local database called `nivaala_e2e`. They script the model, so they use no quota.

~~~cmd
npm run build
set "E2E_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/nivaala_e2e"
npm run test:e2e
~~~

## Optional live provider checks

The health endpoint and offline tests run without provider setup. For live synthetic probes, prepare the local environment file in CMD.

~~~cmd
if not exist .env copy .env.example .env
notepad .env
~~~

Use only unbilled projects. The script cannot check billing. Keep keys in the ignored .env file locally and host secrets on deployment. Never put them in a chat, screenshot, browser bundle or commit. Use synthetic inputs only.

1. Get a key in [Google AI Studio](https://aistudio.google.com/apikey). Set GEMINI_API_KEY in .env. Check [project limits](https://aistudio.google.com/rate-limit). Review [free API terms](https://ai.google.dev/gemini-api/terms) before deployment. Do not submit personal or sensitive data.
2. Save .env. Test one synthetic request, then six if the first passes.

~~~cmd
node --env-file=.env scripts/probe.mjs gemini --live
node --env-file=.env scripts/probe.mjs gemini --live --full
~~~

3. Repeat with [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) on Workers Free. Configure CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN from the account's Workers AI token template.

~~~cmd
node --env-file=.env scripts/probe.mjs cloudflare --live
node --env-file=.env scripts/probe.mjs cloudflare --live --full
~~~

Check pass count, latency and remaining quota. Provider names in these commands force independent tests. The first case repeats in the full suite. The six probes cover English, Hinglish, cart, menu, ambiguity and negation. They check the selection of a tool without executing it. They cannot establish end-to-end readiness.

| Result | Next check |
|---|---|
| 401 / 403 | Local key, project access, token scope and account eligibility |
| 400 / 404 | Model ID, endpoint and provider's tool schema compatibility |
| 429 | Stop and inspect quota and retry-after. Test another configured provider separately. |
| Timeout / 5xx | Check network and service status. Avoid retry loops. |
| Missing calls / wrong arguments | Investigate schema and language quality. Never execute the invalid proposal. |

## Switching providers

AI_PROVIDER selects gemini, cloudflare, mistral or groq. The corresponding credentials and model names are in .env.example. To switch manually, change AI_PROVIDER and restart the process. Host environment changes may require a restart or redeployment. No application source edit is required for these routes.

Leave AI_FALLBACK blank in production. Chat can switch to a second provider since P6e, but the free Gemini terms forbid personal data, see [provider data terms](docs/BENCHMARK.md#provider-data-terms). To test the configured pair locally, set a different AI_FALLBACK and run the synthetic check without a provider name.

~~~cmd
node --env-file=.env scripts/probe.mjs --live
~~~

## Catalogue

Extract the [challenge data](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip) into data/twiggy_genie_v1. Run node scripts/audit-data.mjs. The archive and local data are excluded from Git.

With the intended direct PostgreSQL URL configured, run `npm run db:migrate`, then `npm run db:seed` twice. Check that the replay reports 120 and 3000 unchanged with zero inserts or updates. Seeding validates v1, locks both catalogue tables inside a transaction and preserves unrelated rows. It never runs at startup. Use `curl.exe "http://localhost:3000/api/dishes?city=Bengaluru&diet=veg&max_price=300&limit=2"` to browse.

For disposable PostgreSQL tests set DIRECT_DATABASE_URL and TEST_DATABASE_URL to the same isolated 127.0.0.1 database without query parameters. Run migrations twice, build and run npm test. CI uses synthetic fixtures without the private archive.

## Evidence and open work

The official archive audit found 120 restaurants across six cities, 111 open, 3,000 dishes and 40 scenarios with 13 distinct request texts. The early probe suite has no order execution. Later suites do.

| Capability | Evidence |
|---|---|
| Schema-aware scalar conversion and simulated failover | Offline tests, including failure paths |
| Cloudflare Llama 3.3 70B | Developer run, 4/6 raw and 6/6 after conversion, 2.66s average across six single-turn probes |
| Gemini 3.1 Flash-Lite | Three English passes, two 503s and one timeout on a single repeated Hinglish request. Paired run below. |
| M1–M5 and bonuses | Accounts, catalogue and personal cart and simulated orders implemented. MCP implemented. Genie conversation API with clarification, references, explained refusals, tracking, cancelling and streaming implemented (P6a–P6c). Browser app TESTED locally, see the [feature tracker](docs/ROADMAP.md#feature-checklist) |
| M6 | All 40 intents run end to end with a real model, see [Official evaluation](#official-evaluation). 33/40 at the first attempt with the production model, no constraint violations. |

### Paired probe results · 21 December 2026

Baseline `a0624d0` passed the offline-tests workflow. The developer also ran all 22 offline tests on Windows. The separate live probes below tested six English and six corresponding Hinglish requests per provider, with fallback disabled.

| Provider | Attempted / planned | Raw passes | After conversion | Service errors | Skipped |
|---|---:|---:|---:|---:|---:|
| Cloudflare Llama 3.3 70B | 12/12 | 7 | 12 | 0 | 0 |
| Gemini 3.1 Flash-Lite | 2/12 | 0 | 0 | 2 | 10 |

Cloudflare averaged 2.13 seconds per request. Five responses needed field-specific scalar conversion. Both languages passed 6/6 after conversion. Gemini returned HTTP 503 on the first two requests, one per language, so the runner stopped. Its language accuracy remains unknown for this run. These were the first probes. Production has used GPT-OSS 120B on Groq since 22 December.

They measure tool selection and arguments only. Conversations, checkout and the official intents are covered by the sections below.

## Additional provider comparison

Preview offline, then run one provider at a time. Use the same mode for comparisons. No fallback occurs in this script. Each paired command uses at most 12 synthetic requests. The shorter hi mode uses at most six. HTTP 4xx or two consecutive service failures stop a batch. Record skipped cases. A single successful request does not qualify a backup.

~~~cmd
node scripts/hinglish.mjs
node --env-file=.env scripts/hinglish.mjs gemini --mode hi --live
node --env-file=.env scripts/hinglish.mjs cloudflare --mode hi --live
~~~

Use --mode paired instead of --mode hi for matching English controls. To isolate an issue add --only allergy, eta, menu, cart, unclear or combined. Record rawPassed, passed, planned, attempted, skipped, serviceErrors and each duration. Recheck actual multi-turn edits, Jain and egg constraints, approval and refusal with the real controller later. A live outage is a separate observation from an incorrect action.

## Project guide

[Start here and hand off](PROJECT.md) · [Architecture](ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Official evaluation](docs/EVALUATION.md) · [Model comparison](docs/BENCHMARK.md) · [API](docs/API.md) · [Design](docs/DESIGN.md) · [AI usage](docs/AI_USAGE.md)

Before release add live and MCP URLs, deployment and migration commands, isolated demo access, real external-client evidence, browser checks and measured eval results. The backend runs at https://nivaala-ojmd.onrender.com.

## AI usage log

| Date | Work |
|---|---|
| 21 December | ChatGPT and Codex helped plan and build the adapter, probes and documentation. The developer verified 22 offline tests and ran both providers |
| 22 December | Codex implemented accounts, catalogue, cart, checkout and MCP (P1 to P5). Claude Code reviewed them and implemented P5b to P6d: hardening, conversation API, model comparison and official evaluation |
| 23 December | Claude Code audited the backend, then fixed the approved findings (P6e). It made two design prototypes, the developer chose Prototype A, and Claude Code built the browser app and shared limits (P7) |

The developer chose the scope and policy decisions at each step. See the [detailed decisions and limits](docs/AI_USAGE.md).

## PostgreSQL readiness

Use Node 24. After npm ci, authenticate the Neon CLI and link the existing project and branch. Review neon.ts and deploy the Postgres-only configuration. Keep .neon and the generated local environment files out of Git. Use the pooled DATABASE_URL at runtime, including in Render environment settings. A local CLI deploy does not set Render variables. The app reads .env followed by .env.local, with shell variables taking precedence.

Run npm run build and npm run check:neon. The latter starts the compiled app on a temporary loopback port and verifies /health and /ready against a configured neon.tech URL with TLS. GET /ready uses a read-only SELECT 1 through Drizzle. Keep the Render health check at /health.

Use DIRECT_DATABASE_URL or DATABASE_URL_UNPOOLED for Drizzle migrations only. Generate and inspect SQL after adding schema definitions. No migration is needed for the initial readiness probe. Never run migrations on service startup.

On 22 December 2026 the Windows build and 32 offline tests passed. With a temporary DNS lookup the compiled app returned HTTP 200 on /health and /ready against live Neon production. A direct SELECT 1 also passed. The standard Windows resolver still failed locally, producing /ready 503. Hosted health and readiness subsequently returned 200.

## Accounts and database tests

Use a separate empty loopback PostgreSQL database. In CMD set DIRECT_DATABASE_URL to its direct URL, then run the commands below. Confirm the target before migrating. CI provisions its own PostgreSQL 17 service. Tests insert synthetic records and skip the database suite when TEST_DATABASE_URL is absent.

~~~cmd
set "TEST_DATABASE_URL=%DIRECT_DATABASE_URL%"
set "DATABASE_URL=%DIRECT_DATABASE_URL%"
npm run db:migrate
npm test
npm run build
npm start
~~~

See [API](docs/API.md) for signup and evaluation examples. Use same-origin HTTPS in production and set NODE_ENV=production. Render also enables secure cookies automatically. Proxy /api through Vite during local development. Apply reviewed migrations separately before deployment. Migration 0000_auth was applied to linked Neon production on 22 December.

## Phase 2 production verification · 22 December 2026

After the a8ac8e2 push, Render returned 200 for /health and /ready. Paginated discovery matched all 111 open IDs and excluded all nine closed restaurants. R013 returned a closed menu with zero items. R085 returned 25 dishes. D2114 matched a Bengaluru vegetarian Mysore search excluding peanut, with spice 4, minimum restaurant rating 3, INR 300 cap and 20-minute limit. Its estimate used 12 minutes of preparation and 8 minutes of travel over 2.372 km.

Pune searches excluding peanut and soy matched the official data counts for Jain (88), vegetarian (205), eggetarian (225) and nonveg (275). All five ranking modes returned the same 209 eligible Bengaluru vegetarian dishes excluding peanut up to INR 300. For subsequent deployments compare the X-Release-Commit response header on /health with the full Git SHA.

## Verify the P3 API

Use a disposable loopback PostgreSQL database. Set DIRECT_DATABASE_URL and TEST_DATABASE_URL to that same disposable URL (127.0.0.1 without query parameters). Run npm run db:migrate twice, npm run build and npm test. The compiled cart tests seed synthetic rows and temporarily add a failure constraint to prove rollback. Never use a shared database for these tests.

With a locally seeded official catalogue, follow [evaluation access](docs/API.md#mandatory-evaluation-access) with Bengaluru, veg, no exclusions and INR 500. Keep the fresh bearer private. POST {"dish_id":"D2114"} twice to /api/cart/items. Expect 272 then 409 with proposal total 544, excess 44. GET /api/cart must still show 272 and version 1. POST {"operation":"clear"} to finish. See [milestone evidence](docs/CHANGELOG.md).

## Simulated checkout

Follow the disposable PostgreSQL instructions above with migration 0003_orders. Run npm run typecheck, npm run build and npm test. Check zero skips. tests/cart.test.mjs runs tests/orders.mjs serially against compiled HTTP and tests/orders.test.mjs checks the simulator clock. For a seeded local demo add D2114 as a Bengaluru veg evaluation user with INR 600, POST {} to /api/orders/preview, review INR 272 and explicitly POST the returned confirmation_id to /api/orders. Track and cancel as described in [API](docs/API.md). Use Hyderabad D0076 quantity 10 with INR 4000 to exercise two approvals. Both cases passed locally and on Render at 4166ce8. See [release evidence](docs/CHANGELOG.md). These are supplemental REST checks only.

## Genie conversation

Set `AI_PROVIDER` and its key, apply all migrations, and generate `GENIE_STATE_KEY` with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Use a different value locally and on the host. Then run real-model journeys against a seeded service. They create synthetic users and simulated orders.

~~~cmd
npm run smoke:genie -- http://127.0.0.1:3000
~~~

Point `DATABASE_URL` at a disposable local database first, because shell variables override .env. `tests/genie.test.mjs` creates and drops its own database next to `TEST_DATABASE_URL` and scripts the model at the provider boundary. `tests/conversation.test.mjs` does the same for multi-turn requests, refusals and streaming. See the [chat contract](docs/API.md#genie-conversation-p6a).

## Official evaluation

All 40 supplied intents, end to end on 24 December 2026 with the production model: chat API, controller, MCP and PostgreSQL, with a new user for each intent.

| Measure | GPT-OSS 120B on Groq, real model |
|---|---:|
| Task success, first attempts | 33/40 |
| After one permitted repeat of an intent lost to a connection failure | 34/40 |
| Official expectations met, first attempts | 36/40 |
| Constraint violations | 0 |
| Average MCP tool calls | 7.0 per task |
| Average model requests | 1.3 per task |
| Task time, median / mean / p95 | 1.2 / 2.1 / 2.8 s |
| Cost | Nothing billed, $0.0007 per task at list price |

This ran on a development computer, not on the deployed site. Three misses offered a fair substitute for egg fried rice without saying why the dish itself was left out. One refused without an alternative. Two cannot be reached with the dataset: a ₹400 budget for a ₹2,000 check, and a restaurant that is not in it. Each intent ran once, the 40 repeat 13 sentences, and no violation here does not prove that none can happen.

An earlier run on Gemini 3.5 Flash-Lite passed 38/40 under easier marking, which did not check quantities. The two numbers do not compare.

~~~cmd
set "BENCH_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/postgres"
npm run evaluate -- groq openai/gpt-oss-120b --intents all --label full-120b
npm run evaluate -- --scripted --intents all
~~~

The profile budget is a hard limit by design. Only the user can change it, in the profile, so intent 5 stays a miss. The second command uses no model and only tests the runner. Its score is not a model result. See [production checks, results for each intent, marking rules and limits](docs/EVALUATION.md).

## Model comparison

Seven free models ran 17 multi-turn scenarios through the real controller, MCP and PostgreSQL on 22 December 2026. None broke a diet, allergen, budget or consent rule, because code enforces them. This is not the official M6 evaluation.

| Model | Strict passes / runs | Median / p95 turn |
|---|---:|---:|
| GPT-OSS 120B on Groq, recommended | 17/19 | 1.6 / 2.7 s |
| GPT-OSS 20B on Groq | 13/18 | 1.6 / 3.2 s |
| Gemini 3.5 Flash-Lite | 15/17 | 6.9 / 18.7 s |
| Gemini 3.1 Flash-Lite | 15/19 | 4.1 / 28.4 s |
| Llama 3.3 70B on Cloudflare | 5/6 | 7.2 / 15.1 s |
| GLM-4.7-Flash on Cloudflare | 4/8 | 13.1 / 44.7 s |
| Qwen 3.8 27B on Groq | 2/8 | 1.4 / 4.1 s |

Both misses by the recommended model were Groq token limits, and both passed when repeated. The last three ran core scenarios only. See [method, failures, cost and capacity](docs/BENCHMARK.md).

## Streamable HTTP MCP

Connect to [Nivaala's MCP endpoint](https://nivaala-ojmd.onrender.com/mcp). First send a JSON POST to `/api/eval/token` with `{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}`. Set the returned token as the bearer for each MCP request.

### Connect your own client

Tokens last 24 hours. Replace TOKEN with a fresh one and never commit the file. The settings below follow each client's usual format. Only the official SDK and Inspector have been tested with this server.

Claude Code:

~~~cmd
claude mcp add --transport http nivaala https://nivaala-ojmd.onrender.com/mcp --header "Authorization: Bearer TOKEN"
~~~

Cursor, in `.cursor/mcp.json`:

~~~json
{"mcpServers":{"nivaala":{"url":"https://nivaala-ojmd.onrender.com/mcp","headers":{"Authorization":"Bearer TOKEN"}}}}
~~~

Claude Desktop, in `claude_desktop_config.json`, through the community bridge `mcp-remote`:

~~~json
{"mcpServers":{"nivaala":{"command":"npx","args":["-y","mcp-remote","https://nivaala-ojmd.onrender.com/mcp","--header","Authorization:${NIVAALA_AUTH}"],"env":{"NIVAALA_AUTH":"Bearer TOKEN"}}}}
~~~

Web clients that run in a browser, or that need OAuth, cannot connect yet. From P7 a signed-in person creates a key on the "Use another AI assistant" page (not deployed yet).

To rehearse 15 tasks against a local seeded server, run `node scripts/rehearse-mcp.mjs http://127.0.0.1:3000`.

The eight tools cover search, menus, cart edits and reads, preview, placement, tracking and cancellation. The SDK client test exercises compiled Express with PostgreSQL. Run `node scripts/smoke-mcp.mjs https://nivaala-ojmd.onrender.com <release-sha>` for a synthetic check. It places and cancels two simulated orders. See the [API and Inspector setup](docs/API.md#mandatory-mcp-interface) and [release evidence](docs/CHANGELOG.md).

P5b flattened the cart tool schema, added argument descriptions and field-level errors, and made search tolerate plurals, word order and filler. After idling, the free host can return 502 or take up to about 30 seconds on the first request. Retry `/health` until it returns 200 before running checks.

Official Inspector 2.20.0 negotiated protocol 2025-11-25 at the public URL and verified discovery, a budget refusal and a complete simulated checkout through cancellation. A separate live SDK check completed staged approval and duplicate recovery. [Sanitized verification record](docs/CHANGELOG.md).
