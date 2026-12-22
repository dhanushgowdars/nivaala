# Significant milestones

## 22 December 2026

- P4 TESTED. Migration 0003_orders adds replaceable approvals, orders and immutable item snapshots. Profile locking and unique checkout keys prevent repeat purchases. Persisted timestamps reconstruct history without timers. PostgreSQL 18 replay and 61/61 tests passed including rollback, races and late cancellation. Neon migrated from 8 to 11 tables, no seed. MCP, consent UI and independent review pending.

- P3 implementation f4530f510b73c2f58e61c2389ec4bf5d8a2aeac8. [Actions passed](https://github.com/dhanushgowdars/nivaala/actions/runs/50989942104). Neon reached three migrations and eight tables without reseeding. Render health matched the full SHA and readiness returned 200. Codex LIVE VERIFIED R085 spice bounds, D2114 empty/add/read/set (INR 0/272/272/544), rejected 816 against 600 and rejected wrong-city swap preserving 544 at v2. Another identity saw zero. Hyderabad D0076 times ten flagged approval at 3430. Both populated carts cleared. Browser, concurrency and forced rollback covered locally only.
- P3 from 00f0f6b. Migration 0002_cart keeps an owner revision even after clear to prevent stale writes. Profile locking serializes first additions. REST edits and comparative spice TESTED on disposable PostgreSQL 18, migration replay and 51/51 tests. Local official HTTP cases D2114 at INR 272 and D0076 times ten at INR 3430 passed. No M6 credit. Independent verification pending.
- P2 a8ac8e2 and c17fd5f. Migration 0001 and validated catalogue preserve organiser IDs and exclude descriptions from recommendations. [Actions](https://github.com/dhanushgowdars/nivaala/actions/runs/50981689772) passed 43 tests with PostgreSQL. Render discovery LIVE VERIFIED for 111 open IDs and D2114. Health now exposes the release commit to distinguish older deployments.
- P1 e00985a, 91ae6d8 and 9b0f0dc. HTTP liveness separated from database readiness. Migration 0000 supports distinct browser sessions and isolated evaluation profiles. See accounts and readiness tests.

## 21 December 2026

- P0 61e5472. Provider probes and dataset validation established a baseline. Selection probes cannot prove execution. See README for measured results.
