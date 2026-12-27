# Nivaala · Twiggy Genie | Start here

New session: [HANDOFF](docs/HANDOFF.md) has the state, the next steps and what must not be touched.

## Current checkpoint · 27 December 2026 IST

**Release 2 is live since 27 December, 18:20 IST: `38a2462`, tag `release-2`, [checked in production](docs/RELEASE.md#release-2-as-it-went-27-december).** Production names `09a4b56` in `/health`: the same application code with the documents of Stage G. The second change of the database password is done and verified on 27 December. Stage G2, the evidence for the evaluators, followed from the branch `stage-g2-evidence`: documents, pictures and one corrected test only. Open: real phones, weather in production, an always-on instance. Release 1 went live on 25 December: `5afe9b9`, tag `release-1`. P7 was built on branch `p7-web`, from verified baseline `b216713`. Design: Prototype A with plain rectangular photos, see [DESIGN](docs/DESIGN.md).

- [x] P7.1 A limit said in chat holds in browsing, cart, preview, approval and MCP (`order_limits`, migration 0006).
- [x] P7.2 Guest visits, access keys, dish comparison, live order events, security headers.
- [x] P7.3 All 15 pages, wired to real data. A new visitor starts empty.
- [x] P7.4 153 server tests and 21 browser tests passed, zero failures or skips, on PostgreSQL 18 and Chrome.
- [x] P7.5 Refinement ("Phase 7.1"): Genie, approval, tracking, home, comparison, sign in, motion. 153 server tests and 38 browser tests passed, zero failures or skips.
- [x] P7.6 Redesign ("Phase 7.1B"): kitchen windows, five-part home, new Explore, dish and kitchen pages, panels that open on request, limit wording, seven new photos. 155 server tests and 50 browser tests passed, zero failures or skips.
- [x] P7.7 Final refinement ("Phase 7.1C"): motion, kitchen signs, version choice, comparison links, safe replacing, Genie ideas and voice, checkout and tracking. 160 server tests and 62 browser tests passed, zero failures or skips. Also run in Firefox and WebKit.
- [x] P7.8 MCP contract, refusals and final regression ("Phase 7.1D"), from `597e06e`. 167 server tests passed. Browser tests: Chrome 63, Firefox 63, WebKit 61 and 2 skipped. Changed: `server/commerce/refusals.ts` (new), cart, orders, evaluation input, Genie's change of kitchen, undo on the site.
- [x] Browser order with the production model (P7.2 in the [roadmap](docs/ROADMAP.md)), once, on this computer. The order was correct, the whole a partial pass. Its four findings are in [EVALUATION](docs/EVALUATION.md#one-browser-order-on-the-production-model-p72).
- [x] P7.2B Those findings and the atomic change of kitchen, corrected without a model. 185 server tests passed. Browser tests: Chrome 65, Firefox 65, WebKit 63 and 2 skipped. Behaviour with a real model is not verified.
- [x] P7.2B accepted by the developer on 24 December.
- [x] P7.2C Corrections after the developer's own test: search, the way back, addresses, estimates, allergen display, filters. No model called. 190 server tests passed. Browser tests: Chrome 83, Firefox 83, WebKit 81 and 2 skipped.
- [x] P7.2C accepted by the developer.
- [x] P7.3 All 40 official intents on GPT-OSS 120B: 33/40 at the first attempt, 34/40 after one permitted repeat, no constraint violations, 53 requests. [Results](docs/EVALUATION.md#gpt-oss-120b-the-production-model-p73). 
- [x] P7.3 accepted by the developer as the baseline.
- [x] P7.3B The corrections from it, without a model: [what changed](docs/EVALUATION.md#corrections-after-the-evaluation-p73b). 212 server tests and 83 browser tests in Chrome passed. The published score did not change, and the real model has not run with the corrections.
- [x] P7.3B accepted by the developer.
- [x] P7.3C Answer text streamed in checked sentences, kitchen cards with their shop front, local database recovered without loss. No model called. 229 server tests passed. Browser tests: Chrome 89 of 89. The 36 affected ones: Firefox 36, WebKit 33, one of its three misses without speech there, two timing misses that the build before also has. Streaming with Groq itself is not verified.
- [x] P7.3D, correction: a price or a time in Genie's answer must be that of the dish it is said about. 241 server tests passed.
- [x] P7.3D, real model: 11 of 13 checks passed on 24 December, A2 and A3 missed, no order without a yes. One reply called a dish "no-allergen".
- [x] P7.3E Corrections of the seven defects from P7.3D, no model called. 153 tests in 15 related server files and 27 in three Chrome files passed, none skipped. The full suites were not run. Not measured with the real model. Accepted by the developer.
- [x] P8 integration on `p8-integration`: P7.3E, 8A and 8B together, and Genie keeps to food. No model called. 305 server tests passed, none skipped, and Chrome 104 of 104, both whole suites on the final code. Accepted by the developer.
- [x] 8C Preference memory from delivered orders, explained and controlled by the person. No model called, migration 0008. 131 server tests in nine files and 56 in seven Chrome files passed on the final code, none skipped. The whole suites were not run. Waiting for the developer's review.
- [x] 8D.1 Hinglish through the whole order, rules in code only. 246 server tests in 23 related files passed, 18 of them new, none skipped. Browser tests and whole suites not run. Not measured with the real model. Accepted by the developer.
- [x] 8D.2 Voice and 8D.3 time of day, no model called, no migration. 258 server tests in 22 related files passed, 30 of them new, none skipped. Chrome: 61 tests in ten related files passed, 8 of them new. The new voice tests also passed in Firefox and WebKit. Microphone and voices were stand-ins. The whole suites were not run. Waiting for the developer's review.
- [x] P7.4A Readiness for the release, without a model: address and city on the server, limits for `POST /api/eval/token`, cleanup of its users by hand, migration 0007, rehearsals of migration and build. 252 server tests passed (241 before), zero skipped. Chrome 90 of 90. MCP rehearsal 15 of 15, catalogue audit 28 of 28, scripted evaluation 38/40 as before.
- [x] P7.4A accepted by the developer on 24 December.
- [x] 8C and 8D accepted by the developer on 25 December.
- [x] REL-1, release check without a model: Release check on `7d62d7a`, 25 December, scripted model only: 373 server tests passed, none skipped. Chrome 113 of 113, Firefox 113 of 113 and WebKit 110 with 3 skipped, before the allergen fix; the same 113 in Chromium after it. MCP rehearsal 15 of 15, catalogue audit 28 of 28, scripted evaluation 38/40. Typecheck and clean build passed. Migrations 0006 to 0008 rehearsed together. One correction, of allergen wording. Waiting for the developer's review.
- [x] REL-1 accepted by the developer at `5447db9`.
- [x] R1, real model on the candidate: 8 of 10 checks passed at the first attempt with GPT-OSS 120B, 17 requests, 29,498 tokens, no breach of diet, allergens, price, cart or consent. Misses R5 and R7.
- [x] R1 accepted by the developer at `f02ab6c`. Its four defects are corrected.
- [x] R1b, retest with the real model: 4 of 4. One lost constraint found and corrected: 391 server tests passed, none skipped, and 113 of 113 in Chrome. Typecheck and build passed.
- [x] R1c, vegetarian gate with the real model: not passed, a choice was lost after a bare "yes". Corrected: 403 server tests passed, none skipped, and 113 of 113 in Chrome. Gate R1d then passed, all six messages.
- [x] Pull request 1 green in CI. Neon backed up read-only, restored and compared row for row.
- [x] Production release by [RELEASE](docs/RELEASE.md).
- [x] Migrations 0006, 0007 and 0008 on Neon, 25 December. Old rows identical, the old release works with them.
- [x] Render settings, merge into `main`, smoke tests. Open from them: one false "cheapest" and a Hinglish search that Groq's limit refused.
- [x] 8E.1A Kinds of food, recommendations, budgets, isolation and city, from the owner's production test. No model called, no migration. 432 server tests passed, none skipped. Chrome 111 of 117, the other six corrected and passed. Not deployed. Accepted locally.
- [x] 8E.1B Names, presentation, voice and provider limits. No model called. Migration 0009 is new and **not** on Neon. 437 server tests ran, none skipped: 436 passed and the last, which expected the old order of reasons, passed after its correction. Chrome: 121 of 123 in the whole run, the other two were corrected in the tests and passed, 84 ran again on the final code, and the outage test passed. Typecheck and build passed. Not deployed. Accepted locally at `1af92f7`, open checks unchanged.
- [x] 8E.2 Meal builder. No model called, no migration. 454 server tests passed, none skipped. Chrome: all 126 passed in three parallel parts on the final code, 3 of them new, and the outage test passed. Typecheck and build passed. After the server run only one style and one line of the site changed. Not run: Firefox, WebKit, the real model. Not deployed. Accepted locally at `cf8d1e6`, open checks unchanged. CI passed on the branch.
- [x] 8E.3 Weather. No model called, no migration. 476 server tests passed, none skipped. Chrome: 128 of 129 in the whole run, the last, a contrast finding on the new line, corrected and passed. After the last corrections 18 related ones and the two that run after the others passed again. Typecheck and build passed. Six real requests to Open-Meteo, one for each city, all answered. Not run: Firefox, WebKit, the real model. Not deployed. Waiting for the developer's review.
- [x] Rotation of the database credential, by the developer. Second change done and verified on 27 December.
- [x] 8E.3A Corrections from the [independent audit](docs/INDEPENDENT_AUDIT.md), accepted by the developer at `ec00e33` with its documented limits. 505 server tests passed, none skipped. Chrome: 134 of 135 in the whole run. The last one expected no answer with the model down, which this phase changed on purpose, and passed after its correction. After the last corrections of wording and layout all 505 and the browser tests of the changed parts passed again. Typecheck and build passed. No request to the model, no migration, nothing deployed. Not run: Firefox, WebKit, the real model, real phones. Every finding with its state is in the [roadmap](docs/ROADMAP.md#audit-corrections-8e3a). Group ordering comes after it.
- [x] 8E.4 Group ordering, accepted by the developer as the foundation at `9449f01`. 529 server tests passed, none skipped, and all 140 in Chrome (138 in two parallel parts and the two outage tests after them), both after the last change of behaviour. Then one icon was removed, and the five group tests passed again. Typecheck and build passed. Migrations 0009 and 0010 were rehearsed on a local database at 0008. No request to the model, nothing on Neon, nothing deployed. Not run: Firefox, WebKit, the real model, real phones. Every requirement and what is not finished: [roadmap](docs/ROADMAP.md#group-ordering-8e4).
- [x] **8G Multi-kitchen planning, waiting for the developer's review.** Planning only, no migration. Targeted server tests, Chrome tests, typecheck and build passed. The last planned feature.
- [x] 8F Smart repeat, safety receipt and surprise, accepted at `ab952c6` with its documented limits. 367 server tests in 28 affected files and 12 Chrome tests passed, typecheck and build passed. Migration 0012 is new and not on Neon. No request to the model, nothing deployed. The full suites are left for the final check.
- [x] 8E.4B Group planning, accepted at `a46b083` with its documented limits. 553 server tests passed, none skipped, and all 142 in Chrome (140 in two parallel parts and the two outage tests after them). Typecheck and build passed. Migration 0011 was rehearsed on a local database at 0010 that held a group, and changed no row. No request to the model, nothing on Neon, nothing deployed. Not run: Firefox, WebKit, the real model, real phones. Every requirement and what is not finished: [roadmap](docs/ROADMAP.md#group-planning-8e4b).
- [x] **9B.2 Second review of the owner, waiting for acceptance.** Planner, start of a group, layout of Genie's answers, voice controls, receipts. All 57 server test files and the Chrome specs passed, in parts, the two outage specs only after CI had failed on them and the tests were corrected. No migration, no request to the model, nothing deployed. [Findings](docs/FINAL_ACCEPTANCE_REGISTER.md#part-1b-the-owners-second-review-phase-9b2).
- [x] **9C Third review of the owner, waiting for acceptance.** Requests read with words from the menus, relevant alternatives, an address before every order, corrected pages, six cities. 724 server tests and 167 Chrome tests passed, none skipped. Held-out requests without a provider: 281 → 405 of 486 at the first run. No migration, no request to the model, nothing deployed. [Findings](docs/FINAL_ACCEPTANCE_REGISTER.md#part-1c-the-owners-third-review-phase-9c).
- [x] **9D Final corrections, waiting for the owner's acceptance.** One reading of a message for every handler, one yes for all kitchens of a plan, who eats and who pays in a group, whose limit it is, no way past an address in another city, histories, low screens. 756 server tests and 174 Chrome tests passed, none skipped; the 16 tests of the group and acceptance specs also in Firefox and WebKit. Held-out conversations without a provider: 367 → 516 of 570 at the first run (90.5%, target 95% missed), no safety violation. Migration 0015, not on Neon. No request to the model, nothing deployed. [Findings](docs/FINAL_ACCEPTANCE_REGISTER.md#part-1d-final-corrections-phase-9d).
- [x] **Stage A before the baseline, 27 December, waiting for the owner's decision.** The planner's limit holds until the receipt, more towns are noticed in an address, dish identity is tested, migrations 0009 to 0015 and the way back are rehearsed on copies of production. Ten requests to the genuine model found faults in our own rules, corrected in Stage B: [list](docs/ROADMAP.md#before-the-baseline-stage-a-27-december).
- [x] **Stage B, Genie before the baseline, 27 December, waiting for the owner's decision.** The faults of the diagnosis are corrected, with a model and without. 788 server tests passed, none skipped. 175 browser tests in Chrome passed before the last two corrections, of a price range and of words a model copies, and run again in CI. Independent bank, first run on the 200 validation questions without a model: 112 → 147, no request to a genuine model. [Numbers](docs/EVALUATION.md#genie-before-the-baseline-stage-b).
- [x] **Stage C1, diagnostic with the genuine model, 27 December, waiting for the approval of the baseline.** Ten requests, five conversations: three as expected, one wrong and one answered without the model. Both causes and two found offline are corrected. 791 server tests passed, none skipped; the browser tests run in CI on this commit. [Result](docs/EVALUATION.md#release-diagnostic-with-the-genuine-model-stage-c1), [release commands](docs/RELEASE.md#the-baseline-release-exact-commands).
- [x] **Stage D, the owner's corrections, 27 December, waiting for the owner's acceptance.** All 26 are decided in the [register](docs/FINAL_ACCEPTANCE_REGISTER.md#part-1e-corrections-before-the-baseline-stage-a-27-december). New: everybody in a group follows its order and reads its receipt. Deferred: Hindi speech. The owner's review added two, corrected: My food and Menu apart in a group, and choosing one's own dishes in the planner. Both accepted on `45776eb`. Then small words and amounts (D-03 to D-06), accepted at `53d5ec2`, and the last corrections of Home and Genie (D-07 to D-10), waiting for the owner. The owner's test with the genuine model found four more (D-11 to D-14: replacing one of several, refused requests, reading aloud, counts of tokens), corrected without a further request. All accepted by hand on `8ffb6b8`, frozen since. [Final evaluation](docs/EVALUATION.md#final-evaluation-stage-e): official 40 at 32/40 without a violation, held-out 200 at 91/200 without a model, MCP 410 of 411. One critical defect (E-01) is open. Targeted tests here, the whole suite in CI.
- [x] **Stage E2, corrections of the final evaluation, 27 December, waiting for the decision on the release.** E-01, E-03, E-04 and E-07 corrected, E-02 halved on unseen sentences and not closed: [register](docs/FINAL_ACCEPTANCE_REGISTER.md#the-corrections-of-stage-e2-27-december), [numbers](docs/EVALUATION.md#corrections-of-stage-e2). Three requests to the genuine model.
- [x] **Stage E3, final safety release gate, 27 December, waiting for the decision on the release.** What is said about a food and not understood is asked about by default. Unseen: 2 of 18, then 0 of 16. Approvals checked on carts and orders in three modes. [Results](docs/EVALUATION.md#final-safety-gate-stage-e3).
- [ ] Real phone and microphone.
- [ ] After the release: the remaining features in the order of the [roadmap](docs/ROADMAP.md#remaining-work).

### P6e

**P6e backend readiness: LIVE VERIFIED** on `5878c54`, from verified baseline `58f90ce`. An independent audit found 14 gaps (N1 to N14) that earlier tests missed. See [release evidence](docs/CHANGELOG.md).

- [x] P6e.1 N1 to N5 and N7 to N14 fixed with tests. Every finding is listed in the [roadmap](docs/ROADMAP.md#backend-readiness-findings-p6e).
- [x] P6e.2 143 passed, zero failures or skips on PostgreSQL 18 (124 before). Migration 0005 adds one column.
- [x] P6e.3 15 of 15 rehearsal tasks through a real MCP client on a local server. Inspector 2.20.0 rerun.
- [x] P6e.4 "For two" is asked about and marked. The 38/40 keeps its old rules, with the limit disclosed.
- [x] P6e.5 Provider switch tested with scripted failures and one real Gemini conversation.
- [ ] Production fallback stays off. The free Gemini terms forbid personal data. Cloudflare's terms fit, but its model is not qualified.
- [x] N6, personal MCP tokens, built in P7.
- [ ] Hosting is decided in P10.

## Previous checkpoint · 22 December 2026 IST

**P6d COMPLETE and handed off. The official run on the production model is pending quota**, implementation release `1f521ac` from verified baseline `380256d`. See [results](docs/EVALUATION.md) and [evidence](docs/CHANGELOG.md).

- [x] P6d.1 A stated limit changes in one transaction. An interruption cannot lose cart lines.
- [x] P6d.2 Reusable runner for all 40 intents: real chat API and MCP, new user each time, resume, quota stops, strict marking.
- [x] P6d.3 Benchmark grading corrected and rerun on a real model.
- [x] P6d.4 All 40 intents on Gemini 3.5 Flash-Lite: 38/40, no violations. Misses are 5 and 6.
- [x] P6d.5 123 passed, zero failures or skips on PostgreSQL 18. Both CI jobs passed.
- [x] `AI_DAILY_CALLS=90` set on Render by the developer.
- [x] Pilot and all 40 intents on GPT-OSS 120B (P7.3).
- [x] "I want prawn curry" on Render with the production model (P6e).
- [x] Developer decided on 22 December: the profile budget stays a hard ceiling. Users may edit it in their profile. The AI never raises or bypasses it.
- [x] P6d.6 Follow-up: Genie answered "up to ₹5000" to a user with a ₹500 profile. The ceiling still held, but the reply was false. It now says that only the user can change the budget. 124 passed, zero failures or skips.
- [x] P6d.7 Every open check and P7 dependency is in one place in the roadmap.

Read [Phase 7 dependencies](docs/ROADMAP.md#phase-7-dependencies), [DESIGN](docs/DESIGN.md) and the [feature checklist](docs/ROADMAP.md#feature-checklist). Open checks are in [one list](docs/ROADMAP.md#outstanding-checks). GPT-OSS 120B stays the production model.

**P6c LIVE VERIFIED in part**, implementation release `a4e255b23ad607766eba6dcc7a0f1a6dfc30997e` from verified baseline `0d0bdea`. One real-model Hinglish order, tracking and cancellation passed on Render on `9cfaf9e`. The last fix is tested but not seen with a real model, because Groq's daily requests ran out. See [evidence and limits](docs/CHANGELOG.md).

- [x] P6c.1 Benchmarks stop before they use production quota.
- [x] P6c.2 Failed searches give the real reason and safe suggestions, in REST, MCP and Genie.
- [x] P6c.3 One question when an item, number or meaning is missing. Nothing changes until it is answered.
- [x] P6c.4 "Another", "cheaper", "less spicy", "faster", "previous one" and "skip that restaurant" use saved results.
- [x] P6c.5 A preview opens only when the user asks to order.
- [x] P6c.6 Plain searches take one model call and follow-ups take none. Code-written text is English or Hinglish.
- [x] P6c.7 Prices, times and claims in model text are checked.
- [x] P6c.8 Tracking and cancelling in chat through the same MCP tools.
- [x] P6c.9 Streamed tool events and checked text. JSON is unchanged. Conversation list for P7.
- [x] P6c.10 Hostile menu text, hostile messages, outages and the daily limit are tested.
- [x] P6c.11 116 passed, zero failures or skips on PostgreSQL 18 after a clean install.
- [x] Confirm "I want prawn curry" with the real model on Render (P6e).
- [ ] Core scenarios on GPT-OSS 120B after P6c, about 15 calls.
- [x] Developer set `AI_DAILY_CALLS=90` on Render.

**P6b LIVE VERIFIED**, implementation release `d76b98953345609ffc7972fba023f5045f8fd560` from verified baseline `2f23f9015c5d71b54453c07beb87db61c3c5a60e`. Production runs GPT-OSS 120B on Groq, verified with one real-model order on `646a2be`. Seven models ran through the real controller, MCP and PostgreSQL. See the [comparison](docs/BENCHMARK.md) and [release evidence](docs/CHANGELOG.md).

- [x] P6b.1 Reproducible benchmark with 17 scenarios, graded from tool results, cart and orders.
- [x] P6b.2 No policy violation by any model. GPT-OSS 120B on Groq is recommended as primary. Fallback stays off.
- [x] P6b.3 Per-turn overhead found and fixed. Short rate limits, malformed calls and model-written previews are handled in code.
- [x] P6b.4 98 passed, zero failures or skips on PostgreSQL 18 after a clean install.
- [x] P6b.5 The local `GENIE_STATE_KEY` recovers a pending approval across a process restart. Missing and wrong keys ask for a new preview.
- [x] Developer approved GPT-OSS 120B on Groq and configured it on Render. Fallback stays off.
- [x] Render `GENIE_STATE_KEY` verified. A preview made on `0671261` was approved after a deployment replaced the process with `646a2be`.
- [ ] Qualify `@cf/openai/gpt-oss-120b` with the core scenarios after the allowance resets at 00:00 UTC (05:30 IST). Fallback stays off until it passes.

**P6a LIVE VERIFIED on Cloudflare** on implementation release `50abfe66f7dd6e85f117e63e890924d5d9bc2599` from verified baseline `da449ce0c111ec04276f47672272fec4d9e91cfe`. Genie completes real-model orders through the authenticated MCP client. See [evidence and limits](docs/CHANGELOG.md).

- [x] P6a.1 Adapter handles text, several calls, tool results, quoted numbers, lists and objects, and Gemini signatures. Fallback stays off.
- [x] P6a.2 `POST /api/chat` acts on the signed-in user's own cart through a two-minute server-side bearer.
- [x] P6a.3 Consent, two-stage approval, stated limits and recovery are enforced in code.
- [x] P6a.4 Confirmation references are encrypted at rest. Commerce still verifies digests.
- [x] P6a.5 97 passed, zero failures or skips on PostgreSQL 18. Both CI jobs passed.
- [x] P6a.6 Migration 0004 applied to Neon. Existing row counts unchanged.
- [x] P6a.7 Three real-model journeys, simultaneous approvals at INR 3,430 and the MCP smoke passed on Render.
- [x] `GENIE_STATE_KEY` set on Render by the developer. Behaviour check pending under P6b.
- [ ] Gemini verified locally only. It timed out in several turns.

**P5b LIVE VERIFIED** on implementation release `0078d6567f74c087dc7ff7d3b782ab943251a0a0` from verified baseline `20a084601c5f0e13a390d004f35549177b631200`. Follow-up hardening of MCP compatibility and search recall. P5 evidence below is unchanged. See [findings and limits](docs/CHANGELOG.md).

- [x] P5b.1 `add_to_cart` publishes one flat object schema. The strict operation rules still run on the server.
- [x] P5b.2 Argument descriptions, visible ranges and allowed values, server instructions, field-level validation errors and `next_offset`.
- [x] P5b.3 Shared REST and MCP word matching for plurals, word order, filler and declared diet. Literal matches unchanged.
- [x] P5b.4 75 passed, zero failures or skips on PostgreSQL 18, plus official Inspector 2.20.0 and seeded SDK smoke on loopback.
- [x] P5b.5 Cold start diagnosed. No infrastructure changed.
- [x] P5b.6 Both CI jobs passed. Render served the implementation SHA and passed live search checks, SDK smoke and Inspector.

**P5 LIVE VERIFIED** on implementation release `6a93fbc62eeb2715d5d342f4e9f12a8eae39253b` from verified baseline `bc3dc5940e77f50456ee69a2fdb8f9c20a5c5652`. See [release evidence](docs/CHANGELOG.md).

- [x] P5.1 Official SDK 1.32.3, Node 24, Zod 4 and Express compatibility.
- [x] P5.2 Stateless Streamable HTTP at `/mcp`, including initialization and notifications.
- [x] P5.3 Evaluation bearer authentication on every request and owner isolation.
- [x] P5.4 Strict inputs and structured output schemas for eight tools.
- [x] P5.5 Catalogue search, menu, bounded pagination and safe projections.
- [x] P5.6 Shared persistent cart and policy-preserving edits.
- [x] P5.7 Preview, explicit staged placement and duplicate recovery.
- [x] P5.8 Owner-scoped tracking and cancellation.
- [x] P5.9 Sanitized transport and business errors.
- [x] P5.10 Official SDK client over compiled HTTP and disposable PostgreSQL. 68 passed, zero failures or skips.
- [x] P5.11 Official Inspector 2.20.0 verified local and deployed Streamable HTTP, negotiated 2025-11-25 and exercised all eight tools.
- [x] P5.12 Both implementation CI jobs passed. Render served the implementation SHA and passed SDK smoke, including staged checkout and retry recovery. Evidence is recorded in CHANGELOG.

P3 independent review confirmed Actions and public probes only. Independent source and authenticated checks remain pending for P3 and P4. REST callers control their own consent.

## Feature handoff

Read the [feature checklist](docs/ROADMAP.md#feature-checklist) alongside the current phase. For every affected row, verify the existing code before editing. Update status and add a test name or release check when handing off. Keep unresolved rows visible with the next phase or an explicit deferral reason. A working API alone does not complete a chat or browser feature.

## Start a session

Paste the following into any coding assistant with repository access.

> Read PROJECT.md first. Run node scripts/status.mjs and compare the checkpoint with the current branch, recent commits and working changes. Read the relevant roadmap row and linked specification, then inspect the actual implementation and tests. State what is verified and what is missing. Work on the first incomplete task only. Preserve unrelated edits. Run relevant checks and report results, including anything skipped. Refresh the checkpoint and AI log before handoff. Explain one engineering decision for my walkthrough. Never print secrets or assume a live test passed.

A Markdown file cannot force every assistant to load it. Use this prompt every time. A chat without repository access needs the current checkpoint, sanitized Git status and relevant source files. Never upload .env, real profiles, credentials or private logs.

| Question | Where to look |
|---|---|
| What works and how do I run it? | [README](README.md), [Setup](docs/SETUP.md) |
| What comes next and how will we verify it? | [Roadmap](docs/ROADMAP.md) |
| How do services, policy and persistence work? | [Architecture](ARCHITECTURE.md) |
| What can clients send and receive? | [MCP](docs/MCP.md), [API](docs/API.md) |
| How is it deployed? | [Deployment](docs/DEPLOYMENT.md), history in [Release](docs/RELEASE.md) |
| What should users see and feel? | [Design](docs/DESIGN.md) |
| How does Genie score on the official intents? | [Evaluation](docs/EVALUATION.md) |
| What did AI suggest and how was it checked? | [AI usage](docs/AI_USAGE.md) |

## Work without losing changes

1. One active writer per working folder. Save open buffers first. Check Git status, recent commits and both diffs. Review changed paths before reading a diff that might contain secrets. If documentation disagrees with code, run a focused check and record the discrepancy. The challenge contract governs required behaviour.
2. Define one observable outcome. Inspect existing tests, add a failing example for a bug, make the smallest useful change and run focused plus regression checks. Do not mark mocks as live. Record unresolved assumptions explicitly.
3. Update only affected documents. Replace the current checkpoint above, leaving this workflow intact. Keep the previous verified base SHA, task, changed paths, checks and first unfinished action together. Git history stores earlier checkpoints.
4. The developer grants standing authorization for routine milestone staging, commits, pushes to `origin/main` and CI verification within Nivaala. Review changed paths and contents, run the relevant checks, stage intended files by name and inspect the staged snapshot for credentials, private environment files, datasets, dependencies and build output. Preserve unrelated changes. Create a conventional commit and push normally. Never force push, rewrite history, delete branches or discard existing work.
   Before every commit, run `git var GIT_AUTHOR_IDENT` and `git var GIT_COMMITTER_IDENT`. Confirm both match Dhanush R S and the verified email configured for GitHub account `dhanushgowdars`. If either differs, stop before committing and report the mismatch. Preserve the configured identity.
5. On interruption, mark partial work and failing tests. Save a recoverable local work-in-progress commit on a development branch before moving machines, and transfer it securely. Do not call a partial feature complete.
6. Monitor GitHub Actions for the exact pushed SHA until completion when accessible. Diagnose failures, verify the fix locally and push a corrective commit. Before handoff, compare local HEAD with remote main and check the working tree. Report the final SHA, CI conclusion or access blocker, local checks, any unrelated changes and the next pending milestone.

## Handoff format

- Task / date / branch / verified base SHA
- Changed files and user-visible behaviour
- Commands run with observed totals, failures and skipped live checks
- Decisions, unresolved issue and next exact action
- Acceptance test for the next action and one walkthrough explanation
