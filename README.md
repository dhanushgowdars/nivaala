# Nivaala | Twiggy Genie

Food ordering with Genie, an assistant that understands English and Hinglish and orders through MCP. Built for India AI Open. Orders, cooking, delivery and payments are simulated. The catalogue is the challenge's: 120 kitchens and 3,000 dishes in six cities.

| | |
|---|---|
| Website | https://nivaala-ojmd.onrender.com |
| MCP endpoint | https://nivaala-ojmd.onrender.com/mcp, Streamable HTTP, bearer token |
| Test access | "Try as a guest" on the website, no email. For MCP and the API: `POST /api/eval/token`, [below](#try-it) |
| Live now | Release 1, commit `5afe9b9`, since 25 December 2026 |

The free host sleeps when nobody uses it. The first request can take half a minute or answer 502 once. `/health` says when it is awake.

## Try it

1. Open the website, choose **Try as a guest**, a city and what you avoid. Every guest is separate, with an own cart and orders.
2. Tell Genie `Teekha veg dikhao, 300 se kam, moongfali nahi`, then `1`, then `order it`. A preview comes first, and only a clear yes places the order.
3. Open **What Genie did** under a reply to see the MCP calls behind it.

The newer version in this repository also has a short tour at `/tour`, for the time after its deployment.

An isolated user for MCP, valid for 24 hours, without a key or an account:

~~~cmd
curl.exe -X POST https://nivaala-ojmd.onrender.com/api/eval/token -H "Content-Type: application/json" -d "{\"diet\":\"veg\",\"allergens\":[\"peanut\"],\"city\":\"Bengaluru\",\"budget\":500}"
~~~

Connect a client with that token: [settings for each client](#connect-your-own-client).

## What works, and where

**Live** is Release 1. **Built** is in this repository, tested on a local computer with a scripted model, not deployed and not yet run with the real model. Every feature and open check is in the [roadmap](docs/ROADMAP.md).

| Feature | State |
|---|---|
| Accounts, guests, profile with diet, allergies, city and budget | Live |
| Search, ranking, cart, order preview, simulated tracking and cancelling | Live |
| MCP server with eight tools and access for each user | Live |
| Genie in English and Hinglish, streamed, with its tool calls shown | Live |
| Diet, allergens and budget enforced in code. Approval before every order, a second one above ₹2,000 | Live |
| Preference memory, live order tracking in chat, voice, time of day, choices when limits collide | Live |
| Names, kinds of food, clearer replies (8E.1) | Built |
| Whole meals from one kitchen within a budget (8E.2) | Built |
| Weather of the delivery city in suggestions, in chat (8E.3) and on Home (8E.3A) | Built |
| Corrections from the [independent audit](docs/INDEPENDENT_AUDIT.md): list numbers, order words, allergy words, use without the model, fair use (8E.3A) | Built |
| Group ordering: friends join by link and choose within their own limits, the host approves (8E.4) | Built |
| Group planning: kitchens compared for everybody, a suggestion for each person, readiness (8E.4B) | Built |
| Smart repeat, safety receipt, surprise me (8F) | Built |
| One kitchen compared with several, as a plan (8G) | Built |

**When the AI model does not answer,** ordering, cart, tracking and cancelling go on. Plain requests for food are then read by rules, and the reply says so.

**Limits to know:** menus record seven allergens and nothing about traces. The words Genie knows for food and allergies are a written list and cannot be complete. An allergy that no menu records is said, never silently ignored.

## Run it

Node 24 and PostgreSQL. The commands are for Windows CMD.

~~~cmd
npm ci
copy .env.example .env
npm run db:migrate
npm run db:seed
npm run build
npm start
~~~

- `.env.example` lists every setting. Needed are `DATABASE_URL`, `DATABASE_URL_UNPOOLED` for migrations, `AI_PROVIDER` with its key, and `GENIE_STATE_KEY`. Without a provider everything works except the model.
- The [challenge data](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip) belongs in `data/twiggy_genie_v1` before the seed. It is not in this repository.
- `npm start` serves the site, API and MCP on http://localhost:3000. For development run `npm run dev` and `npm run dev:web`.

### Tests

They need a disposable database on 127.0.0.1 and script the model, so they use no quota. `npm test` uses the compiled server, so build first.

~~~cmd
npm run typecheck
npm run build
set "TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/nivaala_test"
set "DIRECT_DATABASE_URL=%TEST_DATABASE_URL%"
npm run db:migrate
npm test
set "E2E_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/nivaala_e2e"
npm run test:e2e
~~~

Browser tests need Google Chrome and an empty database called `nivaala_e2e`.

## Official evaluation

All 40 supplied intents, end to end on 24 December 2026 at commit `accd56d` with the production model: chat API, controller, MCP and PostgreSQL, with a new user for each intent.

**This is a result of that commit, not of the present code.** The 40 intents are 13 different sentences, run once with a simulated customer, and stricter marking added later gives the same transcripts 32/40. They have not run again since, and 8E has never run with the real model. A new run is planned for the final version and gets its own label.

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

### Without a model

Measured apart and no result of a model: the same 32 everyday requests that the independent audit used, in six cities, with no provider set. At `26a8748` 17 of 32 ended in "unavailable". In 8E.3A none does: of 192 answers 159 list fitting food and 33 say truthfully why nothing fits. Of 25 further phrases in six cities 106 list food and 44 explain. The rules were improved after reading these answers, so the numbers describe these phrases and predict nothing about others. `scripts/evaluation/unaided.mjs`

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

Clients that need OAuth cannot connect. Clients that run in a browser page are refused by their origin, unless `MCP_BROWSER_ORIGINS` names it (8E.3A, not deployed). From P7 a signed-in person creates a key on the "Use another AI assistant" page.

To rehearse 15 tasks against a local seeded server, run `node scripts/rehearse-mcp.mjs http://127.0.0.1:3000`.

The eight tools cover search, menus, cart edits and reads, preview, placement, tracking and cancellation. The SDK client test exercises compiled Express with PostgreSQL. Run `node scripts/smoke-mcp.mjs https://nivaala-ojmd.onrender.com <release-sha>` for a synthetic check. It places and cancels two simulated orders. See the [API and Inspector setup](docs/API.md#mandatory-mcp-interface) and [release evidence](docs/CHANGELOG.md).

P5b flattened the cart tool schema, added argument descriptions and field-level errors, and made search tolerate plurals, word order and filler. After idling, the free host can return 502 or take up to about 30 seconds on the first request. Retry `/health` until it returns 200 before running checks.

Official Inspector 2.20.0 negotiated protocol 2025-11-25 at the public URL and verified discovery, a budget refusal and a complete simulated checkout through cancellation. A separate live SDK check completed staged approval and duplicate recovery. [Sanitized verification record](docs/CHANGELOG.md).

## AI usage log

| Date | Work |
|---|---|
| 21 December | ChatGPT and Codex helped plan and build the adapter, probes and documentation. The developer verified 22 offline tests and ran both providers |
| 22 December | Codex implemented accounts, catalogue, cart, checkout and MCP (P1 to P5). Claude Code reviewed them and implemented P5b to P6d: hardening, conversation API, model comparison and official evaluation |
| 23 December | Claude Code audited the backend, then fixed the approved findings (P6e). It made two design prototypes, the developer chose Prototype A, and Claude Code built the browser app and shared limits (P7) |
| 24 December | Claude Code improved search, streaming and safety (P7.1 to P7.4A), ran the 40 intents with the real model and built memory and live tracking (8A to 8C) |
| 25 December | Claude Code prepared Release 1, which the developer released, and built 8E.1 to 8E.3. A separate Claude Code session audited the project, and Claude Code then corrected the accepted findings (8E.3A) |

The developer chose the scope and policy decisions at each step. See the [detailed decisions and limits](docs/AI_USAGE.md).

## Project guide

[Start here and hand off](PROJECT.md) · [Architecture](ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Official evaluation](docs/EVALUATION.md) · [Model comparison](docs/BENCHMARK.md) · [API](docs/API.md) · [Design](docs/DESIGN.md) · [Release](docs/RELEASE.md) · [Development and early checks](docs/DEVELOPMENT.md) · [AI usage](docs/AI_USAGE.md) · [Weather data by Open-Meteo.com](docs/WEATHER.md)
