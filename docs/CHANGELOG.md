# Significant milestones

## 22 December 2026

- P3 from 00f0f6b. Migration 0002_cart keeps an owner revision even after clear to prevent stale writes. Profile locking serializes first additions. REST edits and comparative spice TESTED on disposable PostgreSQL 18, migration replay and 51/51 tests. Local official HTTP cases D2114 at INR 272 and D0076 times ten at INR 3430 passed. No M6 credit. Independent verification pending.
- P2 a8ac8e2 and c17fd5f. Migration 0001 and validated catalogue preserve organiser IDs and exclude descriptions from recommendations. [Actions](https://github.com/dhanushgowdars/nivaala/actions/runs/50981689772) passed 43 tests with PostgreSQL. Render discovery LIVE VERIFIED for 111 open IDs and D2114. Health now exposes the release commit to distinguish older deployments.
- P1 e00985a, 91ae6d8 and 9b0f0dc. HTTP liveness separated from database readiness. Migration 0000 supports distinct browser sessions and isolated evaluation profiles. See accounts and readiness tests.

## 21 December 2026

- P0 61e5472. Provider probes and dataset validation established a baseline. Selection probes cannot prove execution. See README for measured results.
