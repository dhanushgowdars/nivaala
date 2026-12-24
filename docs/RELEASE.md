# Release checklist (P7.4)

Prepared on 24 December 2026 by reading the code. Nothing here was run against Render or Neon. "Unknown" can only be seen in their dashboards. Every step in "Release" needs the developer's approval.

## Before the push

| Item | State | What to do |
|---|---|---|
| Real-model check | 1 of 13 cases executed | Finish [P7.3D](EVALUATION.md#plan-for-a-check-with-the-real-model-p73d), or accept the release without it |
| Migrations | Neon had 0000–0005 at the last release. Only 0006 is new. It creates `access_tokens` and `order_limits` with one index and changes no existing table | Run it before the new code. The new code needs both tables, the old code ignores them |
| Build command on Render | Current value unknown. `npm run build` is now `tsc && vite build web`. TypeScript was a development package before, Vite and React are too now | Set `npm ci --include=dev && npm run build`. No file in the repository has to change |
| Start command | `npm start` | Check that it is set |
| Node | `engines` allows 22.13 and later. Everything was tested on 24 | Set `NODE_VERSION=24` |
| Website files | Built into `dist/web`. If they are missing, the API starts and every page answers 404, while `/health` still says ok | Open `/` after the deploy, not only `/health` |
| CI | The `browser` job has never run on GitHub | Push the branch first, not `main`, and wait for all three jobs. That does not deploy |
| Server-side address check | The website warns when an address names another city. The API stores what it is sent. Delivery is simulated and an order uses the city of the profile | Fix in P10, or accept |
| `POST /api/eval/token` | Open to everybody, no limit. Every call adds a user, a profile and a token. Tokens end, the rows stay | **Decide before the release.** It has to stay open for the evaluators. Suggested: a limit per minute for the whole service, like the 60 of guest visits |
| Database growth | Nothing deletes expired evaluation users, guests, sessions or their conversations | Suggested: a script that removes users without an email whose tokens and sessions have all expired and who have no orders. Run by hand, with a count first |

## Settings on Render

| Name | Value |
|---|---|
| `DATABASE_URL` | Neon, pooled. Never the direct URL |
| `AI_PROVIDER`, `GROQ_API_KEY`, `GROQ_MODEL` | `groq`, the key, `openai/gpt-oss-120b` |
| `AI_FALLBACK` | Empty |
| `AI_DAILY_CALLS` | `90`, because Groq allows 100 a day. The default of 500 would run into Groq's own limit |
| `GENIE_STATE_KEY` | Keep the present one. Another one cancels open previews |
| `NODE_ENV` | `production`. With it, a plain `npm ci` leaves out the build tools, hence `--include=dev` |

Render sets `PORT`, `RENDER` and `RENDER_GIT_COMMIT` itself. The direct Neon URL for migrations stays on the developer's computer.

## Release, in this order

1. Note the live commit from `X-Release-Commit` on `/health` (expected `b216713`) and the row counts on Neon.
2. Back up: a Neon branch from now, and a `pg_dump -Fc` over the direct URL. Restore the dump into a local database and compare the counts.
3. Run `npm run db:migrate` with `DIRECT_DATABASE_URL`. Run it again, it must change nothing. Check for 7 migrations, unchanged counts, and that the live site still works on the old code.
4. Set the build command and `NODE_VERSION`.
5. Merge into `main` and push without force. This deploys.
6. Wait until `/health` names the new commit and `/ready` says `ready`.

## Smoke tests on the public address

- [ ] `/`, `/explore`, a dish page reloaded, `/genie`, and an unknown `/api` path that answers with JSON.
- [ ] Guest visit, sign up, sign out, sign in. The cookie is `Secure`.
- [ ] Order by hand below ₹2,000 and one above it with the second approval. Follow it live, cancel it.
- [ ] `node scripts/smoke-mcp.mjs https://nivaala-ojmd.onrender.com <commit>`. Calls no model.
- [ ] MCP: 401 without a token, 403 from a foreign origin, a token of `/connect` works in a client other than ours. The permitted origin is written in `server/mcp/http.ts`, so another domain needs a change there.
- [ ] Genie, 3 to 5 messages: a search, an allergy, a preview without a yes. Events must arrive one by one through Render's proxy.
- [ ] `scripts/smoke-genie.mjs` costs 15 to 25 requests. Only with enough quota.
- [ ] `/health` after 20 minutes without visitors. Write down how long the first page takes.

## Known limits of the free plans

- Render stops an idle service, so the first visitor waits. `/health` does not touch the database, and Neon wakes up separately.
- 100 model requests a day are about 75 orders with Genie. At the limit Genie says so and the site keeps working.

## Going back

1. In Render, redeploy the noted commit and set the old build command again.
2. Leave migration 0006 in place. The old code does not read its tables, and removing them would delete stated limits and personal tokens.
3. Use the backup only if data was damaged. It loses everything written since.

Not tested: the old release reading a conversation that the new one has written. After going back, start a new conversation. Carts and orders keep their format.
