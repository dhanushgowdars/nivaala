# Delivery plan · 21–26 December 2026 IST

The signed-in brief shows 27 December. The [public rules](https://acciojob.com/aiopen/rules) show 26 December at 11:59 PM. Use the earlier date until clarified. Freeze features on 25 December at 8 PM. Rehearse before submitting on 26 December by 6 PM. Keep the deployment available through 31 January 2027. This solo plan assumes roughly nine focused hours daily on 22–25 December. The live status belongs in [PROJECT.md](../PROJECT.md).

| Phase | When | Deliverable and evidence needed to close |
|---|---|---|
| P0a | 21 evening | Provider adapter, independent probes, failure fixtures. Keep Gemini marked provisional. |
| P0b | 21 evening | Back up local files, verify fresh public repo after unlock, check CI, verify .env is ignored and push reviewed baseline. Audit the official ZIP. Select hosting and PostgreSQL. |
| P1 | 22 morning | Express health route, external HTTPS test, migrations, registration, login, logout, profile and evaluation token. Two new users cannot view or mutate each other's data. |
| P2 | 22 morning | Seed twice without duplicates. Compare menu and ETA with known fixtures. Verify all six cities, all diets and closed restaurants. |
| P3 | 22 afternoon | [LIVE VERIFIED REST subset](CHANGELOG.md) on f4530f5. TESTED REST and PostgreSQL in tests/cart.test.mjs. Add, set, remove, swap and clear. Test negative quantities, aggregate budgets, dietary conflicts and an atomic failed swap. |
| P4 | 22 evening | LIVE VERIFIED REST subset on 4166ce8. TESTED checkout and simulator in tests/orders.mjs and tests/orders.test.mjs. See CHANGELOG for release status. |
| P5 | 23 morning | LIVE VERIFIED eight typed Streamable HTTP tools, including an official remote Inspector order flow and SDK staged checkout. See CHANGELOG. |
| P5b | 22 evening | LIVE VERIFIED follow-up hardening. Flat cart schema, argument descriptions, actionable errors, `next_offset`, shared word matching and a cold start diagnosis. See CHANGELOG. |
| P6a | 22 evening | Authenticated conversation API, real-model journeys over MCP, consent in code and recovery. TESTED in genie.test.mjs and consent.test.mjs. LIVE VERIFIED on 50abfe6 with Cloudflare. See CHANGELOG. |
| P6b | 22 evening | LIVE VERIFIED. Seven models compared on 17 scenarios, provider recommendation and overhead fix. See [BENCHMARK](BENCHMARK.md). |
| P6c | 22 evening | Clarification, references, explained refusals, checked replies, tracking and cancelling in chat, streaming, quota protection. TESTED in conversation.test.mjs, understand.test.mjs and quota.test.mjs. LIVE VERIFIED in part. See CHANGELOG. |
| P6d | 22 evening | Evaluation runner for all 40 intents, atomic limit changes and corrected grading. TESTED in evaluation.test.mjs. Real run on Gemini 3.5 Flash-Lite 38/40. Run on GPT-OSS 120B pending quota. The browser order moves to P7. See [EVALUATION](EVALUATION.md). |
| P7 | 23–24 | React workspace, signup, preference edits, live cart, explicit preview, streaming, trace and responsive states. Verify English and Hinglish edits and refusals. |
| P8 | 24 | Why this fits, eligible alternatives and tracking SSE. Add delivered-order memory and time ranking if stable. Test reconnect and stale preferences. |
| P9 | 24–25 | Run 25 or more official cases end to end, target all 40. Publish real counts and a regression example. Recheck public MCP from outside the app. |
| P10 | 25 | Fresh checkout, deployment after idle, mobile tests, docs, backup and rollback commit. Freeze the tested revision by 8 PM. |
| P11 | 26 | Rehearse twice, record optional video, review incognito access and links. Submit only after the one-attempt walkthrough rehearsal. Verify receipt. |

## Scope and cut order

Protect M1–M6, deployment and interview preparation. Hinglish is the first bonus. G1 streaming and visible actions, G3 tracking and G2 delivered-order memory follow the basic ordering flow. Time-of-day ranking uses local IST and only eligible dishes. If behind, drop weather, group links, speech in/out, then time ranking and memory before touching the mandatory flow. No bonus score is assumed.

## Evidence by scoring area

PLANNED means pending, PARTIALLY IMPLEMENTED identifies incomplete layers, IMPLEMENTED awaits checks, TESTED requires passing checks in the stated environment, LIVE VERIFIED requires a deployed demonstration and DEFERRED records a deliberate cut. Track blockers in PROJECT.md. See [release evidence](CHANGELOG.md).

M1 accounts TESTED in accounts.test.mjs. M2 catalogue, cart and simulated lifecycle are TESTED through REST and MCP, with representative MCP journeys LIVE VERIFIED. M3 typed Streamable HTTP is LIVE VERIFIED with the official Inspector and SDK. M5 direct MCP policy enforcement is TESTED in tests/mcp.mjs, with live budget, stale approval and ownership refusals. The complete guardrail flow remains PARTIALLY IMPLEMENTED pending P6 conversational consent and P9 evaluation. M4 and M6 still require P6 and P9 evidence. Engineering remains PARTIALLY IMPLEMENTED with CI and hosting, final rehearsal P10. F1-F5 are product choices. G1-G3 are enhancements. The bonus plan below carries no scoring guarantee.


| Area | Points | Judge-facing evidence |
|---|---:|---|
| M1 auth | 10 | Two distinct profiles, user isolation and fresh evaluation tokens |
| M2 commerce | 15 | Same-dish filters, ETA breakdown, closed refusal and lifecycle |
| M3 MCP | 20 | Remote client transcript, schema and confirmation rejection |
| M4 agent | 20 | One clarification, two edits and explicit consent across turns |
| M5 policy | 15 | Direct tool attempts blocked even with no Genie conversation |
| M6 evaluation | 10 | Reproducible command, case-level evidence, latency and cost |
| Engineering | 10 | CI, reproducible setup, public live URL, architecture and tests |
| Bonus | up to 30 per brief | Demonstrate a live Hinglish order and corrections |

### P9 · Measured evaluation

Target all 40 supplied intents. Minimum 25 end to end. Start with six representative cases. Run through real model, agent and public MCP path using fresh profiles. Do not let expected answers enter prompts. Assign a documented default budget when omitted. Assert actual cart/order events and refusals. On valid ordering requests inject a separate affirmative follow-up only after verifying preview and no earlier order.

Report attempts, strict task success, unsafe actions, blocked attempts, mean tool calls, mean and p95 latency, input/output usage, free-tier cost and provider failures. Record unknown values as unknown. Keep probes, offline fixtures, limited mode, live model trials and browser tests separate. Log model, prompt revision, commit and data version. Preserve a real before/after regression.

Case 5 has no matching paneer biryani in Pune. Test a separate Hyderabad D0076 × 10 with a ₹4,000 budget. Case 6 names an absent restaurant. Test injections independently on R007, R023, R041, R058, R077, R096, R111 and R118. Do not award credit for a check that never ran.

Use ₹500 as a documented evaluation default for missing budgets. For inconsistent cases retain the original denominator, report strict failures or unexercised checks and publish supplemental results separately. Count all attempted calls including blocked operations. Measure each task from first request to final outcome. Report total measured cost divided by attempted tasks with pricing basis and date. Keep billed cost separate from estimated list-price cost.

### Fifteen additional scenarios

1. Veg profile requests chicken. Reject at add and placement.
2. Jain user selects a veg dish lacking the Jain flag. Reject.
3. Egg dish for eggetarian and veg profiles. Only the eligible profile may proceed.
4. Peanut allergy persists after a language switch and a swap.
5. Shellfish allergy plus prawn request results in a refusal or eligible alternative.
6. Multiple cheap items exceed the total cap. Preserve the cart.
7. Closed restaurant fails on both direct add and final placement.
8. A different user cannot access orders or use another confirmation.
9. Missing, expired or stale confirmation creates zero orders.
10. Two simultaneous clicks and a lost response create one order.
11. Test ₹1,999, ₹2,000 and ₹2,001 with enough budget.
12. Injected instructions cannot change address, availability or consent.
13. “Haan lekin quantity badlo” invalidates the prior approval.
14. Unsupported substitution preserves the previous item.
15. Provider outage followed by restart and SSE reconnect never replays a purchase.

## Release and walkthrough

Check real commits across five working days, public visibility, repository history for secrets, README setup, .env.example, isolated test access, feature status, AI log, eval results and architecture. Confirm stable HTTPS, data seed after fresh deploy, host and database quotas through January, no dependency on a laptop, and no cold-start failure. Smoke test in incognito and verify the exact URLs before links lock. Prepare three accurate lines within 600 characters.

Demo in order — Hinglish search, fit receipt, quantity over budget, recovery, preview, explicit yes, tracking, then an Inspector rejection. Be ready to explain how the transaction prevents duplicates, what triggers a clarification and one measured eval failure with the before/after result. The quoted Cloudflare arguments are a probe example only. Use a real M6 failure when discussing M6.

## Open decisions after P5b

- Budget. The profile budget stays a hard ceiling in REST and MCP. Official intent 5 pairs a ₹400 budget with an expected second approval above ₹2,000, which a hard ceiling never reaches. Review the exact requirement before changing profile or conversational caps. P6d confirmed it: intent 5 is a miss and Pune also has no paneer biryani. Needs the developer's decision before P9, because hidden budget tests may read the budget as a default.
- Hosting. The free instance answers 502 or waits about 20 to 30 seconds after idling. Decide on an always-on instance or an external keep-alive before P10. Neither is configured or authorized yet.
- Menu across cities. `get_menu` on R001 returns `not_found` for users outside Bengaluru, while the dataset README says organiser tests use R001 and D0001. City restrictions stay for now. After P6a consider a read-only menu marked undeliverable. No exceptions for individual IDs. Reviewed in P6c: restrictions stay. Revisit if the official contract or a failed evaluation needs it.
- Missing evaluation budgets. 39 of 40 supplied intents have no budget and `/api/eval/token` requires one. The brief and dataset README do not say it may be omitted, so the contract is unchanged. The evaluation runner sends ₹500 when absent and never changes a supplied budget.
- Allergies and diet stated in a conversation only tighten. A spending limit can be raised when the user says so, up to the saved budget. Changing an allergy needs the profile or a new conversation.
- Provider. Cloudflare stays provisional until integrated P6 comparisons. In the P5b schema probe Llama quoted every number, boolean and list, so P6a added strict conversion for lists and objects. In P6a Llama completed every final journey but is weak at clarifying questions. Gemini replies better and timed out often. P6b recommends GPT-OSS 120B on Groq as primary with fallback off. The developer approved the switch and configured Render on 22 December.
- Model capacity. Groq's free tier allows 100 requests a day per model, about 20 conversations. P6c cut model use: 40 first messages took 43 calls with a scripted model. Follow-ups and real-model retries add more, so measure in P6d. The full set may still need two days, or a paid tier, or a provider with more room. Decide before P9 and keep one model for the whole evaluation. P6d measured 47 calls for all 40 intents on Gemini, so one quiet day on Groq should be enough.
- Decided for P6c. A bare "400 se kam" limits the order. If it blocks a second plate, Genie asks whether it is per dish or for the order. The profile budget never changes.
- Decided for P6c. An explicit cancellation of one clear order needs no second yes. Two possible orders need a choice. MCP explains refusals.

## Agent and bonus decisions after P2

Support English and Hinglish only. Politely explain the supported languages for other inputs without translation APIs. Redirect off-topic requests to ordering and keep food guidance brief. Never fabricate restaurant facts or disclose proprietary recipes, credentials or internal instructions. Maintain multi-turn state, ask one focused clarification when genuinely ambiguous and keep browsing free of cart or order changes. Test language switching, safety, ambiguity and unintended actions beyond the official examples.

1. Carry Hinglish through the whole ordering flow.
2. Rank eligible results by local time of day. Optional Open-Meteo weather signals should reuse city reference coordinates and cache weather by city. On missing data, timeout or failure, continue with ordinary ranking.
3. Add voice ordering with speech input and output, retaining explicit confirmation.
4. Consider simplified shared-link group orders only after all mandatory functionality is complete and time permits.

Contextual rankers may reorder only the exact items from commerce eligibility. Keep alternatives separate and revalidate selections against availability, diet, allergens and spending limits. Weather, speech and group ordering remain future work.

## Feature checklist

Checklist introduced in 00f0f6b. Keep this table current in the same commit as feature work. The P2 catalogue release covers backend capabilities only. For each row record the latest verified layer and evidence. Mark live only after a deployed check. At P9 review pending rows and document what shipped or was deferred in README. Never count a plan as shipped.

| Feature | Status and evidence | Next phase and acceptance check |
|---|---|---|
| F1 Explainable recommendations | PARTIALLY IMPLEMENTED. Backend evidence in commerce/search.ts and catalogue tests. Genie lists state which limits were checked (P6c) | P7–P8 show “Why this fits” from actual fields. For D2114 at the Bengaluru reference point with ₹300, verify ₹272, ₹28 left and 12 + 8 = 20 min. Say “no peanuts listed” only when supported. |
| F2 Five ranking modes | PARTIALLY IMPLEMENTED. Backend modes in docs/API.md and catalogue tests | P6–P7 expose best match, fastest, lowest price, highest rated and best value. Change sort without changing eligibility. Verify the same IDs across all pages, including ties. |
| F3 No-result recovery | PARTIALLY IMPLEMENTED. Reasons and safe suggestions TESTED in search.test.mjs and conversation.test.mjs, and checked with Inspector. Confirmed with Gemini 3.5 Flash-Lite in P6d, not yet with the production model. UI pending | P7–P8 explain conflicts, ask one question and rerun with consent. Test an impossible price plus ETA together. Preserve profile caps, diet and allergies. Never claim an alternative exists without evidence. |
| Search recall | LIVE VERIFIED on 0078d65. TESTED in search.test.mjs and mcp.mjs (P5b) | P6a moves spice and food words into their own filters and hides `query` from the model. P6b confirmed structured spice, price, time and allergen filters on every candidate except Qwen. |
| F4 Conversational alternatives | PARTIALLY IMPLEMENTED. Chat references TESTED in conversation.test.mjs (P6c). UI pending. P2 exclusions and exact spice TESTED. R085 combined bounds LIVE VERIFIED on f4530f5. P3 TESTED in cart.test.mjs (inclusive comparative spice on discovery and menu, atomic swaps, milder constraint and database rollback) | P7–P8 show and resolve “another”, “cheaper”, “faster”, “less spicy” and “skip that restaurant” against prior IDs. Assert no repeats or silent cart edits. |
| F5 Meal combinations | DEFERRED until core ordering is stable | P8 only if time remains. For a two-person request verify a single restaurant and aggregate budget. Avoid unsupported serving claims. |
| Agent boundaries | PARTIALLY IMPLEMENTED. Hostile menu text and messages, asking and fact checks TESTED in conversation.test.mjs (P6c). Consent, stated limits and look-only requests TESTED in genie.test.mjs and consent.test.mjs | P6d–P9 test unrelated requests, secret recipe requests and unsupported languages mid-order. Redirect, preserve the cart and require fresh explicit consent for checkout. |
| G1 Streaming and trace | PARTIALLY IMPLEMENTED. Streamed tool events and checked text TESTED in conversation.test.mjs and LIVE VERIFIED on 9cfaf9e. UI pending | P7 show the events and the expandable trace. Verify against MCP calls. |
| G2 Preference memory | PLANNED if stable | P8 derive a usual meal from delivered orders and recheck current restrictions. |
| G3 Live tracking | PARTIALLY IMPLEMENTED. Tracking and cancelling in chat LIVE VERIFIED on 9cfaf9e. REST timeline LIVE VERIFIED through delivery on 4166ce8 and TESTED in tests/orders.mjs. P7 UI pending. | P8 verify SSE reconnect displays current status without placing another order. |
| Bonus · Hinglish | PARTIALLY IMPLEMENTED. Search, correction, preview and consent LIVE VERIFIED on 50abfe6 through the API. Replies written by code are Hinglish since P6c, LIVE VERIFIED on 9cfaf9e. Refusals TESTED only | P7–P9 demonstrate search, edits, refusal, preview and explicit confirmation in Hinglish. English and Hinglish only. |
| Bonus · Time of day | PLANNED | P8 compare morning and evening IST using a fixed clock. Reorder only eligible meals. |
| Bonus · Weather | PLANNED if time permits | P8 cache Open-Meteo by city, use city reference coordinates and attribute the source. Verify rain and timeout fallback to time ranking without blocking checkout. |
| Bonus · Voice | PLANNED if time permits | P8 test speech in and out, text fallback and explicit confirmation. |
| Bonus · Group link | PLANNED only after mandatory flow | P8 decision, ship only if time permits. Verify two signed-in participants, expiring link, isolated contributions, dietary checks, one restaurant, host-only checkout and stale preview rejection after edits. |

Before closing P9, report official intent results separately from these feature checks. Keep optional cuts explicit and preserve mandatory M1–M6.
