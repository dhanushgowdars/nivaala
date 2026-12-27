# AI usage and verification

Most of the code, tests and documents of Nivaala were written by AI assistants. The owner, who is the developer named below, set the scope and the rules, tried the product by hand, decided what was kept, and approved the releases and the migrations of production.

| Date | Who worked | On what |
|---|---|---|
| 21 December | ChatGPT and Codex | Plan, provider adapter, probes, first server (P1a) |
| 22 December | Codex, then Claude Code | P1b to P5: accounts, catalogue, cart, orders, MCP. P5b to P6d: hardening, Genie, model comparison, evaluation |
| 23 December | Claude Code | P6e and P7: audit of the backend, website |
| 24 December | Claude Code | P7.1 to P7.4A, 8A to 8C: search, streaming, safety, official evaluation, memory, live tracking |
| 25 December | Claude Code, a separate session for the audit | 8D, Release 1, 8E.1 to 8E.4B: Hinglish, voice, meals, weather, audit corrections, groups |
| 26 December | Claude Code | 8F to 9D: [below](#26-december-2026--8f-to-9d) |
| 27 December | Claude Code | Stages A to G2, Release 2: [below](#27-december-2026--stages-a-to-g-and-release-2) |

Claude Code ran with the model Claude Opus 5.6. The model inside the product is another one, GPT-OSS 120B on Groq. The entries below are the detailed notes, not in strict order of time.

On 23 December 2026, Claude Code (Claude Opus 5.6) audited the backend at `58f90ce` without changing it, then implemented P6e after the developer approved the scope. Its own evaluation from the day before had a blind spot: "for two" ordered one plate and passed. The developer asked for the old score to stay, with the limit disclosed. Claude rejected enabling Gemini as a production fallback after reading the free terms, although the switch works. Its first location check used distance alone, which would have accepted Mumbai coordinates for Pune, so the nearest city must match too. Two rehearsal tasks failed first because the script was wrong, not the server. One design explanation: only thinking may be repeated on another provider, never an action.

While documenting the developer's budget decision, Claude Code checked the claim against the code and found a reply that contradicted it. The rule held in the cart but not in the wording. One design explanation: a guardrail needs a true explanation as well as a refusal, or the user plans around a limit that does not exist.

On 22 December 2026, Claude Code (Claude Opus 5.6) implemented P6d. It chose one new cart operation over saving and restoring lines, because only a single transaction removes the moment when the cart is empty. Reading real transcripts again found what scores did not: intent 5 failed for a reason of our own besides the one in the dataset. Its first version of the run file could not be reopened after a crash, and a test caught that. Its first marking rule treated a refusal as compliant for allergens but not for price. That was made consistent before the published run. The runtime model was Gemini 3.5 Flash-Lite with synthetic users. Groq was out of quota, so there is no result for the production model. One design explanation: the simulated customer and the marking are separate modules, so expected outcomes cannot leak into the conversation, and a test fails if they are read while it runs.

On 22 December 2026, Claude Code (Claude Opus 5.6) planned and implemented P6c after the developer approved seven decisions. The developer deferred menus in other cities and kept streaming and fact checks in scope. Claude first loosened the shared argument normalizer for empty values. An existing test rejected that, so the change was moved to the conversation path only. Reading a production transcript showed a correct refusal without alternatives, which no test had caught. Checks: 116 tests on disposable PostgreSQL, Inspector, both CI jobs, one real order on Render and MCP smoke. Real-model coverage is small because free quota ran out. See CHANGELOG.

On 22 December 2026, Codex integrated the official MCP SDK 1.32.3 with the existing Express and PostgreSQL services. It selected the v1 initialization handshake for external client compatibility and used explicit SDK tool registration handlers so operation-specific schemas and refusal results remain visible. Verification used the official SDK client and a disposable PostgreSQL database. See CHANGELOG for separate Inspector, deployment and production evidence.

The Inspector CLI ran under temporary Node 24.24.0 because Inspector 2.20.0 requires a later Node 24 patch than the installed 24.19.0. Codex corrected an expanded revocation test to assert the SDK error's numeric code, then reran the full PostgreSQL suite. GitHub author attribution was checked using commit metadata after push.

Record meaningful contributions with an actual date, tool, accepted and rejected suggestions, checks, unresolved limits and a commit reference when available. Keep the README summary accurate. Never include secrets or personal prompts.

| Date | Assistance | Decision and verification |
|---|---|---|
| 21 Dec 2026 | ChatGPT and Codex planning and starter | Adopted one shared provider boundary and repository handoff. Dropped separate assistant-specific files. Reviewed the challenge dataset and validated counts. |
| 21 Dec 2026 | Gemini 3.1 Flash-Lite runtime probes | Developer logged three English successes. Two 503s and one local timeout on a repeated Hinglish request leave its quality unknown. No assumption about the cause. |
| 21 Dec 2026 | Cloudflare Llama 3.3 70B runtime probes and AI-assisted diagnosis | The two search cases returned quoted booleans and integers. Retained strict scoring, added field-specific conversion, tested false and rejected invalid types. Developer observed 18 offline passes and 4/6 raw, 6/6 normalized on a live rerun. No live provider switch tested. |
| 21 Dec 2026 | Codex documentation and comparison runner | Added paired single-turn prompts, independent provider selection, status command and four offline tests. 22 passed in the packaging workspace. Developer subsequently verified 22/22 locally. Full application verification pending. |
| 21 Dec 2026 | Cloudflare and Gemini paired checks with Codex-assisted reporting | Baseline a0624d0. Developer ran both providers independently. Cloudflare 7/12 raw and 12/12 normalized, mean 2.13 s. Gemini returned two 503s, ten skipped. Retained strict scoring and chose Cloudflare for development. Keep backup disabled until verified. |
| 21 Dec 2026 | Codex implemented P1a on base `61e5472` | Split Express composition from startup so real HTTP tests can use ephemeral ports. Kept provider ESM and environment files intact. Verified clean npm install, typecheck, build, 27/27 offline tests, dataset audit and both dev and production health checks on Windows. No live model calls. Hosted HTTPS and the expanded remote CI run remain pending. |

### 27 December 2026 · Stages A to G and Release 2

The owner ordered each stage, tried the review site by hand with the genuine model, froze the application, and decided on the release. Claude Code (Claude Opus 5.6) did the work.

- **Before the freeze (A to D).** Ten requests to the genuine model were spent on finding causes, not on a score. Three of five faults turned out to be in our own rules and not in the model, and were corrected there. The owner's review brought 26 corrections and, later, 14 more findings (D-01 to D-14).
- **Final evaluation (E).** On the frozen candidate: official 40 with the genuine model 32/40, no violation. It was lower than the 33/40 of 24 December and stands as it came out. The evaluation found an allergy said in Hindi that was not kept. That stopped the release.
- **Corrections and safety gate (E2, E3).** The first unseen set still let restricted food through in 2 of 18 cases, so the approach was changed: what is said about a food and not understood is asked about. A new unseen set had 0 of 16. Sets that had been read by then count as regression tests and not as accuracy.
- **Release 2 (F).** Backup, rehearsal on a copy, migrations, merge, smoke tests with six requests to the genuine model. Every step that changes production waited for the owner's approval.
- **Documents (G).** Written by Claude Code from the code and the evidence. The owner reviews them before the merge.
- **Evidence for the evaluators (G2).** The owner asked that every result name its build, its device and its date. Claude Code went through the records again and set them apart. Where no record exists, as for a real phone, the documents say so.

Mistakes of the assistant that were found on the way: a test that needed the challenge data failed in CI, where the data is absent. An allergy test read the build and failed where there was none. The API document still described a group checkout that 9B had replaced. A privacy test looked for three digits in a whole answer and failed in CI when a random identifier happened to contain them; it now looks for the disclosure itself and is checked with examples of both kinds.

Not checked: real phones, real microphones, Claude Desktop and Cursor as clients. The official 40 did not run again on the released code. One design explanation: a list of known refusals can never be complete, so an unknown one has to lead to a question and not to a dish.

### 26 December 2026 · 8F to 9D

Claude Code (Claude Opus 5.6) built repeat, safety receipt and surprise (8F), compared plans of several kitchens (8G) and joined them to Genie (9A). Then the owner reviewed the product by hand three times, and each review became a phase of corrections: 9B, 9B.2 and 9C. 9D held the last ones: one approval for all kitchens of a plan, and who eats and who pays in a group. No request was sent to a real model on this day.

A held-out set of conversations was written and frozen before Genie was changed in 9D. It was read while faults were being corrected, so a second one was made. That one gave 90.5% at its first run, below the target of 95%, and the number was kept. The owner decided what each finding meant and accepted phase by phase, with the limits written down.

### 26 December 2026 · 9B

The owner tested by hand and wrote down what failed. Claude Code (Claude Opus 5.6) reproduced each point first, then corrected it in five commits. Reading the owner's local conversation showed causes that the tests had missed: a limit of an earlier search used for another plan, a time limit that outlived its question, a city without a single dessert. Pictures of the pages showed a plan written twice. The rehearsal of the pilot found a false "Order placed." Not checked: the real model, real voices, a real phone, the deployed site.

### 25 December 2026 · 8E.4B

The developer accepted 8E.4 as a foundation and ordered real group planning on top, with its requirements: bounded rules, no model calls, nothing chosen for anybody, less exposure of private limits. Claude Code (Claude Opus 5.6) designed and wrote it with its tests.

Found while looking at plans for the real menus: a shared dish was never offered, because each person got a side of their own. In a group a side is now something to share. Found by reading the own work again: a dish was refused to one person because of another person's allergy. Pictures of the page showed that suggestions did not list allergens. Not checked: the real model, a real phone, the deployed site, and whether people like the proposals.

### 25 December 2026 · 8E.4

The developer ordered group ordering with its requirements and limits: core first, no model calls, no production data, no deployment. Claude Code (Claude Opus 5.6) designed and wrote it with its tests.

Rejected on the way: a second place to approve, in the group itself, because one checkout is easier to trust than two. Letting everybody add shared food, because it spends other people's money. Found by reading the own work again: an idea for two people named an amount that gave the other person's limit away. The first full run failed in 27 tests because the shared test database lacked the new migration, which also shows what happens if the code is deployed before it. Not checked: the real model, a real phone, the deployed site.

### 25 December 2026 · 8E.3A

A separate Claude Code session (Claude Opus 5.6) audited `26a8748` without changing it. The developer accepted the audit and ordered the corrections, their priority and their limits: no model calls, no production data, no broad refactoring. Claude Code made them with the audit's cases as regression tests.

Rejected on the way: reading "a plate of dosa under ₹300" as a limit of one dish, because an older test rightly calls it unclear. The first full run found eight tests without their own database and one real mistake. A measurement that counted "too many messages" as an answer was corrected before its numbers were used. Not checked: the real model, a real phone, the deployed site.

### 23 December 2026 · P7

Claude Code (Claude Opus 5.6) made two working prototypes and then built the browser app. The developer reviewed both and overruled its first plan: Prototype A instead of B, plain photos instead of arch shapes, and conversation instead of a fill-in sentence. The developer also asked for the safety gap between chat and checkout to be closed on the server. Checked by automated server and browser tests and by reading screenshots. The tests found faults in Claude's own code, listed in the changelog. No production model calls were used.

### 23 December 2026 · P7 refinement

The developer wrote the request and approved the visual direction. Claude Code (Claude Opus 5.6) made the changes, looked at screenshots at eight widths and corrected what they showed, such as a repeated button on desktop and a header that overlapped at 320px. It left out suggestions that would slow reading, listed in [DESIGN](DESIGN.md#motion). The model behind Genie was scripted throughout, so no production quota was used. No image was generated.

### 22 December 2026 · P5b hardening

Claude Code (Claude Opus 5.6) independently reviewed the project, then implemented P5b with the developer's approval. Kept the existing cart union as the authority and added a flat published schema. Chose fallback word matching over stemming or embeddings so existing results stay identical. The review had suggested the root `anyOf` could block outside models. Both configured providers accepted it, so the changelog limits that claim to Anthropic's documentation. One new test wrongly expected "food" to match nothing. It already matches Seafood literally, so the test was corrected and the behaviour kept. The developer declined a budget override, paid hosting and keep-alive for now.

## Repeatable entry

Record the task and change, why the developer kept or rejected it, commands run, observed evidence, remaining uncertainty and one design explanation. For provider comparisons record model ID, date, tested revision, raw and normalized scores, latency, errors and skips. Separate offline, live synthetic and official evaluation results. Do not substitute tool argument scores for completed orders.

### 22 December 2026 · P1b PostgreSQL integration

Codex reviewed and applied the prepared patch on e00985a. Added pooled endpoint validation and redacted malformed migration URL errors. Strict application type checks remain enabled. TypeScript skips dependency declarations because Drizzle includes optional drivers. On Windows, npm ci, typecheck, 32 tests, build and data audit passed. Neon deploy confirmed PostgreSQL only. The direct endpoint matched Neon metadata, but Windows DNS refused resolution. The direct query failed before connection and the compiled check returned /health 200 and /ready 503. CI uses isolated PostgreSQL 17. Render verification remains pending.

At `91ae6d8`, the developer authorized temporary Google DNS resolution of the two hostnames. In that process the compiled Neon check passed both endpoints with HTTP 200 and the direct migration connection passed SELECT 1. A subsequent standard Windows run still returned /ready 503. The temporary resolver was confined to the diagnostic process.

### 22 December 2026 · P1c

Codex implemented account services, validation, Drizzle migration, HTTP and database tests and CI. Separate digest tables prevent evaluation credentials from opening browser sessions. Local clean installation, typecheck, all 37 tests, production build, compiled HTTP checks and dataset audit passed. Replayed the migration on disposable PostgreSQL 18 and verified the production Neon target before applying it with temporary DNS. Render probes both returned 200 before rollout. No confirmed cold start or MCP trial. Four moderate development findings trace to Drizzle Kit's nested esbuild server. Production audit found zero. Avoid the suggested breaking downgrade and recheck upstream fixes.

## 22 December 2026 · Phase 2

Codex inspected the official JSON, proposed the Drizzle migration, transactional seed, filters, ranking, HTTP handlers and synthetic tests. Validation included disposable PostgreSQL, compiled HTTP tests, the official audit and linked Neon migration and replay. Actual spice levels include zero. Descriptions stay out of search responses. No inference or expected intent answers drive recommendations.

### 22 December 2026 - P3

Codex implemented and reviewed profile locking, persistent cart edits, policy responses, spice bounds, migration and tests. Reused P2 compatibility checks. Corrected a test helper call that sent a GET body. Verified replay and 51/51 PostgreSQL-enabled tests, including forced replacement failure, plus two local official dish checks. See [history](CHANGELOG.md) for rollout evidence. Independent verification pending.

### 22 December 2026 P4

Codex extracted shared locked basket validation, implemented staged checkout, retry recovery and timestamp simulation. Compiled HTTP tests exposed a raw timestamp returned as text. Explicit Date conversion fixed expiry. Verified typecheck, build, migration replay, 61 tests without skips, data audit and local REST D2114 (INR 272, 20 minutes) and D0076 x10 (INR 3430). Verified linked Neon metadata and history before applying 0003. Codex checked both Actions jobs, Render revision and two simulated production orders through cancellation and delivery. See CHANGELOG for evidence. No M6 or independent authenticated evidence claimed.

### 22 December 2026 · P6b

Claude Code (Claude Opus 5.6) built the benchmark, ran it and recommended a provider. Synthetic users only. Runtime models were GPT-OSS 20B and 120B and Qwen 3.8 27B on Groq, Gemini 3.1 and 3.5 Flash-Lite, and Llama 3.3 70B and GLM-4.7-Flash on Cloudflare. Reading transcripts mattered more than scores: the first grader passed two outages and failed a correct answer, so those results were discarded. GPT-OSS 20B led on the eight core scenarios, and the focused cases then showed it guessing a quantity. The assistant also used up Cloudflare's shared daily allowance, which left production without a model for the rest of the UTC day. One design explanation: slow turns looked like slow inference, but a turn with no model call still took over 4 s, which pointed to our own code.

### 22 December 2026 · P6a

Claude Code (Claude Opus 5.6) planned and implemented the conversation API after the developer reviewed the plan. The developer required encrypted references, limits that survive model forgetfulness, and proof that simultaneous approvals cannot pass both stages. The first plan stored references in plaintext, which was rejected. Runtime inference used Cloudflare Llama 3.3 70B and Gemini 3.1 Flash-Lite with synthetic users. Real runs changed the design: four Llama weaknesses were fixed in shared code instead of per-model prompts. One design explanation: a lock alone does not stop a second yes from approving an unseen challenge, so each message names the reply it answers.
