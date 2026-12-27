# Deploy your own copy

One Node process serves the website, the API and MCP. It needs one PostgreSQL database. This describes the way Nivaala itself runs: a web service on [Render](https://render.com) and a database on [Neon](https://neon.com), both on free plans. Any host that runs Node 24 works the same way.

What was really done for Nivaala, with dates and results, is in [RELEASE](RELEASE.md). The pages of Render named here were read on 27 December 2026.

[Database](#1-database) · [Web service](#2-web-service) · [Verify](#3-verify) · [Later releases](#later-releases-migrate-then-deploy) · [Going back](#going-back) · [Free plan](#what-the-free-plan-does) · [Changes of documents only](#changes-of-documents-only)

Before you start: the project runs [on your computer](SETUP.md), with the challenge data in `data/twiggy_genie_v1`.

## 1. Database

1. Create a project on Neon with PostgreSQL 17. Under **Connect** there are two addresses of the same database. The one **with** pooling (`-pooler` in the name) is for the app. The one **without** is for migrations.
2. Apply the migrations and the catalogue from your computer. The value is typed at a prompt, so it is in no file and no history.

PowerShell:

```powershell
$env:DIRECT_DATABASE_URL = Read-Host 'Direct address, without -pooler'
npm run db:migrate
npm run db:seed
Remove-Item Env:DIRECT_DATABASE_URL
```

bash:

```bash
read -rs DIRECT_DATABASE_URL; export DIRECT_DATABASE_URL
npm run db:migrate && npm run db:seed
unset DIRECT_DATABASE_URL
```

`DIRECT_DATABASE_URL` wins over everything in `.env`. The direct address stays on your computer and is not given to the host. The app never runs migrations by itself.

## 2. Web service

Create a **Web Service** from your fork, runtime Node.

| Setting | Value |
|---|---|
| Branch | `main` |
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `npm start` |
| Health check path | `/health` |
| Auto-Deploy | After CI Checks Pass |

`--include=dev` is needed because the build tools are development packages, and `NODE_ENV=production` would leave them out.

| Environment variable | Value |
|---|---|
| `NODE_VERSION` | `24`. Without it Render reads `engines` in `package.json`, which has no upper limit and so means [the newest Node](https://render.com/docs/node-version) |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | The **pooled** address, with `sslmode=require` |
| `GENIE_STATE_KEY` | A new key, not the one of your computer: [how to make it](SETUP.md#4-write-env) |
| `AI_PROVIDER`, `GROQ_API_KEY`, `GROQ_MODEL` | `groq`, your key, `openai/gpt-oss-120b`. Leave all three out to run without a model |
| `AI_DAILY_CALLS` | `90` with a free Groq account, which allows 100 requests a day |

Everything else can be left out. Render sets `PORT`, `RENDER` and `RENDER_GIT_COMMIT` itself. [All settings](SETUP.md#environment-variables).

**Another address than ours.** `server/mcp/http.ts` names Nivaala's own address as the one browser origin that may call `/mcp`. MCP clients outside a browser send no origin and are not affected, and the website does not call `/mcp` itself. If a page in a browser has to, put its origin into `MCP_BROWSER_ORIGINS`.

## 3. Verify

| Check | Expected |
|---|---|
| `/health` | 200 and `{"status":"ok"}`. The header `X-Release-Commit` names the commit that runs. It does not touch the database |
| `/ready` | 200 and `{"status":"ready"}`. 503 means: no database, or a migration is missing |
| `/` | The website. A 404 there with a good `/health` means that the build made no pages, and the log says `site_missing` |
| The MCP smoke test below | Ends with `Confirmed standard INR 272 and staged INR 3430 simulated checkout.` |

```bash
node scripts/smoke-mcp.mjs https://YOUR-SERVICE.onrender.com COMMIT
```

It calls no model, makes evaluation users, and places and cancels two simulated orders. `COMMIT` is the full SHA and may be left out. Then by hand: a guest, one order with a preview, one message to Genie. The full list is in [RELEASE](RELEASE.md#smoke-tests-on-the-public-address).

Use `/health` and not `/ready` as Render's health check. Otherwise a short break of the database would restart the app.

## Later releases: migrate, then deploy

The new code reads the columns of its newest migration, and `/ready` stays 503 without them. The old code runs with the new columns. So the order is always:

1. Pull request, all checks green.
2. A backup, or a branch of the database in Neon.
3. `npm run db:migrate` against production, twice. The second run must change nothing. For a busy site set `PGOPTIONS='-c lock_timeout=5000'`, so that it gives up instead of blocking.
4. Merge. Render builds `main` and deploys it. The old version answers until the new one passes its health check. If it does not pass within 15 minutes, Render keeps the old one ([health checks](https://render.com/docs/health-checks)).
5. Wait until `/health` names the new commit and `/ready` says `ready`, then verify as above.
6. Tag the commit.

The commands that were used for Release 2: [exact commands](RELEASE.md#the-baseline-release-exact-commands), [what came out](RELEASE.md#release-2-as-it-went-27-december).

## Going back

1. In Render open the deploys of the service and choose **Rollback** on the last good one. It reuses the old build **and the environment variables of that deploy**.
2. Leave the migrations in place. The code of Release 1 was tried on a copy of the migrated database and works. A backup is only for damaged data, because it loses everything written since.
3. Check `/health` for the commit, `/ready`, and one order.
4. A rollback switches automatic deploys off. Switch them on again in **Settings** before the next merge.

On the Hobby plan Render keeps the last five builds besides the live one, and the build of a free service expires seven days after it was made ([rollbacks](https://render.com/docs/rollbacks)). After that use **Manual Deploy** with the old commit, which builds it again with the present settings. That switches automatic deploys off too.

## What the free plan does

- **It sleeps.** After 15 minutes without a request Render stops the service. The next request starts it, which [Render](https://render.com/docs/free) puts at about one minute. We measured up to 30 seconds, sometimes with one 502 before. Open `/health` shortly before a demonstration. A paid instance does not sleep.
- **Hours.** 750 free hours a month for a workspace, enough for one service that never sleeps.
- **Neon sleeps too.** The first request with data can take a little longer.
- **The model.** The free Groq account allows 100 requests a day. When they are used up, Genie goes on by rules and says so.
- **Weather.** Open-Meteo counts requests by address, and a host such as Render shares its addresses. In production no city had a report on 27 December, see [WEATHER](WEATHER.md#in-production-27-december-2026). Suggestions then follow the time of day.
- **One process.** Limits for each minute and weather reports are kept in memory. Several instances would count separately.

## Changes of documents only

Every push to the linked branch deploys, a change of a README included. Render has two ways to prevent that.

**A phrase in the commit message.** With `[skip render]` or `[render skip]` in it the push starts no automatic deploy. `deploy` or `cd` may stand in place of `render`. The skipped deploy is listed under **Events** ([deploys](https://render.com/docs/deploys#skipping-an-auto-deploy)).

A pull request merged on GitHub pushes the **merge commit**, so its message has to carry the phrase. A phrase in the commits of the branch is not enough to rely on. Render's page on previews says that the title of a pull request can become part of that message, and that `[skip render]` in the title then skips the deploy at the merge ([service previews](https://render.com/docs/service-previews)). Writing it into the subject is the sure way:

```bash
gh pr merge NUMBER --merge --match-head-commit SHA --subject "[skip render] Merge pull request #NUMBER: documents"
```

Afterwards look at **Events**, and at `/health`, which must still name the old commit. Use the phrase only when no file of the application changed. The next ordinary merge deploys everything, the documents included.

**Build filters.** In **Settings**, **Build Filters**, paths can be ignored, for example `docs/**` and `**/*.md`. A push that changes only ignored files starts no automatic deploy, and no phrase is needed ([build filters](https://render.com/docs/monorepo-support#setting-build-filters)). A manual deploy is not affected.

Do not use `[skip ci]` for this. It is a phrase of GitHub, and it leaves out the checks.
