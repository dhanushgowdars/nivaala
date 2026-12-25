# Nivaala — Roadmap and improvement addendum

**Owner:** Dhanush R S  
**Decision date:** 24 December 2026, 22:22 IST  
**Status:** Conversation-derived planning addendum; reconcile with the repository before implementation. This file is not evidence of completed work or authorization to deploy.

## 1. Continuity rules

- `docs/HANDOFF.md` (or the existing equivalent), `docs/ROADMAP.md`, `docs/EVALUATION.md`, `docs/RELEASE.md`, changelog and architecture documents remain the authoritative repository records. Import this addendum into them; do not create conflicting trackers.
- Keep a stable ID, priority, status, dependencies, acceptance criteria and evidence/commit for each feature. Distinguish planned, implemented locally, verified, deployed and deferred. Do not remove a feature or promote stretch work into committed scope without an explicit decision.
- Read the handoff and relevant source files at each new session; use concise implementation prompts and targeted tests. Update the roadmap, handoff and relevant evidence after every milestone. Run full integrated suites at release gates.
- No fake results, unsupported safety claims, hidden score revisions or unnecessary provider calls. Do not change keys to bypass rate limits. Preserve frozen evaluation evidence and use isolated local data. Production access, push, migration and deployment require owner authorization.

## 2. Last reported checkpoint (not independently inspected)

- Branch `p8-integration`, commit `2406d844868e5333cf9ee2dcf8454e2aeb149d8c` (Phase 8C).
- Core commerce, eight authenticated MCP tools, traditional website, Genie, guardrails, grounded alternatives, trade-off chooser (8A), live chat tracking (8B), and explainable preference memory (8C) implemented locally. Off-topic and mixed-intent handling integrated. Streaming implementation is present, but actual incremental answer text before provider completion has not been demonstrated.
- Last full integrated test results before 8C: server 305/305 and Chrome 104/104 at `0986d84`. 8C targeted results: server 131/131 and Chrome 56/56. These are not final-release results.
- Frozen official genuine evaluation: 33/40 strict first attempt, 34/40 after permitted repeat. Frozen independent 7.3D: 11/13 first attempts, one unsupported allergen wording; subsequent corrections passed local replay/regression only. Keep scores separate. Final integrated real-model validation outstanding.
- Production release pending. Rehearse and apply migrations 0006, 0007, 0008 in order (and any later required migrations); explicit GPT-OSS 120B, no fallback; verify CI, public root, health, readiness, external MCP and streaming. Preserve rollback and check possible historical credential exposure without printing secrets.
- C: drive was last reported low (3.8 GB at start of 8C); preserve local PostgreSQL/evidence, use D: for disposable tests, and verify adequate storage and database integrity before new work. Groq quota and Claude reset times must be checked, not assumed.

## 3. Committed remaining roadmap

| ID | Feature / work | Status | Priority | Indicative active work |
|---|---|---|---|---|
| 8D-H | Hinglish refinement and natural variations | Partial; finish and verify | High | 15–30 min |
| 8D-V | Voice input/output physical-device verification and fixes | Partial; verify | High | 20–40 min |
| 8D-T | Time-aware recommendations | Partial; finish | High | 10–20 min |
| REL-1 | Integrated regression, migration rehearsal, genuine safety checks, CI and first grouped release | Pending | Critical | ~2–4 h |
| 8E-W | Weather-aware recommendations | Planned | High | 30–60 min |
| 8E-M | Intelligent same-kitchen meal builder and combined budget optimization | Planned | High | 45–90 min |
| 8E-G | Shared group ordering | Planned; subject to time and safety | Conditional | 2.5–5 h |
| 9 | Independent external MCP and adversarial/judge-style tests | Pending | Critical | 45–90 min |
| 10 | Final candidate evaluation, reliability, device/accessibility checks and final grouped deployment | Pending | Critical | ~2–4 h |
| 11 | Final README, architecture, evidence, demonstration, walkthrough practice and submission | Pending | Critical | ~1–3 h |

Estimates are rough planning ranges, not promises. External waiting, quota recovery, unexpected failures and owner review may add time. Existing roadmap details and acceptance criteria must be retained.

## 4. Newly discussed differentiators — preserve as proposals

| ID | Improvement | Status / priority | Indicative effort | Acceptance criteria |
|---|---|---|---|---|
| X-01 | Unified **Why Genie chose this** explanation | Proposed; preferred small addition | 15–30 min | Explain actual decisive signals (request, restrictions, price/ETA, memory, time/weather when available); no invented rationale or claims; show catalogue limitation for allergens. Reuse existing UI and validated data. |
| X-02 | Smart repeat of previous meal | Proposed; optional | 15–30 min | Retrieve genuine delivered history; recheck current price, availability, quantity, profile and budget; show differences and request consent; never auto-order. |
| X-03 | Improved order safety receipt | Proposed; optional | 15–30 min | Show checks actually performed, order details, consent and simulation status; never claim cross-contact safety or checks that did not run. Extend existing receipt rather than duplicate it. |
| X-04 | Surprise-me recommendation | Proposed; optional | 10–20 min | Suggest eligible options within current restrictions and budget; no implicit cart mutation or order placement. |
| X-05 | Smart multi-kitchen meal planner | Proposed stretch; not committed checkout scope | 30–60 min | Compare genuine same-kitchen and multi-kitchen meal plans using eligible items, combined food subtotal, separate ETAs and separate orders. Clearly label as planning only; preserve one-kitchen cart and explicit independent checkout. Never present an unsupported unified checkout or automatically switch kitchens. |
| X-06 | Separate persistent carts per kitchen | Deferred future option | 2–4 h or more | Requires explicit owner approval and design review for combined budget, per-kitchen consent, tracking and failure handling. |
| X-07 | Unified multi-kitchen checkout | Deferred future option | 4–8+ h | Requires explicit owner approval; no rewrite of current cart architecture before submission by default. Must solve partial failures, order authorization and per-kitchen lifecycle. |

Meal budget optimization is part of 8E-M, not a separate feature. Weather and local time are ranking context, not new hard constraints; gracefully handle unknown weather. Group ordering should use shared invitations and individual restrictions/budgets with explicit host approval; no real payment splitting or cross-kitchen delivery coordination in the baseline. Do not claim any proposed feature has been implemented.

## 5. Release and judge-readiness checks to retain

- Verify misleading allergen wording is blocked on the integrated candidate; catalogue absence is not real-world safety assurance. Verify grounded prices, ETA, correct ranking, useful refusals, off-topic handling and mixed-intent behavior.
- Verify memory reset does not immediately relearn cleared history; current request and hard restrictions override memory. Test separate-user isolation.
- Verify consent after interruptions, expiry, stale preview, atomic cart replacement, exact quantities and high-value second approval. A standalone yes must not be ambiguous in context.
- Verify real incremental answer delivery if safely possible; report buffering honestly. Do not weaken validation to produce a streaming demo.
- Rehearse migrations 0006–0008 against populated deployed-schema data; confirm backup/rollback, explicit production model, no credential exposure, correct static build, CI, external MCP, cold start, proxy/SSE, physical phone/microphone and accessibility checks.
- Retain official and independent evaluation denominators and grader versions; run final candidate evaluation within confirmed quota, separate from historical results. Preserve production/demo reserve and avoid redundant full runs.
- No claim of zero weaknesses, guaranteed win, real delivery or actual restaurant photos. Show simulated lifecycle and catalogue limitations clearly.

## 6. Owner's target execution windows — 25 December IST

- **07:00–12:00:** 8D, storage/database checks, integrated release gates and grouped release if ready.
- **12:00–17:00:** Weather, same-kitchen meal builder, X-01 if feasible, then group ordering only if release stability and remaining capacity permit.
- **17:00–22:00:** Finish feasible group ordering and integrate; target feature freeze **20:00**; use remaining time for regression, release verification and fixes. Stretch features only if they do not delay critical work or freeze.
- **22:00–00:00 optional:** Final stabilization, deployment, evidence and documentation; no new major feature.
- **26 December:** Final evaluation, independent verification, demo/walkthrough and early submission target **18:00 IST**. Reported participant portal deadline: **27 December 23:59 IST**. Confirm against official submission portal before submitting.

Actual Claude and Groq allowance and available time take precedence over these target windows. Protect sleep and breaks. If scope must be reduced, defer X-06/X-07 first, then other stretch work; never sacrifice a safe, tested public release or walkthrough for additional features. Record deferred work with the reason and obtain owner approval for changes to the committed roadmap.

## 7. Exact next task

Reconcile this addendum with current repository docs and record the proposals in the roadmap/feature backlog. Confirm the clean checkpoint and actual resources. Then proceed with Phase 8D only when authorized. Do not implement all proposals in one session, run unnecessary tests during documentation-only work, or deploy automatically.
