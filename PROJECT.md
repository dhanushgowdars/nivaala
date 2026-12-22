# Nivaala · Twiggy Genie | Start here

## Current checkpoint · 22 December 2026 IST

**P2 catalogue** on main from verified base 9b0f0dc0ae86b3b9d88f5012518729931f3040c9.

- Added server/commerce, catalogue routes, app wiring, shared allergen validation, schema, migration 0001, seed command, catalogue tests, CI and supporting docs.
- Clean install, typecheck, build, 43/43 tests including compiled HTTP, disposable PostgreSQL 18 migration replay and official audit passed. Linked production Neon verified via process-local DNS and TLS. Applied 0001 and seeded 120 restaurants and 3,000 dishes. Replay unchanged. Verified 111 open in six cities.
- Released catalogue a8ac8e21f388bd5f89355e9d4293782a5b967990 to main. [Actions](https://github.com/dhanushgowdars/nivaala/actions/runs/50981689772) passed both jobs including 43/43 PostgreSQL tests. Render HTTP checks passed after rollout. All 111 open IDs matched, R013 had no actionable dishes and D2114 returned INR 272 and 20 minutes. See README for filter checks.
- Release follow-up adds X-Release-Commit on /health for exact Render revision checks. Compare with remote main after each rollout. Next pending milestone is P3 cart policy, including aggregate budgets and atomic failed swaps.

## Feature handoff

Read the [feature checklist](docs/ROADMAP.md#feature-checklist) alongside the current phase. For every affected row, verify the existing code before editing. Update status and add a test name or release check when handing off. Keep unresolved rows visible with the next phase or an explicit deferral reason. A working API alone does not complete a chat or browser feature.

## Start a session

Paste the following into any coding assistant with repository access.

> Read PROJECT.md first. Run node scripts/status.mjs and compare the checkpoint with the current branch, recent commits and working changes. Read the relevant roadmap row and linked specification, then inspect the actual implementation and tests. State what is verified and what is missing. Work on the first incomplete task only. Preserve unrelated edits. Run relevant checks and report results, including anything skipped. Refresh the checkpoint and AI log before handoff. Explain one engineering decision for my walkthrough. Never print secrets or assume a live test passed.

A Markdown file cannot force every assistant to load it. Use this prompt every time. A chat without repository access needs the current checkpoint, sanitized Git status and relevant source files. Never upload .env, real profiles, credentials or private logs.

| Question | Where to look |
|---|---|
| What works and how do I run it? | [README](README.md) |
| What comes next and how will we verify it? | [Roadmap](docs/ROADMAP.md) |
| How do services, policy and persistence work? | [Architecture](ARCHITECTURE.md) |
| What can clients send and receive? | [API](docs/API.md) |
| What should users see and feel? | [Design](docs/DESIGN.md) |
| What did AI suggest and how was it checked? | [AI usage](docs/AI_USAGE.md) |

## Work without losing changes

1. One active writer per working folder. Save open buffers first. Check Git status, recent commits and both diffs. Review changed paths before reading a diff that might contain secrets. If documentation disagrees with code, run a focused check and record the discrepancy. The challenge contract governs required behaviour.
2. Define one observable outcome. Inspect existing tests, add a failing example for a bug, make the smallest useful change and run focused plus regression checks. Do not mark mocks as live. Record unresolved assumptions explicitly.
3. Update only affected documents. Replace the current checkpoint above, leaving this workflow intact. Keep the previous verified base SHA, task, changed paths, checks and first unfinished action together. Git history stores earlier checkpoints.
4. The developer grants standing authorization for routine milestone staging, commits, pushes to `origin/main` and CI verification within Nivaala. Review changed paths and contents, run the relevant checks, stage intended files by name and inspect the staged snapshot for credentials, private environment files, datasets, dependencies and build output. Preserve unrelated changes. Create a conventional commit and push normally. Never force push, rewrite history, delete branches or discard existing work.
5. On interruption, mark partial work and failing tests. Save a recoverable local work-in-progress commit on a development branch before moving machines, and transfer it securely. Do not call a partial feature complete.
6. Monitor GitHub Actions for the exact pushed SHA until completion when accessible. Diagnose failures, verify the fix locally and push a corrective commit. Before handoff, compare local HEAD with remote main and check the working tree. Report the final SHA, CI conclusion or access blocker, local checks, any unrelated changes and the next pending milestone.

## Handoff format

- Task / date / branch / verified base SHA
- Changed files and user-visible behaviour
- Commands run with observed totals, failures and skipped live checks
- Decisions, unresolved issue and next exact action
- Acceptance test for the next action and one walkthrough explanation
