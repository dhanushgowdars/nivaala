# Release checklist (P7.4)

Prepared on 24 December 2026. The migration and the build were rehearsed on this computer (P7.4A). Nothing here was run against Render or Neon. "Unknown" can only be seen in their dashboards. Every step in "Release" needs the developer's approval.

## Before the push

| Item | State | What to do |
|---|---|---|
| Real-model check | 1 of 13 cases executed | Finish [P7.3D](EVALUATION.md#plan-for-a-check-with-the-real-model-p73d), or accept the release without it |
| Migrations | Neon had 0000–0005 at the last release. New: 0006 creates `access_tokens` and `order_limits`. 0007 adds `users.evaluation_until` and `profiles.address_confirmed`, both empty, with one index and one constraint. 0008 creates `preference_memory`, empty | Run all three before the new code. The old code ignores them. The new code answers 503 on `/ready` without them |
| Build command on Render | Current value unknown. `npm run build` is now `tsc && vite build web` | Set `npm ci --include=dev && npm run build`. Rehearsed in an empty folder with `NODE_ENV=production` |
| Start command | `npm start` | Check that it is set |
| Node | `engines` allows 22.13 and later. Everything was tested on 24 | Set `NODE_VERSION=24` |
| Website files | Built into `dist/web`. If they are missing, the API starts, every page answers 404 and `/health` still says ok. The log then says `site_missing` | Open `/` after the deploy, not only `/health` |
| CI | The `browser` job has never run on GitHub | Push the branch first, not `main`, and wait for all three jobs. That does not deploy |
| Address and city | Checked on the server since P7.4A, by names in the text only. It is not address verification | Nothing. Customers with such an old address are asked at checkout |
| `POST /api/eval/token` | Open, with limits since P7.4A: 120 a minute for one client, 300 for all, 5,000 users in 24 hours | Look for `evaluation_limited` in the log after the evaluation starts. Raise a limit by a setting if real evaluators meet it |
| Database growth | Evaluation users can be removed by hand 7 days after their token ended. Guests, their expired sessions, and evaluation users from before 0007 stay | Nothing before the release. First `npm run db:cleanup` 8 days after it, see below |

## Settings on Render

| Name | Value |
|---|---|
| `DATABASE_URL` | Neon, pooled. Never the direct URL |
| `AI_PROVIDER`, `GROQ_API_KEY`, `GROQ_MODEL` | `groq`, the key, `openai/gpt-oss-120b` |
| `AI_FALLBACK` | Empty |
| `AI_DAILY_CALLS` | `90`, because Groq allows 100 a day. The default of 500 would run into Groq's own limit |
| `EVAL_TOKENS_PER_MINUTE`, `EVAL_TOKENS_PER_MINUTE_TOTAL`, `EVAL_USERS_PER_DAY` | Leave out. Only to change a limit |
| `GENIE_STATE_KEY` | Keep the present one. Another one cancels open previews |
| `NODE_ENV` | `production`. With it, a plain `npm ci` leaves out the build tools, hence `--include=dev` |

Render sets `PORT`, `RENDER` and `RENDER_GIT_COMMIT` itself. The direct Neon URL for migrations stays on the developer's computer.

## Release, in this order

1. Note the live commit from `X-Release-Commit` on `/health` (expected `b216713`) and the row counts on Neon.
2. Back up: a Neon branch from now, and a `pg_dump -Fc` over the direct URL. Restore the dump into a local database and compare the counts.
3. Run `npm run db:migrate` with `DIRECT_DATABASE_URL` and `PGOPTIONS=-c lock_timeout=5000`, so it gives up instead of blocking the shop. If it fails, nothing was applied: read the message, then run it again. Run it a second time, it must change nothing. Check for 9 migrations, unchanged counts, and that the live site still works on the old code. Neon has not been tried with `PGOPTIONS`; if it refuses it, leave it out and choose a quiet moment.
4. Set the build command and `NODE_VERSION`.
5. Merge into `main` and push without force. This deploys.
6. Wait until `/health` names the new commit and `/ready` says `ready`.

## Rehearsed on this computer (P7.4A)

On disposable databases, with the deployed release `b216713` built from Git and the new build on the same data:

- 0006 and 0007 took 0.7 s with 120 kitchens and 3,000 dishes. Every row of the 13 old tables was identical afterwards. A second run changed nothing.
- The old release kept working during and after the migration, and after going back. It also continued a conversation written by the new one.
- The new code before the migration: `/health` 200, `/ready` 503.
- 0008 was rehearsed from 0007 on an empty local database: `/ready` failed before it and passed after it. It was not timed with the full catalogue or tried on a copy of Neon.
- A failure inside 0007 rolled 0006 back with it. After removing the cause, the same command finished.
- A lock held by someone else: with `lock_timeout` the migration gave up, and a later run worked.
- The backup restored with identical rows. A clean installation has the same schema.
- `npm ci --include=dev && npm run build` in an empty folder: the pages, their files, MCP access, and ordering by hand without any model worked. No private value was in the 108 website files. A missing or unreachable database gives `/ready` 503, a malformed `DATABASE_URL` or `PORT` stops the start. A malformed `DATABASE_URL` used to be printed in the log with its password, which `b216713` still does. Corrected.

## Smoke tests on the public address

- [ ] `/`, `/explore`, a dish page reloaded, `/genie`, and an unknown `/api` path that answers with JSON.
- [ ] Guest visit, sign up, sign out, sign in. The cookie is `Secure`.
- [ ] Order by hand below ₹2,000 and one above it with the second approval. Follow it live, cancel it.
- [ ] `node scripts/smoke-mcp.mjs https://nivaala-ojmd.onrender.com <commit>`. Calls no model.
- [ ] `POST /api/eval/token` answers 200 with only `token`. An address that names another city is asked about at sign-up.
- [ ] MCP: 401 without a token, 403 from a foreign origin, a token of `/connect` works in a client other than ours. The permitted origin is written in `server/mcp/http.ts`, so another domain needs a change there.
- [ ] Genie, 3 to 5 messages: a search, an allergy, a preview without a yes. Events must arrive one by one through Render's proxy.
- [ ] `scripts/smoke-genie.mjs` costs 15 to 25 requests. Only with enough quota.
- [ ] `/health` after 20 minutes without visitors. Write down how long the first page takes.

## Known limits of the free plans

- Render stops an idle service, so the first visitor waits. `/health` does not touch the database, and Neon wakes up separately.
- 100 model requests a day are about 75 orders with Genie. At the limit Genie says so and the site keeps working.

## Going back

1. In Render, redeploy the noted commit and set the old build command again.
2. Leave migrations 0006, 0007 and 0008 in place. The old code ignores them, and removing them would delete stated limits, personal tokens and confirmations.
3. Use the backup only if data was damaged. It loses everything written since.

The old release has no limit on `POST /api/eval/token` and does not mark its users, so users it makes are never cleaned up.

## Removing old evaluation users

By hand, against Neon only with the developer's approval and after a backup:

1. `npm run db:cleanup` counts and changes nothing. It says whether the database is local or remote.
2. `npm run db:cleanup -- --delete --expect <count>` removes them, only if the count is still the same. What it may remove is in [ARCHITECTURE](../ARCHITECTURE.md#implemented-identity-boundary).

## Continuing the real-model check (P7.3D)

The tested state is the local tag `p7.3d-frozen` (`3fb89ef`). A separate worktree beside the project holds it with its own packages, build, database and port, so work here does not touch it. It checks commit, build, runner and dataset before it starts. It goes on with A2, needs 65 free requests and the developer's approval, and keeps the count of requests already used.
