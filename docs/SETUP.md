# Setup on your own computer

Every command is for the repository root. Where PowerShell and bash differ, both are given. Orders, delivery and payments are simulated, so nothing here costs money. A model key is optional.

[Requirements](#1-what-you-need) · [Install](#2-clone-and-install) · [Database](#3-create-a-database) · [Settings](#4-write-env) · [Data](#5-add-the-challenge-data) · [Migrate, seed, build, start](#6-migrate-seed-build-start) · [Development](#development-mode) · [Without a model key](#without-a-model-key) · [Tests](#tests) · [All settings](#environment-variables) · [Problems](#when-something-does-not-work)

## 1. What you need

| | |
|---|---|
| Node.js | 24 is what CI and all tests use. `package.json` allows 22.13 and later |
| npm | The one that comes with Node |
| PostgreSQL | 17 in CI and in production, 18 on the development computer. It has to run locally |
| Google Chrome | Only for the browser tests |

## 2. Clone and install

```bash
git clone https://github.com/dhanushgowdars/nivaala.git
cd nivaala
npm ci
```

Do not set `NODE_ENV=production` for this step. `npm ci` would then leave out the build tools.

## 3. Create a database

```bash
createdb -h 127.0.0.1 -U postgres nivaala
```

If `createdb` is not on the path, open `psql` as an administrator of the server and run `create database nivaala;`.

## 4. Write .env

PowerShell:

```powershell
Copy-Item .env.example .env
```

bash:

```bash
cp .env.example .env
```

Make a key that encrypts open approvals. It has to be 32 bytes in base64, which is 44 characters:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Then set these lines in `.env`:

```ini
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@127.0.0.1:5432/nivaala
DATABASE_URL_UNPOOLED=postgresql://postgres:YOUR_PASSWORD@127.0.0.1:5432/nivaala
GENIE_STATE_KEY=the key from above
```

For Genie with a model also set `GROQ_API_KEY`. `AI_PROVIDER=groq` and `GROQ_MODEL=openai/gpt-oss-120b` are already in the example. Set `AI_DAILY_CALLS=90` with a free Groq account, which allows 100 requests a day. Git ignores `.env`. Never commit it.

> **`npm run db:migrate` and `npm run db:seed` change the database that `.env` names, also a remote one. They do not ask.** At this step `.env` has to point to your local database. A value in `.env.local` wins over `.env`, a variable of the shell wins over both, and `DIRECT_DATABASE_URL` wins over `DATABASE_URL_UNPOOLED`.

This prints the server that would be changed, and no password. It should say `127.0.0.1:5432`. A line about a missing `.env.local` is normal:

```bash
node --env-file-if-exists=.env --env-file-if-exists=.env.local -e "console.log(new URL(process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL_UNPOOLED).host)"
```

## 5. Add the challenge data

The catalogue belongs to the challenge and is not in this repository. Download the [dataset](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip) and unpack it so that the files lie directly in `data/twiggy_genie_v1`:

```text
data/twiggy_genie_v1/restaurants.json
data/twiggy_genie_v1/dishes.json
data/twiggy_genie_v1/intents.json
```

Git ignores `data/`. This checks the files without a database:

```bash
npm run audit:data
```

## 6. Migrate, seed, build, start

```bash
npm run db:migrate
npm run db:seed
npm run build
npm start
```

- `db:migrate` applies migrations 0000 to 0015. A second run changes nothing.
- `db:seed` needs the migrations and the data. It checks for 120 restaurants in six cities with 25 dishes each, and writes all of it in one transaction or nothing. A second run only updates rows that differ. It creates no people and no orders.
- `build` compiles the server to `dist` and the website to `dist/web`.
- `start` serves the website, the API and MCP at http://localhost:3000.

Check it: http://localhost:3000/health says `ok`, and http://localhost:3000/ready says `ready` once the database has all migrations. Then open http://localhost:3000 and choose **Try as a guest**.

## Development mode

In two terminals:

```bash
npm run dev
```

```bash
npm run dev:web
```

The first one runs the API and MCP on port 3000 and restarts when a file of the server changes. The second one serves the website with hot reload on http://localhost:5173 and passes `/api` and `/mcp` on to port 3000. If the API runs elsewhere, set `API_ORIGIN`.

## Without a model key

Leave `GROQ_API_KEY` empty. The server starts and logs one line, `assistant_settings`, about the missing key. Everything else works: accounts, catalogue, cart, orders, groups, planner, tracking and all eight MCP tools. Genie then reads plain requests by rules and says so in the reply.

Other providers in the code are `gemini`, `cloudflare` and `mistral`. Only GPT-OSS 120B on Groq is used in production, see the [comparison](BENCHMARK.md). To test a key with synthetic requests: [provider checks](DEVELOPMENT.md#optional-live-provider-checks).

## Tests

All tests script the model and use no quota. They need local databases that may be thrown away, never the one with your data and never a shared one.

| Command | Needs | Variable |
|---|---|---|
| `npm run typecheck` | Nothing | |
| `npm test` without a database | Nothing. Tests that need a database are skipped | |
| `npm test` with a database | `npm run build` first, a migrated database on `127.0.0.1`, a role that may create databases | `TEST_DATABASE_URL`, and `DIRECT_DATABASE_URL` for the migration |
| `npm run test:e2e` | `npm run build` first, Google Chrome, an empty database whose name begins with `nivaala_e2e` | `E2E_DATABASE_URL` |

```bash
createdb -h 127.0.0.1 -U postgres nivaala_test
createdb -h 127.0.0.1 -U postgres nivaala_e2e
```

PowerShell:

```powershell
$env:TEST_DATABASE_URL = 'postgresql://postgres:YOUR_PASSWORD@127.0.0.1:5432/nivaala_test'
$env:DIRECT_DATABASE_URL = $env:TEST_DATABASE_URL
$env:E2E_DATABASE_URL = 'postgresql://postgres:YOUR_PASSWORD@127.0.0.1:5432/nivaala_e2e'
npm run typecheck
npm run build
npm run db:migrate
npm test
npm run test:e2e
Remove-Item Env:TEST_DATABASE_URL, Env:DIRECT_DATABASE_URL, Env:E2E_DATABASE_URL
```

bash:

```bash
export TEST_DATABASE_URL='postgresql://postgres:YOUR_PASSWORD@127.0.0.1:5432/nivaala_test'
export DIRECT_DATABASE_URL="$TEST_DATABASE_URL"
export E2E_DATABASE_URL='postgresql://postgres:YOUR_PASSWORD@127.0.0.1:5432/nivaala_e2e'
npm run typecheck && npm run build && npm run db:migrate && npm test && npm run test:e2e
unset TEST_DATABASE_URL DIRECT_DATABASE_URL E2E_DATABASE_URL
```

- The address must be written as `127.0.0.1`, without `localhost` and without `?` settings. The tests refuse anything else.
- Remove `DIRECT_DATABASE_URL` afterwards, as above. Otherwise the next `db:migrate` goes to the test database.
- The browser tests start their own server on port 3200, apply the migrations and bring a small test catalogue. They need no challenge data. `E2E_BROWSER=firefox` or `webkit` runs them there, after `npx playwright install firefox webkit`.
- **Expected skips:** without the challenge data, tests that read the whole catalogue are skipped. CI runs without it. In WebKit two browser tests are skipped.
- `npm test` also finds test files in other copies of the project below this folder. Keep such copies elsewhere.

CI on the released code: 665 tests with a database, 255 without one, 194 in Chrome, none failed. More about the methods: [EVALUATION](EVALUATION.md).

## Environment variables

`npm start`, `npm run dev`, `db:migrate`, `db:seed` and `db:cleanup` read `.env` and then `.env.local`. `npm run evaluate`, `benchmark` and `probe` read `.env` only.

### The application

| Name | Needed | Default | Meaning |
|---|---|---|---|
| `DATABASE_URL` | Yes | None | PostgreSQL for the running app. On Neon the pooled address. Without it the pages open, and the API and `/ready` answer 503 |
| `GENIE_STATE_KEY` | Yes, for lasting approvals | A random key for each start | 32 bytes in base64. Encrypts the reference of an open approval in a conversation. Another key, or none after a restart, cancels open previews |
| `AI_PROVIDER` | For a model | None. `groq` in the example | `groq`, `gemini`, `cloudflare` or `mistral` |
| `GROQ_API_KEY` | With `groq` | None | |
| `GROQ_MODEL` | Set it | `openai/gpt-oss-20b` in the code, `openai/gpt-oss-120b` in the example | Production uses the 120B model |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | With `gemini` | Model `gemini-3.1-flash-lite` | |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_MODEL` | With `cloudflare` | Model `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | The account ID has 32 characters |
| `MISTRAL_API_KEY`, `MISTRAL_MODEL` | With `mistral` | Model `mistral-small-latest` | |
| `AI_FALLBACK` | No | Empty | A second provider for chat, with its own key. Empty in production, because the [free Gemini terms](BENCHMARK.md#provider-data-terms) forbid personal data |
| `AI_DAILY_CALLS` | No | 500 | Model requests of everybody in 24 hours. 90 in production |
| `AI_PERSON_DAILY_CALLS` | No | A third of all, at least 9 | The most for one guest or account |
| `AI_EVALUATION_CALLS` | No | A fifth of all | Left for users of `/api/eval/token` |
| `AI_FALLBACK_DAILY_CALLS` | No | 100 | As `AI_DAILY_CALLS`, for the second provider |
| `AI_TURN_CALLS` | No | 9, also the most | Model requests for one message, retries included |
| `MCP_BROWSER_ORIGINS` | No | Empty | Browser pages that may call `/mcp`, as exact origins with commas between them |
| `EVAL_TOKENS_PER_MINUTE` | No | 120 | Evaluation tokens for one client |
| `EVAL_TOKENS_PER_MINUTE_TOTAL` | No | 300 | Evaluation tokens for all clients together |
| `EVAL_USERS_PER_DAY` | No | 5000 | Evaluation users made in 24 hours |
| `WEATHER` | No | On | `off` stops requests to Open-Meteo. No key is needed, see [WEATHER](WEATHER.md) |
| `PORT` | No | 3000 | A host such as Render sets it |
| `NODE_ENV` | On a host | None | `production` makes the session cookie `Secure`. Leave it empty on your computer |

A number that cannot be read keeps the default and is named in the log. Render also sets `RENDER` (secure cookies, HSTS, address of the client from the proxy) and `RENDER_GIT_COMMIT` (sent as `X-Release-Commit` by `/health`). Do not set these two yourself.

### Migrations, tests and scripts

| Name | Used by | Default | Meaning |
|---|---|---|---|
| `DATABASE_URL_UNPOOLED` | `db:migrate`, `db:seed`, `db:cleanup` | None | Direct address of the database. An address with `-pooler.` is refused by the migration |
| `DIRECT_DATABASE_URL` | The same | None | Wins over the one above |
| `TEST_DATABASE_URL` | `npm test` | None, then skipped | Disposable, on `127.0.0.1` |
| `E2E_DATABASE_URL` | `test:e2e` | `postgresql://postgres@127.0.0.1:5432/nivaala_e2e` | Disposable, name begins with `nivaala_e2e` or `nivaala_dev` |
| `E2E_BROWSER`, `E2E_PORT` | `test:e2e` | Chrome, 3200 | Another browser or port |
| `API_ORIGIN` | `dev:web` | `http://127.0.0.1:3000` | Where the API runs |
| `BENCH_DATABASE_URL` | `evaluate`, `benchmark` | None | A PostgreSQL server on `127.0.0.1`. Each run makes its own database and drops it |
| `PG_DUMP` | `evaluate` | None | Path of `pg_dump`, to keep a copy of that database |
| `SMOKE_PAUSE_MS` | `smoke:genie` | 1500 | Pause between two messages |

`npm run evaluate` and `npm run benchmark` with a provider, `npm run smoke:genie` and `npm run probe -- --live` send requests to a real model and use its quota.

## When something does not work

| What you see | Why, and what to do |
|---|---|
| `/health` is ok, `/ready` answers 503 | The database cannot be reached, or migrations are missing. Check `DATABASE_URL`, run `npm run db:migrate` |
| `Direct database URL required` | `DATABASE_URL_UNPOOLED` is empty |
| `Use a direct migration endpoint` | That address is the pooled one of Neon |
| `Catalogue validation or transaction failed` | The files are not directly in `data/twiggy_genie_v1`, or the migrations did not run. Try `npm run audit:data` |
| `Invalid DATABASE_URL` at the start | It is not a whole `postgresql://` address. Special characters in the password have to be percent-encoded |
| Pages answer 404, `/health` is ok | `dist/web` is missing. Run `npm run build` |
| Genie says that the model is not available | No key, no quota, or `AI_DAILY_CALLS` is used up. Ordering goes on |
| Port 3000 is taken | Set `PORT` in `.env` |

Next: [connect an MCP client](MCP.md) · [deploy your own copy](DEPLOYMENT.md) · [how it is built](../ARCHITECTURE.md)
