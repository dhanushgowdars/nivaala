# Delivery plan · 21–26 December 2026 IST

The signed-in brief shows 27 December. The [public rules](https://acciojob.com/aiopen/rules) show 26 December at 11:59 PM. Use the earlier date until clarified. Freeze features on 25 December at 8 PM. Rehearse before submitting on 26 December by 6 PM. Keep the deployment available through 31 January 2027. This solo plan assumes roughly nine focused hours daily on 22–25 December. The live status belongs in [PROJECT.md](../PROJECT.md).

| Phase | When | Deliverable and evidence needed to close |
|---|---|---|
| P0a | 21 evening | Provider adapter, independent probes, failure fixtures. Keep Gemini marked provisional. |
| P0b | 21 evening | Back up local files, verify fresh public repo after unlock, check CI, verify .env is ignored and push reviewed baseline. Audit the official ZIP. Select hosting and PostgreSQL. |
| P1 | 22 morning | Express health route, external HTTPS test, migrations, registration, login, logout, profile and evaluation token. Two new users cannot view or mutate each other's data. |
| P2 | 22 morning | Seed twice without duplicates. Compare menu and ETA with known fixtures. Verify all six cities, all diets and closed restaurants. |
| P3 | 22 afternoon | Add, set, remove, swap and clear. Test negative quantities, aggregate budgets, dietary conflicts and an atomic failed swap. |
| P4 | 22 evening | Preview, placement, high-value challenge, cancellation and persisted simulator. Reload after restart and race two confirmations. Exactly one order survives. |
| P5 | 23 morning | Eight typed Streamable HTTP tools. Get a fresh bearer via REST. Verify list, order, refusal and tracking with a real remote MCP Inspector client. Save a redacted transcript. |
| P6 | 23 afternoon | Controller uses the authenticated MCP client. Start six official cases and one genuine end-to-end browser order. Record actual failures immediately. |
| P7 | 23–24 | React workspace, signup, preference edits, live cart, explicit preview, streaming, trace and responsive states. Verify English and Hinglish edits and refusals. |
| P8 | 24 | Why this fits, eligible alternatives and tracking SSE. Add delivered-order memory and time ranking if stable. Test reconnect and stale preferences. |
| P9 | 24–25 | Run 25 or more official cases end to end, target all 40. Publish real counts and a regression example. Recheck public MCP from outside the app. |
| P10 | 25 | Fresh checkout, deployment after idle, mobile tests, docs, backup and rollback commit. Freeze the tested revision by 8 PM. |
| P11 | 26 | Rehearse twice, record optional video, review incognito access and links. Submit only after the one-attempt walkthrough rehearsal. Verify receipt. |

## Scope and cut order

Protect M1–M6, deployment and interview preparation. Hinglish is the first bonus. G1 streaming and visible actions, G3 tracking and G2 delivered-order memory follow the basic ordering flow. Time-of-day ranking uses local IST and only eligible dishes. If behind, drop weather, group links, speech in/out, then time ranking and memory before touching the mandatory flow. No bonus score is assumed.

## Evidence by scoring area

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

## Agent and bonus decisions after P2

Support English and Hinglish only. Politely explain the supported languages for other inputs without translation APIs. Redirect off-topic requests to ordering and keep food guidance brief. Never fabricate restaurant facts or disclose proprietary recipes, credentials or internal instructions. Maintain multi-turn state, ask one focused clarification when genuinely ambiguous and keep browsing free of cart or order changes. Test language switching, safety, ambiguity and unintended actions beyond the official examples.

1. Carry Hinglish through the whole ordering flow.
2. Rank eligible results by local time of day. Optional Open-Meteo weather signals should reuse city reference coordinates and cache weather by city. On missing data, timeout or failure, continue with ordinary ranking.
3. Add voice ordering with speech input and output, retaining explicit confirmation.
4. Consider simplified shared-link group orders only after all mandatory functionality is complete and time permits.

Contextual rankers may reorder only the exact items from commerce eligibility. Keep alternatives separate and revalidate selections against availability, diet, allergens and spending limits. Weather, speech and group ordering remain future work.
