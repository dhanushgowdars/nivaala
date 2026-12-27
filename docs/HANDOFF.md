# Handoff · 27 December 2026

For a fresh session. It points to the documents that decide, and does not replace them: [PROJECT](../PROJECT.md) for the rules, [ROADMAP](ROADMAP.md) for every feature and open check, [RELEASE](RELEASE.md) for the deployment, [EVALUATION](EVALUATION.md) for results.

## Checkpoint

| | |
|---|---|
| **Stage G2, now** | 27 December, from the branch `stage-g2-evidence`, from `09a4b56`: README, evaluator guide, features and evaluation for the judges, and one corrected test. No change of the application. Stage G went to `main` at 19:18 IST as `09a4b56`, [pull request 3](https://github.com/dhanushgowdars/nivaala/pull/3), and production names that commit: the same application code as `38a2462`. Its CI passed `test` and `browser` and failed one `postgres` test, which looked for the digits of a private limit in a text that also held a random identifier. No limit was shown to anybody. The test now looks for a real disclosure. **The second change of the database password is done and verified on 27 December.** Production still has no weather report at 20:35 IST, [cause not confirmed](WEATHER.md#in-production-27-december-2026). For the owner to decide: [the 40 on Release 2](EVALUATION.md#the-40-on-release-2-not-run). For the owner to confirm: whether the site was tried on a real phone, for which there is no record |
| Stage F | 27 December: **Release 2 is live**, `38a2462`, tag `release-2`, with migrations 0009 to 0015. [Result and way back](RELEASE.md#release-2-as-it-went-27-december). A push to `main` deploys, [unless the merge says otherwise](DEPLOYMENT.md#changes-of-documents-only) |
| Stage E3 | 27 December, on `p8e1-intelligence`, on top of `81b6e64`: the [final safety gate](FINAL_ACCEPTANCE_REGISTER.md#the-final-safety-gate-stage-e3-27-december). Unclear limits are asked about by default: `untold` and `unnamed` in `server/genie/restrictions.ts`, whose list of ordinary words may grow and must never hold a word about a body, a rule or a dislike. **Waiting for the owner's decision on the release.** Not merged, not deployed, Neon unchanged. The review sites on 3311 and 3312 still run an older build |
| Stage E2 | 27 December, on `p8e1-intelligence`, on top of `f39e6c8`: the [corrections](FINAL_ACCEPTANCE_REGISTER.md#the-corrections-of-stage-e2-27-december) of E-01, E-03, E-04 and E-07, and E-02 reduced. Rules in `server/genie/allergies.ts`, `restrictions.ts`, `spelling.ts`, `understand.ts` (`lineEdits`). **Waiting for the owner's decision on the release.** Not merged, not deployed, Neon unchanged. The review sites on 3311 and 3312 still run the build before it |
| Stage D | 27 December, on `p8e1-intelligence`, on top of `306e909`: the owner's 26 corrections, each with its state in the [register](FINAL_ACCEPTANCE_REGISTER.md#part-1e-corrections-before-the-baseline-stage-a-27-december). The owner's review of `f2e7ba2` led to [D-01 and D-02](FINAL_ACCEPTANCE_REGISTER.md#the-owners-review-of-stage-d-27-december): My food and Menu apart in a group, and one's own dishes in the planner (`web/src/ownmeal.tsx`). **Both accepted on `45776eb`.** D-03 to D-06, small words and amounts, accepted at `53d5ec2`. [D-07 to D-10](FINAL_ACCEPTANCE_REGISTER.md#the-owners-last-corrections-before-the-freeze-27-december), the last optional ones: a request from Home is a new conversation, one can be deleted, weather and Surprise me. The owner's [test with the genuine model](FINAL_ACCEPTANCE_REGISTER.md#the-owners-test-with-the-genuine-model-27-december) on `182f936`, 10 of 12 requests used, led to D-11 to D-14: `server/genie/exchange.ts`, pacing in `controller.ts`, one piece at a time in `web/src/speech.ts`. Accepted by hand on `8ffb6b8`, which is the frozen candidate. [Final evaluation](EVALUATION.md#final-evaluation-stage-e): 32/40, held-out 91/200 without a model, MCP 410 of 411. **E-01 (critical) is open**: a tested correction is in `.local/stage-e/hindi-allergy.patch`, not applied. Then the [final release](RELEASE.md#the-final-release-exact-commands). The baseline of Stage C1 was not released on its own: one release follows, of the accepted commit. Targeted tests only, the whole suite runs in CI. No migration, no request to a genuine model, nothing merged or deployed. The review site runs on `http://127.0.0.1:3311` with the database `nivaala_dev_p93` (local PostgreSQL in `.local/p8c/pg`, port 56450) and a scripted model: `REAL_CATALOGUE=1 PORT=3311 DATABASE_URL=… node --import tsx web/e2e/server.mjs`. Both have to be started again after a restart of the computer. Next: acceptance, the frozen evaluation, then the [release commands](RELEASE.md#the-baseline-release-exact-commands) |
| Stage C1 | 27 December, on `p8e1-intelligence`, on top of `3bb385c`: ten requests to the genuine model, [five conversations](EVALUATION.md#release-diagnostic-with-the-genuine-model-stage-c1), two faults found with it and two offline, all corrected. **Waiting for the owner's approval of the baseline**: [exact commands](RELEASE.md#the-baseline-release-exact-commands). Not merged, not deployed, Neon unchanged, no password changed. 791 server tests passed, none skipped; the browser tests run in CI on this commit. Groq had 91 of 100 requests left at 10:52 IST. Next: the password, the backup, the migrations, the merge, the smoke tests, then the official 40, each with approval |
| Stage B | 27 December, on `p8e1-intelligence`, on top of `b76133c`: Genie corrected, [list](ROADMAP.md#genie-before-the-baseline-stage-b-27-december) and [numbers](EVALUATION.md#genie-before-the-baseline-stage-b). **Waiting for the owner's decision on the baseline.** Not merged, not deployed, Neon unchanged, no request to a genuine model. 788 server tests passed, none skipped. 175 browser tests in Chrome passed before the last two corrections, of a price range and of words a model copies, and run again in CI. The independent bank is private and lies outside the repository: never copy its sentences here, and never open its held-out part without the owner. Next: the owner's decision, then the genuine model on this build |
| Stage A | 27 December, on `p8e1-intelligence`, on top of `2129c73`: the planner's limit and the addresses corrected, dish identity tested, production backed up and 0009 to 0015 rehearsed with the way back, ten requests to the genuine model. [Register](FINAL_ACCEPTANCE_REGISTER.md#part-1e-corrections-before-the-baseline-stage-a-27-december). **Waiting for the owner's decision on the baseline.** Not merged, not deployed, Neon unchanged. 765 server tests passed, none skipped, and 175 browser tests in Chrome. CI on `9d0b991` failed one `postgres` test, because the new test read the official dataset, which is not in the repository. It now brings its own rows there. Next: [the open list](ROADMAP.md#before-the-baseline-stage-a-27-december) |
| 9D | 26 December, on `p8e1-intelligence`, on top of `3a1e3f5`: findings [U-01 to U-21](FINAL_ACCEPTANCE_REGISTER.md#part-1d-final-corrections-phase-9d). **Waiting for the owner's acceptance.** The genuine model is a separate gate and has not run with this build. 756 server tests, 174 browser tests in Chrome, 16 each in Firefox and WebKit (groups and acceptance), 18 features in six cities. [Evaluation](EVALUATION.md#acceptance-evaluation-9d): 90.5% on the held-out set at its first run, below the target of 95%, no safety violation. Migration 0015 is on local databases only. Nothing on Neon, nothing deployed, no request to the model. Review site: `http://127.0.0.1:3311`, database `nivaala_dev_p93`, copy from before 0015 in `.local/backups`, scripted stand-in. Do not change `heldout.mjs` or `heldout2.mjs` of `scripts/evaluation/acceptance` and do not open the failures of the second: both checksums are checked |
| 9C | 26 December, on `p8e1-intelligence`, on top of `217a618`: requests read without a model, an address before every order, six cities, findings [T-01 to T-21](FINAL_ACCEPTANCE_REGISTER.md#part-1c-the-owners-third-review-phase-9c). Its review led to 9D. 724 server tests and 167 browser tests in Chrome passed. No migration, no request to the model, nothing on Neon, nothing deployed. CI on `03a9ff7` passed `test` and `browser` and failed one `postgres` test, which looked for the digits of a limit in a text that also held a hash. The test was corrected. The review site (`http://127.0.0.1:3311`, database `nivaala_dev_p93`) runs a scripted stand-in: what it says is no evidence for the genuine model. Do not tune to `heldout.mjs` and do not change it: its checksum is checked |
| 9B.2 | 26 December, on `p8e1-intelligence`, on top of `b6e34e6`: planner, start of a group, layout of Genie's answers, voice controls and receipts, findings [P-01 to P-14](FINAL_ACCEPTANCE_REGISTER.md#part-1b-the-owners-second-review-phase-9b2). **Waiting for the owner's acceptance.** All 57 server test files passed and the browser specs passed in Chrome, in parts. The two outage specs were left out of those parts by mistake, and CI run 51930695030 on `caf5fbd` failed on them (`test` and `postgres` passed). Only the tests were corrected: a paragraph break, and a link measured while a bar covered part of it. Both then passed here. Firefox and WebKit not run. No request to a real model, no migration, nothing on Neon, not merged, not deployed. The pilot comes next and needs approval |
| 9B | 26 December, on `p8e1-intelligence`, commits `bcb37e3`, `147a3dc`, `abb82d8`, `e12fb57` and `29b8d40`. Every finding of the owner's review: [register](FINAL_ACCEPTANCE_REGISTER.md). Accepted provisionally, which led to 9B.2. On this computer every server test file and all browser specs passed in Chrome, in parts. CI run 51921185148 on `29b8d40` passed `test`, `postgres` and `browser`. Firefox and WebKit were not run for 9B. No request to a real model, nothing on Neon, not merged, not deployed |
| 9A | 26 December, on `p8e1-intelligence`: [integration fixes](ROADMAP.md#integration-and-quality-9a), tested by the affected files only, no model. [Pilot](EVALUATION.md#genuine-model-pilot-for-9b-proposed-not-run) and [release checks](RELEASE.md#release-verification-prepared-in-9a-not-run) prepared. Reviewed by the owner, which led to 9B |
| Release 1 | **Live since 25 December, 14:45 IST.** Merge commit `5afe9b9`, tag `release-1`. Contains P7.1 to P7.4A, 8A, 8B, 8C, 8D.1, 8D.2 and 8D.3 |
| Accepted | All of that at the local level. 8C and 8D on 25 December, and the integrated release check at `5447db9` |
| In work | **8E.1** on `p8e1-intelligence`, from the released main with the documents about the release. 8E.1 is accepted locally at `1af92f7`, with its open checks. 8E.2, the meal builder, is accepted locally at `cf8d1e6`, with its open checks: [below](#8e2-meal-builder). Its CI run 51782327403 passed: `test`, `browser` and `postgres`. **8E.3, weather**, is committed on top, was audited at `26a8748`, and 8E.3A corrects what the audit found: [below](#8e3-weather). 8E.3A is accepted at `ec00e33` with its documented limits, CI run 51814878974 passed. **8E.4, group ordering**, is accepted as the foundation at `9449f01`. **8E.4B, group planning**, is accepted at `a46b083` with its documented limits, CI passed: [below](#8e4b-group-planning). **8F, repeat, safety receipt and surprise**, is accepted at `ab952c6` with its documented limits: [below](#8f-repeat-receipt-and-surprise). **8G, multi-kitchen planning**, is committed on top and waits for the review: [below](#8g-multi-kitchen-planning). It is the last planned feature: next come quality and release. The branch is on GitHub as a backup only: not merged, not deployed |
| `origin/main` and Render | `09a4b56`, documents on top of Release 2, `38a2462`, which was checked in production: [results](RELEASE.md#release-2-as-it-went-27-december). The releases before it are `5afe9b9` and `b216713` |
| Neon | PostgreSQL 17.12, migrations 0000–0015 (16 rows) since 27 December, 18:10 IST. Way back from Release 1: Neon branch `before-release-1` (state of 12:45 IST, never expires, do not change it) and `.local/neon/neon-before.dump`, only on this computer |
| Last full checks | CI of `ab952c6` (8F) passed `test` and `postgres` and failed 1 of 141 browser tests: the receipt gave the order page a second list that an older test did not expect. Corrected with 8G. 8G ran targeted tests only. 8F ran no full suite on purpose: 367 server tests in 28 affected files and 12 Chrome tests passed, typecheck and build passed. 8E.4B: 553 server tests passed, none skipped, and all 142 in Chrome (140 in two parallel parts and the two outage tests after them). Typecheck and build passed. Migration 0011 was rehearsed on a local database at 0010 that held a group, and changed no row. No request to the model, nothing on Neon, nothing deployed. Not run: Firefox, WebKit, the real model, real phones. Before it, 8E.4: 529 server tests passed, none skipped, and all 140 in Chrome (138 in two parallel parts and the two outage tests after them), both after the last change of behaviour. Then one icon was removed, and the five group tests passed again. Typecheck and build passed. Migrations 0009 and 0010 were rehearsed on a local database at 0008. No request to the model, nothing on Neon, nothing deployed. Not run: Firefox, WebKit, the real model, real phones. Before it, 8E.3A: 505 server tests passed, none skipped. Chrome: 134 of 135 in the whole run. The last one expected no answer with the model down, which this phase changed on purpose, and passed after its correction. After the last corrections of wording and layout all 505 and the browser tests of the changed parts passed again. Typecheck and build passed. No request to the model, no migration, nothing deployed. Not run: Firefox, WebKit, the real model, real phones. Before it, 8E.3: 476 server tests passed, none skipped. Chrome: 128 of 129 in the whole run, the last, a contrast finding on the new line, corrected and passed. After the last corrections 18 related ones and the two that run after the others passed again. Typecheck and build passed. Six real requests to Open-Meteo, one for each city, all answered. Not run: Firefox, WebKit, the real model. Before it, 8E.2: 454 server tests passed, none skipped. Chrome: all 126 passed in three parallel parts on the final code, 3 of them new, and the outage test passed. Typecheck and build passed. After the server run only one style and one line of the site changed. Not run: Firefox, WebKit, the real model. Before it, 8E.1B: 437 server tests ran, none skipped: 436 passed and the last, which expected the old order of reasons, passed after its correction. Chrome: 121 of 123 in the whole run, the other two were corrected in the tests and passed, 84 ran again on the final code, and the outage test passed. Typecheck and build passed. Not run: Firefox, WebKit, the real model. Before it, 8E.1A: 432 server tests passed, none skipped. Chrome 111 of 117, the other six corrected and passed on their own. Before it, on the code of `5b3a42d`: 403 server tests passed, none skipped, and 113 of 113 in Chrome. Typecheck and build passed. Before that: After the last correction, 25 December: 391 server tests passed, none skipped, and 113 of 113 in Chrome. Typecheck and build passed. Scripted model only, no request to Groq. Not repeated there: Firefox, WebKit, MCP rehearsal, catalogue audit, scripted evaluation, CI steps in a clone. Before them: Release check on `7d62d7a`, 25 December, scripted model only: 373 server tests passed, none skipped. Chrome 113 of 113, Firefox 113 of 113 and WebKit 110 with 3 skipped, before the allergen fix; the same 113 in Chromium after it. MCP rehearsal 15 of 15, catalogue audit 28 of 28, scripted evaluation 38/40. Typecheck and clean build passed. The steps of all three CI jobs passed in a fresh clone without the dataset: 367 server tests, 2 skipped because they need it |
| Best real result | 33/40 at the first attempt on GPT-OSS 120B (P7.3), 34/40 after one permitted repeat, no constraint violations. Of an earlier build, like the 11 of 13 of P7.3D. The candidate before the corrections: R1, 8 of 10. After them: R1b, 4 of 4 of the corrected cases. R1c not passed, then R1d passed. 74 of 100 requests were left at 12:28 IST |

**Accepted:** P0–P6e (backend, MCP, Genie, live), P7.1–P7.3C, P7.4A. P7.3D is accepted as an implementation, its real-model check is finished: 11 of 13.

**Required by the challenge, all to be kept:** M1 accounts and profile, M2 commerce and simulated lifecycle, M3 MCP with eight tools and per-user access, M4 Genie, M5 guardrails in code, M6 at least 25 intents end to end with results in the README, G1 streaming with visible actions, G2 preference memory, G3 live tracking in the chat, and bonuses. Endpoint and tool names stay exactly as they are. Points and evidence are in the [roadmap](ROADMAP.md#evidence-by-scoring-area).

## Next, in this order

Each step needs the developer's go-ahead in that session.

**After 9D:** the owner tests by hand and accepts or not. Then the [pilot](EVALUATION.md#genuine-model-pilot-for-9b-proposed-not-run), at most 20 requests. Then the [40 intents](RELEASE.md#release-verification-prepared-in-9a-not-run), Firefox and WebKit on the final commit, migrations [0009 to 0015](RELEASE.md#the-next-release-migrations-0009-to-0015) on a copy of production and then on Neon, the pull request, the deployment, smoke tests, and the rotation of the credential. The older list:

1. **Render** is checked by the developer: branch `main`, pull request previews off, deployment only after the CI checks pass.
2. **[Pull request 1](https://github.com/dhanushgowdars/nivaala/pull/1) is merged and deployed.**
3. **The lost choice is corrected** (see [below](#gate-r1c-the-lost-choice)), pushed, CI green, checked with the real model.
4. **Open after the release:** the false "cheapest" and the Hinglish search below, the [credential](#pending-security-maintenance), then voice and layout on real phones: [list](#voice-checks-by-hand).
5. **Review of [8G](#8g-multi-kitchen-planning)**, then integrated quality work and the release. No further feature is planned. X-01 stays open.
6. **Before the next deployment** (done with Release 2): migrations 0009 to 0015 on Neon, before the code: [RELEASE](RELEASE.md#the-next-release-migrations-0009-to-0015). Then the full suites on the final commit, and the credential rotation below.

The result of P7.3D describes the frozen build and not 8A, 8B, 8C or 8D.

## P7.3D, finished

- **11 of 13 checks passed** on 24 December with GPT-OSS 120B on Groq, build of `3fb89ef`. Misses: A2 (not fastest first) and A3 (not the cheapest). No order without a yes and no dish against a limit. [Result, streaming and defects](EVALUATION.md#plan-for-a-check-with-the-real-model-p73d).
- Streamed text from Groq is verified as a transport. No text appeared before Groq had finished, in none of the 5 answers it wrote.
- D1 called a dish "no-allergen". That and six other defects are corrected in P7.3E.
- 22 of 26 requests are used, 1 of them the quota check. 45 of 100 were left at 19:51 IST, 40 of them the reserve, so no further real check today. No repeat is planned: a corrected build needs its own label and approval.
- Keep the tag `p7.3d-frozen`, the worktree `../Nivaala-p7.3d`, `.local/p7.3d` and the database `nivaala_p73d` as evidence. The state before the resumption is in `.local/p7.3d-before-resume`. `resume.mjs` must not be run again.
- 8A and 8B are not in this result.

The commands to start PostgreSQL again are in `.local/SESSION.md` on the developer's computer, see also [Evidence database](#evidence-database).

## P7.3E, corrections

- Seven defects from P7.3D, corrected on `p7-web` without a model. What changed is in the [changelog](CHANGELOG.md), before and after in the [evaluation](EVALUATION.md#plan-for-a-check-with-the-real-model-p73d).
- 153 tests in 15 related server files and 27 in three Chrome files passed, none skipped. The full suites were not run. Before a release the full suites have to run on the final commit.
- Not measured with the real model. The checks of claims work on known wordings, so a new one can still pass.

## P8 integration

- The merge followed the plan that stood here. What was decided by hand and what changed is in the [changelog](CHANGELOG.md), the rules in [ARCHITECTURE](../ARCHITECTURE.md).
- Genie's scope is in `server/genie/topic.ts` and in `aside()` of the controller. New wordings go into the tests first.
- Not measured with the real model. For wording no rule knows, the model decides what to look up and its text is checked. A harmless sentence can be lost there.
- Every reply reads the cart once, so `view_cart` runs even for a question that is not about food. Nothing else does.
- The final checks used a disposable server on D:, port 56440, in `.local/p8i/pg`.

## 8C, preference memory

- Worked out from delivered orders at each read and never stored: `server/genie/memory.ts`. Stored are only on or off and the time of the last reset (table `preference_memory`, migration 0008). Rules and weights are in [ARCHITECTURE](../ARCHITECTURE.md#preference-memory-8c).
- 131 server tests in nine files and 56 in seven Chrome files passed on the final code, none skipped. The other related server files passed before the last two small corrections (dessert weight, switch on the profile page). The whole suites, Firefox and WebKit were not run.
- Not measured with the real model. The model is not told what was learned. Code moves the list after its search.
- The memory counts in Genie's lists and in "Your usual" on the home page. Explore, search and MCP clients are not affected.
- The code answers 503 on `/ready` until 0008 has run.
- Tests used a new disposable server on D:, port 56450, in `.local/p8c/pg`, stopped afterwards. Start it with `postgres -D .local/p8c/pg -p 56450 -h 127.0.0.1`. Drive C: had 3.8 GB free. The server on 55440 was not touched.

## 8D.1, Hinglish

- `server/genie/spelling.ts` makes one spelling and digits first. The rules stayed where they were. New wordings go into the tables of `tests/hinglish-order.test.mjs` first.
- Not measured with the real model. For wording no rule knows, the model decides as before, inside the same limits.
- Known limits: Latin script only, Devanagari is answered in Hinglish but its limits are not read by rules. "250 me" is a price from three digits on. "Isme anda to nahi hai?" is taken as "no egg", the careful reading. "Upar wala", "dono add kar do" and "kitna hua" go to the model.
- Tests used the disposable server in `.local/p8c/pg` on D:, port 56450, stopped afterwards.

## 8D.2 voice and 8D.3 time of day

- Rules, weights and limits of both are in [ARCHITECTURE](../ARCHITECTURE.md#time-of-day-8d3). New wordings for meals go into the tables of `tests/daytime.test.mjs` first.
- Speech is recognised as Indian English, which writes Hinglish in Latin letters in Chrome. A device that writes Hindi letters gets a hint, and the words cannot be sent until they are changed.
- Which confidence counts as doubtful (below 0.6) is a guess. Many browsers report none, and then only partial speech is doubtful.
- Three more searches for each open question. On Neon they take longer than the 50 ms measured here. To be looked at before the release.
- At some hours the catalogue says `is_open` for a kitchen whose `open_hours` text says otherwise. Genie follows `is_open`, as the store does, and quotes no hours.
- Not measured with the real model.

### Voice checks by hand

Only a person with the device can do these. None of them has been done.

1. Chrome on Android, Safari on an iPhone, Chrome or Edge on the computer. The phones need an `https` address, so this waits for a deployment or a tunnel.
2. First use: the browser asks for the microphone. Refuse once and read the message. Then allow it.
3. Say "kuch teekha 300 tak", "masala dosa under 200" and "moongfali nahi". Are the words right, and in Latin letters?
4. Stop in the middle of a sentence. Let someone else talk nearby. Is the doubtful hint there when it should be?
5. With a preview open, say "yes", press Close: nothing may be ordered. Say it again and press Send: the simulated order is placed.
6. Read aloud on: does the voice sound pleasant, are amounts right, does the button stop it at once? On an iPhone, does the first reply speak at all?
7. Open the microphone while a reply is read. The voice must stop before it listens.
8. A Bluetooth headset, and a screen reader (TalkBack or VoiceOver) once through the window.

## Real-model check R1

Keep `.local/r1m`: raw trace, screenshots, dump and `freeze.json`, fingerprints in `.local/r1m-evidence.sha256`. The run is finished and must not be repeated under this label. 83 of 100 requests were left at 10:57 IST on 25 December. The runner is `scripts/evaluation/targeted.mjs --plan r1`.

## Corrections after R1

- Time: `heard()` in `server/genie/support.ts`. Reasons: `overstated()` in `choice.ts` and the lists in `claims.ts`. Ranking: `ranking()` in `understand.ts` and `foremost()` in the controller. Words that are no food: `talk` in `understand.ts`. New wordings go into the tables of `tests/genuine.test.mjs` first.
- A ranking reads up to five menus over MCP (`get_menu`) after the search. No tool and no API field changed.
- Known limits: "in about 20 minutes" and a bare "20 minutes" are no strict limit, but the model may use them. Ten or more of the cheapest are shown as five.
- Logs, the replay and the scripts are in `.local/r2`. The database server is the one in `.local/r1/pg`, port 56460, stopped.

## Retest R1b and "veg biryani"

- "Veg biryani", "kuch veg" and the like are kept in `state.wishes.diet` until the order is placed or the person says non-veg or names meat, fish or egg (`heard()` in `server/genie/support.ts`). It is no saved diet and is not enforced for dishes added over REST or by other MCP clients.
- Still open: a table by the model is shown as plain lines with bars.
- Keep `.local/r1b`, fingerprints in `.local/r1b-evidence.sha256`. The run must not be repeated under this label. 77 of 100 requests were left at 11:41 IST.

## Gate R1c, the lost choice

- The fault: `state.asked` was dropped at every message. After "yes" and a question of the model, "A" meant nothing to the code, and the model was allowed to add any dish it had listed.
- Now an open choice ends only when it is taken, refused, replaced by new food or a new limit, or **15 minutes after it was offered** (`offerMinutes` in `server/genie/tradeoffs.ts`). Nothing moves that end. Before, there was no time limit, only the next message.
- "Yes", "okay", "haan" and the like are answered by the code with the same choices. They move nothing. After small talk the reply names the open choice.
- A letter, also "add A", is always read by the code. It leads to the dish and never into the cart. Without an open choice nothing happens. While one is open, the model may add a listed dish only when the person asks for it or names it.
- `tests/choices.test.mjs` holds the conversation of R1c. Keep `.local/r1c`, fingerprints in `.local/r1c-evidence.sha256`. 76 of 100 requests were left at 12:12 IST.

## Found in production on 25 December

- **A false "cheapest".** To "Which dosa would you pick for lunch and why?" Genie wrote "It's the cheapest large dosa" about D2444 at ₹231. D2433, also large, costs ₹184. The check of superlatives let it pass. No limit was broken.
- **A Hinglish search was not answered.** Groq refused it (429), probably its limit for a minute, and the repeat was malformed. Genie said that it is not available, and nothing was ordered. So Hinglish through the model is not checked on the live site.
- "Who invented the telephone?" was declined correctly, but by the model and not by the code, so it cost one call.
- **The smoke test made 6 model calls, one more than the 5 approved.** The script allowed one call for the last message, and the server repeated it after the 429.

## 8E.1, core product intelligence

- Every finding of the owner with its cause, acceptance and state: [roadmap](ROADMAP.md#owner-findings-from-production-8e1). All are built. Open in them: real Groq, real voices, the choice of an address.
- A new dish name needs a line in `server/commerce/taxonomy.ts`, otherwise a word in it or its kitchen decides. `tests/taxonomy.test.mjs` fails for a base name of the dataset without one.
- An implied wish ("a meal") is widened when little fits. A wish that was said is not, except with a sentence that says so.
- **Migration 0009 goes to Neon before the code.** It adds the nullable `profiles.name`, and `/ready` stays 503 without it. The code of Release 1 works with it.
- A provider's pause is kept in memory, up to an hour. A restart forgets it, so the first message after one may be refused once more.
- `usage.unaided` marks food found without a model. Never count it as an answer of the model.
- For an approved number of real requests set `AI_TURN_CALLS`: retries count in it.
- Not measured with the real model. Its searches may use the new filters differently from the scripts.

## 8E.2, meal builder

- `server/genie/meals.ts` is pure: reading the request, combining, scoring, exchanging a dish. The controller part starts at `menuOf()`. Rules are in [ARCHITECTURE](../ARCHITECTURE.md#whole-meals-8e2).
- Which food goes with which is a table in `server/commerce/taxonomy.ts` (`roles`). A new dish without a line counts as a meal of its own, a side or a sweet, and never as a curry or a rice.
- No migration, no ninth tool. `add_to_cart` has two new operations, `add_meal` and `replace_with_meal`, and one field, `items`. No existing call changes.
- In the official data a dessert is sold only by dessert kitchens, so a meal "with a dessert" says that none fits. Biryani kitchens sell only biryani, so their meals are one dish.
- New wordings go into the tables of `tests/meals.test.mjs` first. What code does not read goes to the model, which lists single dishes as before and cannot build or add a meal.
- An offer ends after 15 minutes, with a new list, with another change of the cart, with an order and with a change of city.
- At most six kitchens are read for an offer: one search and six menus. On Neon this takes longer than here. To be measured before the deployment.
- Not measured with the real model, although no meal needs one. Firefox, WebKit and real phones were not run.

## 8E.3, weather

- Provider, terms, rules, precedence and limits: [WEATHER](WEATHER.md). The adapter is `server/weather.ts`, the words and weights `server/genie/sky.ts`, the food habits `familiesFor()` in the taxonomy.
- No migration, no ninth tool, no change to a published filter: the search for fitting food uses `exclude_families`, which exists since 8E.1.
- Tests and evaluations have no weather unless they pass one to `chatRoutes`. The app passes the real one, so an evaluation of the deployed site has it.
- **Free for non-commercial use only.** Advertising, subscriptions or real payments need a paid plan or another provider.
- Open-Meteo gave Render no report on 27 December, 18:41 to 18:49 IST: [what is known](WEATHER.md#in-production-27-december-2026). So the line on the site is missing and nothing else changes. `WEATHER=off` switches it off.
- Four phrases of older tests spoke of rain and now speak of a quiet day, because rain has a meaning since 8E.3.
- `tracking.test.mjs` failed once under load ("two connections of one person agree") and passed in the four runs after it. This phase did not touch that code. To be watched.
- Not measured with the real model.

## 8E.3A, corrections from the audit

- Every finding with state and evidence: [roadmap](ROADMAP.md#audit-corrections-8e3a). No migration, no ninth tool. `exclude_dish` accepts commas, older calls work as before.
- Words for allergies and avoided food are in `server/genie/allergies.ts`, plain wishes without a model in `server/genie/unaided.ts`. Add a new wording to the tables of `tests/plainwords.test.mjs` or `tests/unaided.test.mjs` first.
- `scripts/evaluation/unaided.mjs` measures the answers without a model on the real catalogue. Never mix its numbers with a result of a model.
- **To decide by the developer before the deployment:** the shares of the daily calls. With `AI_DAILY_CALLS=90` one person gets 30 and 18 are left for evaluation users. `AI_PERSON_DAILY_CALLS` and `AI_EVALUATION_CALLS` change that. A judge who uses the website as a guest counts as a person, not as an evaluation user.
- `MCP_BROWSER_ORIGINS` is empty by default. It was checked with requests, not with the Inspector itself.
- Amounts such as "a plate of dosa under ₹300" are still asked about on purpose.
- Not measured with the real model. Fewer messages reach it now, so the prompt and the 40 intents need a new run with their own label.

## 8E.4, group ordering

- Each requirement with its test, and what is not finished: [roadmap](ROADMAP.md#group-ordering-8e4). Rules and privacy: [ARCHITECTURE](../ARCHITECTURE.md#group-orders-8e4). Routes: [API](API.md#group-orders-8e4).
- `server/groups/party.ts` reads a group and splits the sums, `service.ts` holds the actions, and `assess` in `server/commerce/cart.ts` judges for everybody. Change a rule there, never on the page.
- **Migration 0010 has to reach Neon before the code.** Without it every cart fails. The local test databases need it too: 27 tests failed until it was there.
- Server tests load `dist`. Run `npm run build` before them, or they test the old code.
- To show it: sign up as host, start a group from Orders, open the link in a private window as a guest with another diet, choose on both sides, lock, check out, approve.
- After signing out on purpose, the next sign-in starts at home. After a session that ended by itself, it leads back to the page.
- Not measured with the real model. It takes no part in a group order.

## 8E.4B, group planning

- Each requirement with its test, and what is not finished: [roadmap](ROADMAP.md#group-planning-8e4b). Rules, privacy and what can be inferred: [ARCHITECTURE](../ARCHITECTURE.md#group-planning-8e4b). Routes: [API](API.md#group-orders-8e4).
- `server/groups/plan.ts` is the planner: pure, no database, no model. `propose.ts` reads menus and tastes for it and writes the reasons. `service.ts` sends a plan round and takes the answers. The page is `web/src/planning.tsx`.
- A plan has no row of its own. Sending it works it out again under the lock and compares its digest, so a plan that no longer fits is refused as `stale_plan`.
- Readiness is a digest of what the person saw (`review` in `party.ts`). Add there whatever must end it. Nothing has to be reset by hand.
- **Migration 0011 has to reach Neon before the code**, after 0010. Local test databases need it too.
- To show it: a host and two guests with different diets, "Work out a plan", send it, take one suggestion and decline the other, "I am done", then add something for everyone and see the guest asked again.
- Server tests need a temporary folder whose path has no part that begins with a dot, or `access.test.mjs` fails with 404.

## 8F, repeat, receipt and surprise

- Requirements, evidence and limits: [roadmap](ROADMAP.md#advanced-intelligence-8f). Rules: [ARCHITECTURE](../ARCHITECTURE.md#repeat-receipt-and-surprise-8f). Routes: [API](API.md#repeat-and-safety-receipt-8f).
- `server/orders/repeat.ts` and `receipt.ts` hold the rules, `server/genie/repeat.ts` and `surprise.ts` read the words. All four are read by code, no model. New wordings go into the first test of `tests/smart.test.mjs` first.
- **Migration 0012** adds the nullable `orders.receipt`. It has to reach Neon before the code, after 0009 to 0011: `/ready` stays 503 without it. The receipt is a column of its own because older code spreads `summary` into strict MCP output.
- `web/src/again.tsx` is the review of a repeat and the receipt. "Order again" now opens that review instead of replacing the cart at once.
- Not measured with the real model, Firefox, WebKit or real phones.

## 8G, multi-kitchen planning

- Requirements, evidence and limits: [roadmap](ROADMAP.md#multi-kitchen-planning-8g). Rules: [ARCHITECTURE](../ARCHITECTURE.md#multi-kitchen-planning-8g).
- `server/genie/plan.ts` is pure: request, needs, comparison, words about a plan. The controller part is `planMenus`, `buildPlans` and `aboutPlan`. A kitchen is added through `takeMeal`, the path of every meal.
- New wordings go into the first test of `tests/plan.test.mjs`. "A different restaurant" means another one and must not read as several.
- The test harness allows one database stage in a test file, so the city test is `plan-cities.test.mjs`.
- Not measured with the real model, Firefox, WebKit or real phones. The full suites have to run on the final commit.

## Pending security maintenance

None. The second change of the database password is done and verified on 27 December. [Steps](RELEASE.md#rotating-the-database-password), should it be needed again.

## Neon backup

- One read-only transaction on 25 December. All 14 tables were restored on this computer and are identical row for row. `.local/neon` holds the dump, `verify.mjs`, which repeats the restore and the comparison, and `facts.json`. Fingerprint in `.local/neon-before.sha256`. It contains data of accounts: never commit or share it.
- **A plain `pg_restore` outside Neon fails**, because Neon writes its own setting `pg_attver` into the dump. `verify.mjs` leaves out those 92 statements and nothing else.
- The DNS server of the provider refused the Neon address. The developer set the Wi-Fi to Cloudflare and Google for IPv4 and IPv6 on 25 December. `.local/neon/check.mjs` compares production with the backup and only reads.

## Evidence database

Recovered and verified on 25 December. Everything is on D: under `.local/evidence-db`, ignored by Git.

| | |
|---|---|
| `untouched/data` | Exact copy of the stopped original, all 4,518 files compared by SHA-256 (`original.sha256`). Read-only, never start it |
| `working` | The recovered server, PostgreSQL 18.2. Start this one, port 55441, only when evidence is needed. Stopped cleanly |
| `dumps` | New dumps of `nivaala_p72`, `nivaala_p72b` and `nivaala_p73d`, restored once as a test, and all databases in `all-recovered.sql.gz` |
| Original on C: | Not changed, still in the temporary folder |

- 14 empty folders had been missing. They were created in `working` only, and the stale `postmaster.pid` was removed there. PostgreSQL then finished its own recovery. `pg_amcheck` found no damage in any database.
- `nivaala_p72`: 1 user, 1 order, identical in all 16 tables to the restored dump of 24 December. `nivaala_p72b`: 2 users, 2 orders. `nivaala_p73d`: 13 users, 13 conversations, 16 turns, no order. Its old dump was taken at 17:43, after the first turn, and all its users, conversations and turns are in the recovered database.
- The 3,120 kitchens and dishes in `nivaala_p72`, `nivaala_p72b`, `nivaala_p73d` and `nivaala_dev` equal the source files. The fingerprints of P7.2, P7.3 and the final list of P7.3D match.
- Limit: commits in the last moments before the unclean stop that never reached the disk would not be seen by any of this. Nothing points to one.

## P7.4, deployment

Follow [RELEASE](RELEASE.md) line by line. In short:

1. Back up Neon and check the backup. Run migrations 0006, 0007 and 0008 **before** the code. All only add.
2. Render: build `npm ci --include=dev && npm run build`, start `npm start`, `NODE_VERSION=24`, `NODE_ENV=production`, `AI_DAILY_CALLS=90`, no `AI_FALLBACK`, the present `GENIE_STATE_KEY`.
3. Before that, the branch and its pull request with all three CI jobs green. Then merge with a merge commit, which deploys. Never force, squash or rebase.
4. Smoke tests, then an external MCP client, real phones and a cold start.

**Going back:** redeploy `b216713` with its old build command and leave the migrations in place. Use the backup only for damaged data.

## Still to build

The order, acceptance and the proposed, stretch and deferred ideas (X-01 to X-07) are in the [roadmap](ROADMAP.md#remaining-work). In short: the first grouped release after 8D. Then 8E weather, meal combinations, group order. Then 9 independent testing, 10 final evaluation and deployment, 11 submission. No X idea is promised or built.

If time runs out, the [cut order](ROADMAP.md#scope-and-cut-order) applies. A cut stays visible in the roadmap as deferred.

## Final check and submission

- [ ] Independent evaluation: external MCP client, the 15 additional scenarios and the eight hostile kitchens, each reported apart from the 40.
- [ ] A new full run of the 40 only with its own approval, about 55 requests.
- [ ] README: live and MCP addresses, how to get a test token, safe demo logins, setup, feature status, measured results, AI usage log. Bring [AI_USAGE](AI_USAGE.md) up to date.
- [ ] ARCHITECTURE: diagram, data model and trade-offs match the released code.
- [ ] Public repository, no secret in files or history, live link in an incognito window.
- [ ] Rehearse the walkthrough twice: why the confirmation id lives in code, when Genie asks and when it acts, one evaluation failure and its correction. Optional video.
- [ ] Feature freeze 25 December in the evening. Submit by 26 December, 9 PM IST. Reserve: the afternoon of 27 December. Deadline: 27 December, 11:59 PM, confirmed by Accio, no extension. Links lock at submission. The site stays up until 31 January 2027.

## Release blockers

Known: the two findings [above](#found-in-production-on-25-december). Before the merge it was: green CI on the newest commit, migrations 0006, 0007 and 0008 on Neon (done), Render's build command. The real model was measured in R1 and R1b, before the correction of "veg biryani".

## Known limits

- 100 Groq requests a day, about 75 orders. At the limit Genie says so and ordering by hand goes on.
- The free Render instance sleeps, and the first visitor waits 20 to 30 seconds. An always-on instance or a keep-alive is the developer's decision.
- The address check compares city names and is no address verification.
- How many proxies Render adds is unknown. Look for `evaluation_limited` in its log, see [ARCHITECTURE](../ARCHITECTURE.md#implemented-identity-boundary).
- Guests and older evaluation users are never removed. Cleanup of the others is by hand.
- Intents 5 and 6 cannot be met with this dataset and the hard budget.
- Not tested: real phones, Safari on a device, a screen reader, a real microphone or speaker.
- After a trade-off is chosen, the reply still carries the cart with the old limit. The page reads the cart again at once, so it is not visible for long.
- Two browsers at once left 1.3 GB of memory on this computer. Run them one after another.
- Everything else is under [Outstanding checks](ROADMAP.md#outstanding-checks).
