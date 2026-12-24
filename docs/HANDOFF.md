# Handoff · 24 December 2026

For a fresh session. It points to the documents that decide, and does not replace them: [PROJECT](../PROJECT.md) for the rules, [ROADMAP](ROADMAP.md) for every feature and open check, [RELEASE](RELEASE.md) for the deployment, [EVALUATION](EVALUATION.md) for results.

## Checkpoint

| | |
|---|---|
| Accepted code | `095c862` on branch `p7-web`, local only. Only documents come after it there. Local tag `p7.4a-release` |
| After the release candidate | 8A (`c70a5f5`, accepted as a local implementation) and 8B (waiting for review) on the local branch `p8-features`, from `945b05a`. Not part of the first release unless the developer decides so |
| `origin/main` and Render | `b216713`: the backend up to P6e. The website and everything since are not public |
| Neon | Migrations 0000–0005 at the last release |
| Last checks (P7.4A) | 252 server tests, Chrome 90 of 90, MCP rehearsal 15 of 15, catalogue 28 of 28, scripted evaluation 38/40. Firefox and WebKit last ran in P7.3C |
| Best real result | 33/40 at the first attempt on GPT-OSS 120B (P7.3), 34/40 after one permitted repeat, no constraint violations. Later corrections are not in that number |

**Accepted:** P0–P6e (backend, MCP, Genie, live), P7.1–P7.3C, P7.4A. P7.3D is accepted as an implementation, its real-model check is not finished.

**Required by the challenge, all to be kept:** M1 accounts and profile, M2 commerce and simulated lifecycle, M3 MCP with eight tools and per-user access, M4 Genie, M5 guardrails in code, M6 at least 25 intents end to end with results in the README, G1 streaming with visible actions, G2 preference memory, G3 live tracking in the chat, and bonuses. Endpoint and tool names stay exactly as they are. Points and evidence are in the [roadmap](ROADMAP.md#evidence-by-scoring-area).

## Tonight, in this order

Each step needs the developer's go-ahead in that session.

1. **P7.3D, the rest of the real check.** First, because the public site draws on the same daily Groq quota.
2. **P7.4, public deployment.**
3. **8A, trade-off chooser.** Built on `p8-features`, accepted locally: [how it works](../ARCHITECTURE.md#added-in-p6c), `tests/tradeoffs.test.mjs`, `web/e2e/tradeoffs.spec.ts`. Before it is released: the whole server suite, all browser tests, Firefox and WebKit. The real model has not seen it.
4. **8B, live tracking inside the chat** (G3). Built on `p8-features`, waiting for review: [how it works](../ARCHITECTURE.md#p4--checkout-and-tracking), `tests/tracking.test.mjs`, `web/e2e/tracking.spec.ts`. The same checks are open as for 8A, and the stream behind Render's proxy.

8A and 8B need a second deployment. They come after P7.3D, so its result describes the frozen build and not them.

## P7.3D, frozen

- Tag `p7.3d-frozen` (`3fb89ef`), in the worktree `../Nivaala-p7.3d` with its own packages, build and dataset. Do not edit, rebuild or remove it, nor `.local/p7.3d` and the database `nivaala_p73d`.
- Done: A1, passed, 1 request. Open, 12 cases: A2, A3, A4, B1, F1, B2, B3, C1, D1, E1, E2, E3. Then S1, not scored. The expected results are [fixed](EVALUATION.md#plan-for-a-check-with-the-real-model-p73d).
- **At most 25 more requests. 65 must be left at the start, 40 stay in reserve.** The runner enforces all three.
- 57 were left on 24 December at 17:35 IST, and about one comes back every 14.4 minutes. That gives 65 at about 19:30 IST if nothing else used the quota. The public site uses the same quota, so this is an estimate. The first response tells, and below 65 the run stops after that one request.
- Not resumed on 24 December at 19:07 IST: by the same estimate about 63 were left. No request was sent, the count is still 1 sent. Commit, build, runner, dataset and evidence checksums matched, PostgreSQL answered and port 3330 was free. **Do not start early:** the first request is already part of A2, so a start below 65 spends a request and can use up its first attempt, and `resume.mjs` would then begin with A2 again. From about 19:45 IST there is one request to spare.

From the main folder, with PostgreSQL running on 127.0.0.1:55440:

~~~sh
node --import tsx .local/p7.3d/resume.mjs real
~~~

It uses port 3330 and refuses to start if commit, build, runner or dataset differ. `dry` does the same with scripted replies, a database `nivaala_p73d_dry` and port 3331. Report "x of 13 checks", publish misses, never a new score out of 40. No other account, provider or fallback. Look for streamed answer text from Groq, which has not been seen yet.

The commands to start PostgreSQL again are in `.local/SESSION.md` on the developer's computer. Its data directory already exists and must never be initialised again.

## P7.4, deployment

Follow [RELEASE](RELEASE.md) line by line. In short:

1. Back up Neon and check the backup. Run migrations 0006 and 0007 **before** the code. Both only add.
2. Render: build `npm ci --include=dev && npm run build`, start `npm start`, `NODE_VERSION=24`, `NODE_ENV=production`, `AI_DAILY_CALLS=90`, no `AI_FALLBACK`, the present `GENIE_STATE_KEY`.
3. Push the branch and wait for the three CI jobs. The `browser` job has never run on GitHub. Then `main`, which deploys. Never force.
4. Smoke tests, then an external MCP client, real phones and a cold start.

**Going back:** redeploy `b216713` with its old build command and leave both migrations in place. Use the backup only for damaged data.

## Still to build

| Item | Contents |
|---|---|
| 8C | Preference memory from delivered orders (G2) that explains itself and can be read and controlled by the person |
| 8D | Hinglish through the whole order, voice in and out, suggestions by time of day |
| 8E | Group order from a shared link, weather, meal combinations |

If time runs out, the [cut order](ROADMAP.md#scope-and-cut-order) applies. A cut stays visible in the roadmap as deferred.

## Final check and submission

- [ ] Independent evaluation: external MCP client, the 15 additional scenarios and the eight hostile kitchens, each reported apart from the 40.
- [ ] A new full run of the 40 only with its own approval, about 55 requests.
- [ ] README: live and MCP addresses, how to get a test token, safe demo logins, setup, feature status, measured results, AI usage log. Bring [AI_USAGE](AI_USAGE.md) up to date.
- [ ] ARCHITECTURE: diagram, data model and trade-offs match the released code.
- [ ] Public repository, no secret in files or history, live link in an incognito window.
- [ ] Rehearse the walkthrough twice: why the confirmation id lives in code, when Genie asks and when it acts, one evaluation failure and its correction. Optional video.
- [ ] Feature freeze 25 December, 8 PM. Submit by 26 December, 6 PM IST. The brief says 27 December and the public rules 26, so the earlier one counts. Links lock at submission. The site stays up until 31 January 2027.

## Release blockers

Migrations 0006 and 0007 on Neon, Render's build command, and the 12 open cases with streamed text, unless the developer accepts the release without them.

## Known limits

- 100 Groq requests a day, about 75 orders. At the limit Genie says so and ordering by hand goes on.
- The free Render instance sleeps, and the first visitor waits 20 to 30 seconds. An always-on instance or a keep-alive is the developer's decision.
- The address check compares city names and is no address verification.
- How many proxies Render adds is unknown. Look for `evaluation_limited` in its log, see [ARCHITECTURE](../ARCHITECTURE.md#implemented-identity-boundary).
- Until the deployment, the live release prints a malformed `DATABASE_URL` in its log, password included. Take care when changing that setting.
- Guests and older evaluation users are never removed. Cleanup of the others is by hand.
- Intents 5 and 6 cannot be met with this dataset and the hard budget.
- Not tested: real phones, Safari on a device, a screen reader, a real microphone.
- Everything else is under [Outstanding checks](ROADMAP.md#outstanding-checks).
