# Development and early verification

Moved out of the [README](../README.md) in 8E.3A, unchanged except for links. Dated records describe the commit and the day they name, not the present state. For the present state see [PROJECT](../PROJECT.md) and the [roadmap](ROADMAP.md).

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

Leave AI_FALLBACK blank in production. Chat can switch to a second provider since P6e, but the free Gemini terms forbid personal data, see [provider data terms](BENCHMARK.md#provider-data-terms). To test the configured pair locally, set a different AI_FALLBACK and run the synthetic check without a provider name.

~~~cmd
node --env-file=.env scripts/probe.mjs --live
~~~

## Evidence and open work

The official archive audit found 120 restaurants across six cities, 111 open, 3,000 dishes and 40 scenarios with 13 distinct request texts. The early probe suite has no order execution. Later suites do.

| Capability | Evidence |
|---|---|
| Schema-aware scalar conversion and simulated failover | Offline tests, including failure paths |
| Cloudflare Llama 3.3 70B | Developer run, 4/6 raw and 6/6 after conversion, 2.66s average across six single-turn probes |
| Gemini 3.1 Flash-Lite | Three English passes, two 503s and one timeout on a single repeated Hinglish request. Paired run below. |
| M1–M5 and bonuses | Accounts, catalogue and personal cart and simulated orders implemented. MCP implemented. Genie conversation API with clarification, references, explained refusals, tracking, cancelling and streaming implemented (P6a–P6c). Browser app TESTED locally, see the [feature tracker](ROADMAP.md#feature-checklist) |
| M6 | All 40 intents run end to end with a real model, see [Official evaluation](../README.md#official-evaluation). 33/40 at the first attempt with the production model, no constraint violations. |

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

## PostgreSQL readiness

Use Node 24. After npm ci, authenticate the Neon CLI and link the existing project and branch. Review neon.ts and deploy the Postgres-only configuration. Keep .neon and the generated local environment files out of Git. Use the pooled DATABASE_URL at runtime, including in Render environment settings. A local CLI deploy does not set Render variables. The app reads .env followed by .env.local, with shell variables taking precedence.

Run npm run build and npm run check:neon. The latter starts the compiled app on a temporary loopback port and verifies /health and /ready against a configured neon.tech URL with TLS. GET /ready uses a read-only SELECT 1 through Drizzle. Keep the Render health check at /health.

Use DIRECT_DATABASE_URL or DATABASE_URL_UNPOOLED for Drizzle migrations only. Generate and inspect SQL after adding schema definitions. No migration is needed for the initial readiness probe. Never run migrations on service startup.

On 22 December 2026 the Windows build and 32 offline tests passed. With a temporary DNS lookup the compiled app returned HTTP 200 on /health and /ready against live Neon production. A direct SELECT 1 also passed. The standard Windows resolver still failed locally, producing /ready 503. Hosted health and readiness subsequently returned 200.

## Phase 2 production verification · 22 December 2026

After the a8ac8e2 push, Render returned 200 for /health and /ready. Paginated discovery matched all 111 open IDs and excluded all nine closed restaurants. R013 returned a closed menu with zero items. R085 returned 25 dishes. D2114 matched a Bengaluru vegetarian Mysore search excluding peanut, with spice 4, minimum restaurant rating 3, INR 300 cap and 20-minute limit. Its estimate used 12 minutes of preparation and 8 minutes of travel over 2.372 km.

Pune searches excluding peanut and soy matched the official data counts for Jain (88), vegetarian (205), eggetarian (225) and nonveg (275). All five ranking modes returned the same 209 eligible Bengaluru vegetarian dishes excluding peanut up to INR 300. For subsequent deployments compare the X-Release-Commit response header on /health with the full Git SHA.

## Verify the P3 API

Use a disposable loopback PostgreSQL database. Set DIRECT_DATABASE_URL and TEST_DATABASE_URL to that same disposable URL (127.0.0.1 without query parameters). Run npm run db:migrate twice, npm run build and npm test. The compiled cart tests seed synthetic rows and temporarily add a failure constraint to prove rollback. Never use a shared database for these tests.

With a locally seeded official catalogue, follow [evaluation access](API.md#mandatory-evaluation-access) with Bengaluru, veg, no exclusions and INR 500. Keep the fresh bearer private. POST {"dish_id":"D2114"} twice to /api/cart/items. Expect 272 then 409 with proposal total 544, excess 44. GET /api/cart must still show 272 and version 1. POST {"operation":"clear"} to finish. See [milestone evidence](CHANGELOG.md).

## Simulated checkout

Follow the disposable PostgreSQL instructions above with migration 0003_orders. Run npm run typecheck, npm run build and npm test. Check zero skips. tests/cart.test.mjs runs tests/orders.mjs serially against compiled HTTP and tests/orders.test.mjs checks the simulator clock. For a seeded local demo add D2114 as a Bengaluru veg evaluation user with INR 600, POST {} to /api/orders/preview, review INR 272 and explicitly POST the returned confirmation_id to /api/orders. Track and cancel as described in [API](API.md). Use Hyderabad D0076 quantity 10 with INR 4000 to exercise two approvals. Both cases passed locally and on Render at 4166ce8. See [release evidence](CHANGELOG.md). These are supplemental REST checks only.

## Genie conversation

Set `AI_PROVIDER` and its key, apply all migrations, and generate `GENIE_STATE_KEY` with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Use a different value locally and on the host. Then run real-model journeys against a seeded service. They create synthetic users and simulated orders.

~~~cmd
npm run smoke:genie -- http://127.0.0.1:3000
~~~

Point `DATABASE_URL` at a disposable local database first, because shell variables override .env. `tests/genie.test.mjs` creates and drops its own database next to `TEST_DATABASE_URL` and scripts the model at the provider boundary. `tests/conversation.test.mjs` does the same for multi-turn requests, refusals and streaming. See the [chat contract](API.md#genie-conversation-p6a).
