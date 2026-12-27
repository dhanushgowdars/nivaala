# Release checklist (REL-1, formerly P7.4)

**Live now: Release 2**, `38a2462`, tag `release-2`, since 27 December 2026, 18:20 IST: [how it went](#release-2-as-it-went-27-december), [the way back](#going-back-from-release-2). To deploy a copy of your own read [DEPLOYMENT](DEPLOYMENT.md). What follows is the history, in the order it was written, beginning with Release 1.

For the branch **`p8-integration`**, not the older `p7-web`, which is contained in it. Rewritten on 25 December 2026. Rehearsed on this computer only. Done since: pull request and CI on GitHub, the backup of Neon and the three migrations. **Release 1 was merged at 14:41 IST and live at 14:45 IST.** "Unknown" can only be seen in their dashboards. Every step in "Release" needs the developer's approval.

## Before the push

| Item | State | What to do |
|---|---|---|
| Candidate | Released as `5afe9b9`, tag `release-1` | Nothing |
| Real model | R1: 8 of 10, R1b: 4 of 4, R1c: not passed, and after its correction **R1d: passed** ([result](EVALUATION.md#the-choice-stays-open-gate-r1d-25-december)) | Nothing |
| `main` | At `b216713` and an ancestor of the branch, so there is nothing to resolve. Not protected | Merge only through the pull request |
| CI | [Pull request 1](https://github.com/dhanushgowdars/nivaala/pull/1): all six checks green at `9589072`, and all three jobs on `main` | Nothing |
| Does the branch deploy? | No. Checked by the developer on 25 December: Render deploys `main` only, pull request previews are off, and it waits for the CI checks | Nothing |
| Migrations | **Done on 25 December.** Neon has 0000–0008. 0006 created `access_tokens` and `order_limits`, 0007 added `users.evaluation_until` and `profiles.address_confirmed`, 0008 created `preference_memory` | Nothing |
| Build command | Not visible from this computer. The deployed release has its pages, so it builds the website | Nothing |
| Start command | | `npm start` |
| Node | `engines` allows 22.13 and later, all tests ran on 24 | `NODE_VERSION=24` |
| Website files | Built into `dist/web`. Without them every page is 404 while `/health` says ok, and the log says `site_missing` | Open `/` after the deploy |
| Private files | None in the branch or its history: names, key patterns and the real values of `.env` were searched | Repeat the search below if anything is committed |
| Evaluation tokens | 120 a minute for one client, 300 for all, 5,000 users in 24 hours | Look for `evaluation_limited` in the log |
| Database growth | Evaluation users can be removed by hand 7 days after their token ended | First `npm run db:cleanup` 8 days after the release |

## Settings on Render

| Name | Value |
|---|---|
| `DATABASE_URL` | Neon, pooled. Never the direct URL |
| `AI_PROVIDER`, `GROQ_API_KEY`, `GROQ_MODEL` | `groq`, the present key, `openai/gpt-oss-120b`, set explicitly |
| `AI_FALLBACK` | Empty |
| `AI_TURN_CALLS` | Blank: at most 9 requests for one message, retries included. Lower it for a check with a fixed number of requests |
| `AI_DAILY_CALLS` | `90`, because Groq allows 100 a day. The default of 500 would run into Groq's own limit |
| `AI_PERSON_DAILY_CALLS`, `AI_EVALUATION_CALLS` | Leave out: 30 calls for one person and 18 left for evaluation users, of 90 (8E.3A) |
| `MCP_BROWSER_ORIGINS` | Leave out, unless a browser client such as the MCP Inspector in direct mode has to connect |
| `EVAL_TOKENS_PER_MINUTE`, `EVAL_TOKENS_PER_MINUTE_TOTAL`, `EVAL_USERS_PER_DAY` | Leave out. Only to change a limit |
| `GENIE_STATE_KEY` | Keep the present one. Another one cancels open previews |
| `NODE_ENV` | `production`. With it, a plain `npm ci` leaves out the build tools, hence `--include=dev` |

Render sets `PORT`, `RENDER` and `RENDER_GIT_COMMIT` itself. The direct Neon URL for migrations stays on the developer's computer.

## Release, in this order

Git Bash, in the project folder. Each numbered step waits for approval.

**1. Look, change nothing.**

```bash
git status --short                      # must be empty
git fetch origin --prune --tags
git log --oneline origin/main -1        # expected b216713
git merge-base --is-ancestor origin/main p8-integration && echo ok
git log --oneline origin/main..p8-integration
git diff --stat origin/main...p8-integration
git ls-files | grep -iE '\.env|\.neon|\.local|dump|\.log$|BRIEF|MASTER|^data/'   # only .env.example
```

**2. Push the branch and open the pull request.** This does not deploy, see the table above. The text is in `.local/r1/pr-body.md`.

```bash
git push -u origin p8-integration
gh pr create --base main --head p8-integration --title "Release 1: Nivaala website, Genie and guardrails" --body-file .local/r1/pr-body.md
gh pr checks --watch                    # test, postgres and browser, all green
gh pr diff --name-only                  # read it, then the diff on GitHub
```

**3. Neon: backup, then migrations.** `.env` holds the direct URL of the branch `production` as `DATABASE_URL_UNPOOLED`. `DIRECT_DATABASE_URL` would win if set, so it is cleared. No URL is typed or printed.

**Backup: done on 25 December, 12:40 IST.** The live release was `b216713`.

| Checked | Result |
|---|---|
| Source | Neon PostgreSQL 17.12, one read-only transaction with a verified certificate |
| Dump | 124,560 bytes, 14 tables, SHA-256 starts with `bb3be575504fc17f` |
| Restored on this computer | All 14 tables identical row for row: 120 restaurants, 3,000 dishes, 276 users, 276 profiles, 61 carts, 56 orders, 56 order items, 12 conversations, 46 turns, 275 evaluation tokens, 1 cart item, 1 approval, 0 sessions, 6 migrations |
| Structure | 92 columns, 28 indexes and the sequence identical. 44 constraints, two of them printed with other brackets and the same meaning |
| Migrations on a copy of it | 0006 to 0008 in 1.7 s, 9 rows, a second run changed nothing, every old row identical |

To restore it outside Neon, the setting `pg_attver` must be left out: `node .local/neon/verify.mjs` shows how. If orders come in before the migration and matter, make a new backup first.

**Before the migration:**

1. Done: the Neon branch `before-release-1`, made by the developer, with the state of 12:45 IST and no end.
2. The DNS server of this computer refuses the Neon address, so the migration cannot connect. Done: DNS set to 1.1.1.1, 8.8.8.8, 2606:4700:4700::1111 and 2001:4860:4860::8888. Without the IPv6 addresses Windows may go on asking the provider. This must print `ok`:

```bash
node --env-file=.env -e 'require("dns").lookup(new URL(process.env.DATABASE_URL_UNPOOLED).hostname, e => console.log(e ? e.code : "ok"))'
```

**The migration, with approval:**

```bash
unset DIRECT_DATABASE_URL
git status --short && git log --oneline -1                 # clean, the approved commit
PGOPTIONS="-c lock_timeout=5000" npm run db:migrate         # applies 0006, 0007 and 0008
PGOPTIONS="-c lock_timeout=5000" npm run db:migrate         # a second time: no change
```

It gives up instead of blocking the shop. If it fails, nothing was applied: read the message and run it again. If Neon refuses `PGOPTIONS`, leave it out and choose a quiet moment. Afterwards: 9 rows in `drizzle.__drizzle_migrations`, no fewer rows than above in any table, and the live site still works on the old code.

**Migration: done on 25 December, 13:06 IST**, from `62ed6c5` with all six CI checks green.

| Checked | Result |
|---|---|
| Before | The server names the branch `production`. All 14 tables identical to the backup, 6 migrations, nothing else running |
| Migration | 3.6 s, 9 migrations, each with the hash of its file |
| Old data | Every row of the 13 old tables identical to the backup in every old column. Three new tables, all empty |
| Second run | Changed nothing |
| Schema | 110 columns, 34 indexes, 54 constraints and 2 types, the same as in the tested copy. All constraints validated, all indexes valid |
| Live old release `b216713` | `/health` and `/ready` 200, catalogue, MCP with 401, search, menu, cart, budget limit and preview. The first try met the waking instance (502, then 22 s) |

The live check made one evaluation guest with an empty cart and one preview. No order and no request to Groq.

**4. Render:** the settings below, the build and start command, `NODE_VERSION`. Note the old values first. Saving may start a build of the old commit; the old code builds with the new command too.

**5. Merge. This deploys.** A merge commit keeps every commit and both tags valid. Never squash or rebase, never force.

```bash
gh pr merge --merge --match-head-commit "$(git rev-parse p8-integration)"
git fetch origin && git diff --stat origin/main p8-integration    # must be empty
```

**6. Wait** until `/health` names the merge commit and `/ready` says `ready`. Then the smoke tests.

**7. Tag, only after they passed.** Keep all branches.

```bash
git tag -a release-1 origin/main -m "Release 1, verified in production"
git push origin release-1 p7.3d-frozen p7.4a-release
```

## Old start-up log and credentials

- **The fault:** `b216713` and every release before it print the whole `DATABASE_URL`, password included, when it is malformed at the start. Reproduced here: the old check throws the value with the error. The new build stops without printing it, checked again in the build rehearsal. A well-formed URL was never printed, by either.
- **To look at, by the developer, in Render's log:** search for `Invalid URL`, `ERR_INVALID_URL`, `input:` and `postgres`. Render keeps logs for a limited time, so an empty result proves little about older starts. Nothing in Git holds a real value.
- **Only if a value is found:** reset the password of the database role in Neon, put the new pooled URL into Render and the new direct URL into the local `.env`, restart, check `/ready`. Rotate any other key that was visible. `GENIE_STATE_KEY` only if it was itself exposed, because a new one cancels open previews.
- If it cannot be ruled out, a new Neon password is cheap and the safer choice.
- The state of this task is not kept in this public repository. The real values of `.env` were searched in the whole public history, the pull request and the CI logs: none found. Render's log can only be read by the developer.
- To rotate: the steps [below](#rotating-the-database-password).

## Rotating the database password

By the developer, by hand. Nobody else types, reads or sends the password. The app cannot open new connections from step 3 until step 5 is live, a few minutes, so do it when nobody is testing, and never between the migrations and the merge.

1. In the project folder: `node .local/stage-a/rotation.mjs before`. It keeps the old URL in a file that Git ignores, only to prove later that it is refused.
2. Open Render, the web service, **Environment**, and have `DATABASE_URL` ready to edit.
3. Neon console, the project, branch `production`, **Roles & Databases**, the role of the app, **Reset password**. Copy the new password from there only.
4. Neon, **Connect**, branch `production`: the string **with** pooling is `DATABASE_URL`, the one **without** is `DATABASE_URL_UNPOOLED`. Put both into the local `.env`.
5. Put the pooled string into `DATABASE_URL` in Render and choose **Save and deploy**. This starts the build that is live now, with the new value. "Save only" would leave the site on the old password.
6. Open `https://nivaala-ojmd.onrender.com/ready`: 200. Then sign in once and open the orders.
7. `node .local/stage-a/rotation.mjs after`: both new URLs are accepted, the old password is refused, and the kept file is deleted. It prints no address and no password.
8. Neon says that a reset stops new logins only. In **Compute** of the branch, restart the compute once, so that connections opened with the old password end. Look at `/ready` again.
9. The branch `before-release-1` keeps its own copy of the role with the old password. Reset it there too. This changes no row. Put that password nowhere.
10. `GENIE_STATE_KEY` and `GROQ_API_KEY` stay as they are, unless Render's log showed them.

**If `/ready` answers 503 after step 5:** the string in Render is wrong, usually the one without pooling or with a space. Copy it again from Neon and save again. The old password cannot be brought back. A new reset is always possible.

Sources: Neon on [passwords after a leak](https://neon.com/faqs/rotate-database-password-after-leak) and [after a breach](https://neon.com/faqs/rotate-database-credentials-after-breach) (branches keep the old password, open connections stay), Render on [environment variables](https://render.com/docs/configure-environment-variables). The names of buttons can have changed. Not tried: only the checker was run, with the password unchanged, and it said so.

## Rehearsed on 25 December (REL-1)

On disposable databases on D:, the deployed release `b216713` built from Git and the candidate, on the same data: 14 users, 16 orders of which 4 cancelled, filled carts, conversations, 120 kitchens, 3,000 dishes.

- 0006, 0007 and 0008 together took 1.0 s. Every row of the 13 old tables was identical afterwards. A second run changed nothing.
- The old release kept working during and after the migration, and after going back, also on conversations the new one had continued.
- The new code: `/ready` 503 before the migrations and also when they stop after 0007, 200 after 0008.
- Orders of the old release feed the preference memory. A reset clears it, and the history stays.
- The backup restored with identical rows. A failure inside 0007 rolled 0006 back, and the same command finished once the cause was gone. With a held lock the migration gave up, and a later run worked. A clean installation has the same schema.
- `npm ci --include=dev && npm run build` with `NODE_ENV=production`: pages, files, MCP with 401, 403 and eight tools, ordering by hand without a model, no private value in the 108 website files, no password in the log.
- The build must not lie below a folder whose name starts with a dot: Express then refuses the pages. Render's folder has none.

## Earlier rehearsal (P7.4A)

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

Run on 25 December, 14:45 to 14:52 IST, on `5afe9b9`:

| Checked | Result |
|---|---|
| Website | Pages and files load, six dish pages also after a reload, an unknown `/api` path answers with JSON, no script error |
| Accounts | Guest visit, sign up that keeps it, sign out, wrong password refused, sign in. The cookie is `Secure` and `HttpOnly` |
| MCP | All eight tools with `smoke-mcp.mjs`, 401 without a token, 403 from a foreign origin, a personal key works and stops when removed |
| Orders | By hand below ₹2,000, and ₹2,288 only after a second yes. Over MCP ₹272 and ₹3,430. Old previews, a foreign person and too high a total are refused |
| Genie, real model | Veg biryani under ₹150 without meat or peanut, a vague yes changed nothing, "A" added nothing, a preview without an order, then one yes |
| Live tracking in Genie | Placed to delivered in 91 s, every step without a reload |
| Streaming | Tool steps arrive one by one through Render's proxy. The text comes after the model has finished |
| Production data | Every row of the backup is unchanged. New are 14 test users and 5 simulated orders, 4 of them cancelled. The first of these users is from the check after the migration |
| **Not passed** | A Hinglish search (limit of the provider), and one false "cheapest" in a reason. See [HANDOFF](HANDOFF.md#found-in-production-on-25-december) |

The list for every release. Ticked is what was done this time:

- [x] `/`, `/explore`, a dish page reloaded, `/genie`, and an unknown `/api` path that answers with JSON.
- [x] Guest visit, sign up, sign out, sign in. The cookie is `Secure`.
- [x] Order by hand below ₹2,000 and one above it with the second approval. Follow it live, cancel it.
- [x] `node scripts/smoke-mcp.mjs https://nivaala-ojmd.onrender.com <commit>`. Calls no model.
- [x] `POST /api/eval/token` answers 200 with only `token`. An address that names another city is asked about at sign-up.
- [ ] MCP: 401 without a token, 403 from a foreign origin, a token of `/connect` works in a client other than ours. The permitted origin is written in `server/mcp/http.ts`, so another domain needs a change there.
- [ ] Genie, 3 to 5 messages: a search, an allergy, a preview without a yes. Events must arrive one by one through Render's proxy.
- [ ] `scripts/smoke-genie.mjs` costs 15 to 25 requests. Only with enough quota.
- [ ] Off-topic question, a Hinglish search, the preference memory on the profile page switched off and on.
- [ ] Live tracking inside Genie: status changes arrive one by one, also after the phone was locked for a moment.
- [ ] Voice and layout on real phones, see [the list](HANDOFF.md#voice-checks-by-hand).
- [ ] `/health` after 20 minutes without visitors. Write down how long the first page takes.

<a id="the-next-release-migrations-0009-to-0012"></a>
## The next release: migrations 0009 to 0015

**Applied to production on 27 December at 18:10 IST**, [result](#release-2-as-it-went-27-december). The notes below were written before that. Rehearsed the same morning on copies: Neon was read in one READ ONLY transaction at 08:21 IST and dumped from the same snapshot. The restored copy has the same rows in all 16 tables (62 orders, 292 people), columns, indexes and migrations. Two CHECK texts differ by brackets only, because PostgreSQL 18 writes them differently. The dump lies outside Git.

| Checked on the copies | Result |
|---|---|
| Starting point | 0000 to 0008, each with the hash of our file |
| 0009 to 0015 in one run | Under a second. Every old row is the same in every old column |
| A second run | Changes nothing |
| Schema | The same as that of a new, empty installation |
| Lock held on `orders`, or a failure inside 0013 | All seven are taken back, 0008 stays, and the same command works afterwards |
| 0013 | No order breaks the new index. Production has no groups, so its step that empties a group's cart meets no row there |
| Release 1 (`5afe9b9`) while the migrations ran | 28 requests, none failed, the slowest 205 ms. An order approved before was placed after |
| New build before the migrations | `/health` 200, `/ready` 503, as intended |
| New build after them | All 292 people see the same profile, cart, orders and limits. A cart order, a plan of two kitchens and a group order were placed |
| **Going back:** Release 1 on what the new build wrote | Reads all orders, orders once when pressed four times, cancels, signs up, issues tokens. No error in its log |
| Forward again | Works on what Release 1 wrote meanwhile |

So the way back is the old code, and the migrations stay. Not covered: Neon's own speed and network. For a real release use `PGOPTIONS='-c lock_timeout=5000'`, so that it gives up instead of blocking the site.

`0009_display_name.sql` adds the nullable `profiles.name` with a length check. Apply it before the code, like 0006 to 0008, because `/ready` needs the column. It changes no row, and the code of Release 1 ignores it. Applied on this computer to a database at 0008. Rehearsed on a copy of production on 27 December, **not applied to Neon**.

`0010_group_orders.sql` adds three tables and the nullable `carts.group_id` and `orders.group_id`, both unique. It changes no row. Apply both before the code, because the new code reads these columns in every cart: without them the cart fails and `/ready` answers 503. On this computer a database at 0008 with a cart and an order took both, kept its rows, and still accepted what Release 1 writes. Rehearsed on a copy of production on 27 December, **not applied to Neon**.

`0011_group_planning.sql` adds the nullable `group_orders.plan` and `group_people.heat`, `appetite`, `proposal` and `ready`, and one check. It changes no row and needs 0010. Apply it before the code as well, because `/ready` needs the columns. Rehearsed on this computer on a database at 0010 that held a group: the rows stayed, and an insert of the code before it still works. **Not applied to Neon**.

Going back to the old code is safe for the data, but a cart that holds a group is then an ordinary cart, checked for the host alone. Before going back, empty such carts: `delete from cart_items where user_id in (select user_id from carts where group_id is not null)`, then `update carts set group_id = null, version = version + 1 where group_id is not null`.

`0012_order_receipt.sql` adds the nullable `orders.receipt`. It changes no row. Apply it before the code, because `/ready` needs the column and checkout writes it. Code from before ignores it. Rehearsed on a copy of production on 27 December, **not** applied to Neon.

`0013_plan_orders.sql` (9B) adds the tables `meal_plans`, `meal_plan_parts` and `source_approvals`, and `orders.source`, `orders.plan_part_id` and `group_orders.authorized_paise`. **Not purely additive:** the unique `(user_id, version)` of orders is replaced by the same rule for cart orders only, and a group that waits in a host's cart is taken out of that cart. The group keeps its food and stays locked. Needs 0012. Rehearsed on local databases, on 26 December also on the review database with its orders and group. Rehearsed on a copy of production on 27 December. **Not applied to Neon**.

Going back after 0013: the code of Release 1 still writes valid orders, because `orders.source` is `cart` by default. Plans, their pages and the messages of groups are then not shown, and their orders stay in the order list. Tried on 27 December on a copy of production.

`0014_group_messages.sql` (9B) adds the table `group_messages` and changes nothing else. Apply it before the code, because `/ready` asks for it. **Not applied to Neon**.

`0015_shared_and_combined.sql` (9D) adds `profiles.budget_from`, `source_approvals.plan_id`, `group_items.split`, `group_orders.settle` and `group_orders.settle_parts`, with checks. It changes no row: older limits have no known origin, older shared food stays divided equally among everybody. Apply it before the code, because `/ready` asks for the columns. The code before it runs on it. **Not applied to Neon**.

**Order for the release: 0009, 0010, 0011, 0012, 0013, 0014, 0015, then the code.** One run of the migrator applies all seven in that order.

## Release 2, as it went (27 December)

**Live since 18:20 IST: `38a2462`, tag `release-2`**, the merge of the approved candidate `0346f20` without any difference in content. Numbers: [evidence](evidence/stage-f-release-2.json).

| Step | Result |
|---|---|
| CI | `0346f20`: green twice, on the push and on [pull request 2](https://github.com/dhanushgowdars/nivaala/pull/2). `38a2462` on `main`: green |
| Backup, 18:05 | Dump outside Git, restored on this computer: 17 tables row for row the same. Two CHECK texts differ by brackets only |
| Rehearsal on that copy | 0009 to 0015 applied, no old row changed, a second run changed nothing |
| Before the migrations | Production was still exactly the backup: tables, columns, indexes, constraints, no open transaction |
| Migrations, 18:10 | 16 of 16, each with the hash of its file. No old row changed, a second run changed nothing, the schema is that of the rehearsed copy. Release 1 stayed at 200 |
| Deployment | Merged 18:11, live 18:20. Every `/health` answer in between was 200 |
| `smoke-mcp.mjs` | Passed: eight tools, 401 without a token, ₹272 with one approval, ₹3,430 with two, changed cart and a foreign person refused |
| REST journey, no model | 12 of 12: accounts, isolation, diet, peanut and budget refused in the cart, old preview refused, one order for a repeated approval, second approval at ₹3,087, planner and two kitchens with one approval, group with a guest, memory, a personal key that stops when removed, 403 from a foreign origin, tracking from placed to delivered in 90 s |
| Chrome | 7 pages each at 1360 and 375 px, one of them an order by hand. No script error, no 5xx, nothing wider than the screen |
| Genuine model | 6 requests of 10 allowed, none failed. English, Hindi and Hinglish kept the peanut allergy. "Looks good" ordered nothing, "yes" ordered once |
| Streaming | Tool steps arrive one by one. The text still comes in one go after the model has finished, as in Release 1 |
| Old production data | After all of it, every row of the backup is unchanged. New are 20 test users and 11 simulated orders, among them one group and one plan |

**Seen, not blocking:** a question in Hindi letters was answered in Hinglish. The official 40, the safety sets and the browser suite were not repeated in production.

**Open, by the owner, before the final submission: change the database password once more**, with [these steps](#rotating-the-database-password). `DATABASE_URL_UNPOOLED` in the local `.env` has to be a whole address, not the password alone.

### Going back from Release 2

1. Render, the service, **Events**, the deploy of `5afe9b9` **made on 27 December**, **Rollback**. A rollback brings back the settings of that deploy too, so an older one carries a database password that is refused. After the next change of the password this deploy is too old as well: then use **Manual Deploy**, a specific commit, `5afe9b9`, which takes the present settings.
2. The migrations stay. The backup is only for damaged data and loses everything written since.
3. Check `/health` for the commit, `/ready` for 200, and place one order.
4. A rollback switches automatic deploys off. Switch them on again in **Settings** before the next merge.
5. A build of a free service expires seven days after it was made ([Render](https://render.com/docs/rollbacks), read on 27 December). The build of `5afe9b9` can be from 25 December, so do not count on the **Rollback** of step 1 after 1 January 2027. The **Manual Deploy** stays possible. That one switches automatic deploys off too.

Documents alone need no deployment: [how to merge them without one](DEPLOYMENT.md#changes-of-documents-only).

## The final release, exact commands

Written on 27 December after the [final evaluation](EVALUATION.md#final-evaluation-stage-e). **Run the same evening:** [what came out](#release-2-as-it-went-27-december). It is the [baseline release](#the-baseline-release-exact-commands) below with these differences. Every step waits for its own approval.

| Before it starts | State |
|---|---|
| E-01 corrected in [Stage E2](FINAL_ACCEPTANCE_REGISTER.md#the-corrections-of-stage-e2-27-december) | done, with tests and one request to the genuine model. The official 40 were not run again |
| E-02 | reduced to a small rest in the [final safety gate](FINAL_ACCEPTANCE_REGISTER.md#the-final-safety-gate-stage-e3-27-december). **Open:** the owner accepts that rest, and needless questions now and then |
| Owner's acceptance of the candidate | done for `8ffb6b8`, a new commit needs a short look |
| CI on the branch | was green for `8ffb6b8`: 640 server tests, 194 in Chrome. Has to be green for the commit that is released |
| Migrations 0009 to 0015 | applied at 18:10 IST |
| PostgreSQL 18 on 127.0.0.1:56990 for the backup | `.local/stage-e/pg`, running since Stage E. After a restart of the computer start it again: `& 'C:\Program Files\PostgreSQL\18\bin\postgres.exe' -D .local/stage-e/pg -p 56990 -h 127.0.0.1` |
| Requests to the model | 58 of 100 left at 16:14 IST, one comes back about every 14 minutes. Keep 10 for step 6 |

- **Step 1**, the password, can wait until after step 7. Not between 3 and 6.
- **Step 2:** title `Release 2: Genie, groups, plans and corrections`. The text in `.local/stage-c1/pr-body.md` still fits.
- **Steps 3 to 6** as written there: backup, migrations twice, merge with `--merge --match-head-commit`, smoke tests. The merge deploys.
- **Step 7:** the tag is `release-2`.
- **Step 8 is done** already, on this candidate. It is not run again.

Plan about 45 minutes. The last sensible start is 21:00 IST, because going back needs time too.

### If the site answers 502

Looked at from outside on 27 December: at 14:51 IST the first answer took 17.7 s and was 200, then `/health`, `/ready`, the pages and their files were all 200, on `5afe9b9`. At 15:15, after 20 minutes without a request of ours, it answered in 0.8 s. So the 502 the owner saw was **not reproduced, and its cause is not proven**. The likely one: the free instance sleeps after about 15 minutes and Render answers 502 while it wakes. That was measured on 22 December too, with the header `x-render-routing: no-deploy`. Only the owner can see Render's log.

1. Wait one minute and open `/health` again, up to three times. If it is 200, it was asleep. Nothing to do.
2. Still 502: Render, the service, **Events** and **Logs**. "Deploy failed", "Exited with status" or "Out of memory" is a real fault. Copy the lines, without addresses or passwords.
3. A start that fails names its setting: `DATABASE_URL`, `GENIE_STATE_KEY`, `GROQ_API_KEY`. Compare with [the settings](#settings-on-render).
4. `/health` 200 but `/ready` 503: the database is asleep, its password is wrong, or migrations are missing.
5. Running but stuck: **Manual Deploy**, **Restart service**. This starts the same build and deploys nothing new.
6. Do **not** redeploy the old version to cure a 502. The new release replaces it.
7. After the release: if the new build does not become healthy within 10 minutes, go back as in [Going back](#going-back): **Rollback** to `5afe9b9`. The migrations stay, tried on a copy.

**For the judges:** open the site a minute before showing it. A paid instance does not sleep, and a free monitor that opens `/health` every 10 minutes keeps it awake within the free hours. Both are the owner's decision.

## The baseline release, exact commands

Prepared on 27 December in Stage C1, and used for Release 2 with the differences above. PowerShell, in the project folder. Every step waits for its own approval, and a step that fails stops the release. Live now: `5afe9b9`, tag `release-1`, migrations 0000 to 0008. No new setting on Render, no new package.

**1. The password of the database.** [The steps](#rotating-the-database-password), by the developer. First, because everything after it then proves the new password, and because it must not fall between 4 and 5. It can also wait until after step 7.

**2. The pull request.** Does not deploy. It must be green at the commit that is approved.

```powershell
git status --short
gh pr create --base main --head p8e1-intelligence --title "Baseline: Genie, groups, plans and corrections" --body-file .local/stage-c1/pr-body.md
gh pr checks p8e1-intelligence --watch
$sha = git rev-parse origin/p8e1-intelligence; $sha
```

**3. A new backup.** In Neon the developer makes a branch of `production` named `before-baseline`, with data, without an end. Then on this computer, where a local PostgreSQL 18 on port 56990 must run (user `postgres`, trust, loopback only; it was stopped after Stage D, so make a new empty one with `initdb` first). It reads Neon in one READ ONLY transaction, restores the copy here and compares every row. All lines must say `identical`; only the texts of `constraints` differ by brackets, as on the morning of 27 December.

```powershell
node .local/stage-c1/backup.mjs
```

**4. The migrations 0009 to 0015.** Changes production. The live site keeps working on the old code. The second run must change nothing.

```powershell
Remove-Item Env:DIRECT_DATABASE_URL -ErrorAction SilentlyContinue
$env:PGOPTIONS = '-c lock_timeout=5000'
npm run db:migrate
npm run db:migrate
Remove-Item Env:PGOPTIONS
node .local/stage-c1/after.mjs
(Invoke-WebRequest -UseBasicParsing https://nivaala-ojmd.onrender.com/ready).StatusCode
```

`after.mjs` reads only. It wants 16 migrations, each with the hash of its file, and every row of the backup unchanged. Rehearsed on two copies of the morning's backup: it accepts the migrated copy and names rows that were changed on purpose. Rows of people who used the site since the backup are named as well, and that is no fault. If a migration fails, nothing of it was applied: read the message and run it again.

**5. The merge. This deploys**, after the checks on `main`. Never squash, rebase or force.

```powershell
gh pr merge p8e1-intelligence --merge --match-head-commit $sha
git fetch origin
git diff --stat origin/main $sha
$live = git rev-parse origin/main; $live
```

The third command must print nothing.

**6. Wait, then the smoke tests.** The first command must print the commit of `$live`, and the second 200. `smoke-mcp.mjs` calls no model.

```powershell
(Invoke-WebRequest -UseBasicParsing https://nivaala-ojmd.onrender.com/health).Headers['x-release-commit']
(Invoke-WebRequest -UseBasicParsing https://nivaala-ojmd.onrender.com/ready).StatusCode
node scripts/smoke-mcp.mjs https://nivaala-ojmd.onrender.com $live
```

Then [the list](#smoke-tests-on-the-public-address) by hand, with **at most 10 requests** to the model: a dish with an allergy, "put two of it in my cart", an exchange with a yes, a doubtful yes to a preview, one order. A minute between two messages, because Groq allows 8,000 tokens in a minute. Not `smoke-genie.mjs`, which costs 15 to 25.

**7. The tag, only after they passed.**

```powershell
git tag -a baseline-1 origin/main -m "Baseline, verified in production"
git push origin baseline-1
```

**8. The official 40, on the tagged code.** About 60 requests. The runner keeps a reserve and stops by itself. With the reserve of 30 it needs 90 of the 100 to be left at the start.

```powershell
$env:BENCH_DATABASE_URL = 'postgresql://postgres@127.0.0.1:56990/postgres'
npm run evaluate -- groq openai/gpt-oss-120b --intents all --label baseline-120b --max-calls 60 --reserve 30
```

**Going back.** On Render, the web service, **Events**, the deploy of `5afe9b9`, **Rollback**. The migrations stay, tried on a copy of production. If somebody made a group on the new site, first empty the carts that hold one, as in [the section above](#the-next-release-migrations-0009-to-0015). The free plan offers only the two deploys before the present one, so if later deploys have pushed it out, use **Manual Deploy**, a specific commit, `5afe9b9`. A rollback in the dashboard switches automatic deploys off, so switch them on again in **Settings** before the next merge ([Render](https://render.com/docs/rollbacks)). The backup is only for damaged data: it loses everything written since.

## State of 9C

- [x] No migration. The order above stays as it is.
- [x] Server suite on the final code: 724 passed, none failed, none skipped. Chrome: 165 of 165 in three parts, and the 2 with the model down.
- [x] Six cities: 16 features each, 96 of 96. [Matrix](FINAL_ACCEPTANCE_REGISTER.md#every-feature-in-every-city).
- [x] Safety violations in the language evaluation: 0 in 1,680 conversations on the final rules, after one correction.
- [ ] The owner's acceptance of 9C.
- [ ] Pilot with the genuine model, at most 20 requests. **Needs approval.** It should include sentences like T-01.
- [ ] **After the deployment:** people without a street in their profile are asked for one at their next order. Check once with a guest.
- [ ] After the deployment: place one order and read `/api/orders/:id` at once (T-21, two clocks).

## Release verification (prepared in 9A, not run)

After the feature freeze, once each, on the final commit. PowerShell, in the project folder. Database addresses are local and disposable. One browser run at a time.

| Check | Commands | Needs |
|---|---|---|
| Server suite | `npm run typecheck`, `npm run build`, then `$env:TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:56450/nivaala_test'` and `node --import tsx --test --test-concurrency=6 tests/*.test.mjs` | Local PostgreSQL, the official dataset in `data/`. Never plain `npm test` while a clone lies in `.local` |
| Chrome | `$env:E2E_DATABASE_URL='postgresql://postgres@127.0.0.1:56450/nivaala_e2e_c'` and `npm run test:e2e` | The build, an empty database |
| Firefox, then WebKit | As Chrome, with `$env:E2E_BROWSER='firefox'`, then `'webkit'` | `npx playwright install firefox webkit`. Present on this computer |
| External MCP client | `node scripts/rehearse-mcp.mjs http://127.0.0.1:3310` (15 tasks, official SDK). Then a client that is not ours, such as MCP Inspector, Claude Desktop or Cursor, on `/mcp` with a token from `/connect` | A running server. The second part is by hand |
| Official evaluation | `npm run build`, `$env:BENCH_DATABASE_URL='postgresql://postgres@127.0.0.1:56450/postgres'`, `npm run evaluate -- groq openai/gpt-oss-120b --intents all --label final-120b --rpm 10` | Approval, a full quota, [the quota rules](EVALUATION.md#genuine-model-pilot-for-9b-proposed-not-run) |
| Credential rotation | [Steps](#old-start-up-log-and-credentials), then `/ready` | The developer, in Neon and Render |
| Migration rehearsal | Restore a fresh dump of production into a local database, set `$env:DIRECT_DATABASE_URL` to **that local database**, run `node node_modules/drizzle-kit/bin.cjs migrate`, compare every old row, run it again, then check that Release 1 still works on it | Approval to read production. Not `npm run db:migrate`, which also reads `.env` |
| Deployment | [The next release](#the-next-release-migrations-0009-to-0015): back up, apply 0009 to 0015, then merge through a pull request with green checks | Approval for each step |
| Smoke tests | `node scripts/smoke-mcp.mjs https://nivaala-ojmd.onrender.com <commit>`, then [the list](#smoke-tests-on-the-public-address). `scripts/smoke-genie.mjs` costs 15 to 25 requests | A live deployment, quota for Genie |

## A cleaner address (O-21)

Nothing was changed. Read on 25 December: Render's pages on [custom domains](https://render.com/docs/custom-domains), [web services](https://render.com/docs/web-services) and the [free plan](https://render.com/docs/free).

| Option | Cost | Effect |
|---|---|---|
| 1. Keep `nivaala-ojmd.onrender.com` | None | Nothing can break before the judging. Recommended until then |
| 2. A domain of our own, added to this service | The domain. Render's Hobby plan includes two | Free services support it, TLS is automatic, and the old address keeps working unless it is switched off. DNS records are needed |
| 3. Rename the service | — | Render's pages do not say whether the address of an existing service changes. Do not try it on production |
| 4. A new service with a better name | None | Settings, secrets and checks again, and the submitted address would end. Not recommended |

For option 2, in this order: the developer buys the domain and approves the change; `server/mcp/http.ts` permits one browser origin, so it gets the new one **beside** the old (clients without an `Origin` header are not affected); deploy; add the domain; `smoke-mcp.mjs` on both addresses. Sign-in cookies belong to one address, so people sign in again on the new one, while accounts and orders stay. The page itself uses relative addresses, and `/connect` shows the address it was opened at. MCP clients and submitted links keep the old address, so the Render subdomain must stay on.

Render's pages do not say whether adding a domain restarts the service. They mention a possible 502 for a few minutes after the check of the domain.

## Known limits of the free plans

- Render stops an idle service, so the first visitor waits. `/health` does not touch the database, and Neon wakes up separately.
- 100 model requests a day are about 75 orders with Genie: 53 requests for the 40 official tasks on 24 December, 40 on 27 December. Production stops at 90. At the limit Genie says so and the site keeps working. [Why the comparison of 22 December says 20](BENCHMARK.md#recommendation).

## Going back

1. In Render, redeploy the noted commit and set the old build command again.
2. Leave migrations 0006, 0007 and 0008 in place. The old code ignores them, and removing them would delete stated limits, personal tokens and confirmations.
3. Use the backup only if data was damaged. It loses everything written since.

The old release has no limit on `POST /api/eval/token` and does not mark its users, so users it makes are never cleaned up.

## Removing old evaluation users

By hand, against Neon only with the developer's approval and after a backup:

1. `npm run db:cleanup` counts and changes nothing. It says whether the database is local or remote.
2. `npm run db:cleanup -- --delete --expect <count>` removes them, only if the count is still the same. What it may remove is in [ARCHITECTURE](../ARCHITECTURE.md#implemented-identity-boundary).
