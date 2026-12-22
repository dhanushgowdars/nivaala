# Nivaala · Twiggy Genie | Start here

## Current checkpoint · 22 December 2026 IST

**P3 personal cart on main** from verified 00f0f6bf9c1cab198e366cd6c4d01ddc543afe1b. Deliver persistent, policy-checked edits and comparative spice.

- [x] TESTED server/db/schema.ts, db/migrations/0002_cart, server/commerce, server/routes, server/app.ts and tests/cart.test.mjs. Updated API, architecture, roadmap, README, AI usage and [history](docs/CHANGELOG.md).
- [x] Offline npm ci, typecheck, build, disposable PostgreSQL 18 migration and replay, npm test 51 passed / 0 failed / 0 skipped including compiled HTTP. Official audit and local D2114 and D0076 checks passed.
- [x] Linked Neon production migration verified with 8 public tables and 3 journal entries. No seed.
- [x] LIVE VERIFIED implementation f4530f510b73c2f58e61c2389ec4bf5d8a2aeac8. Actions passed and Render matched the SHA. See [public cart checks](docs/CHANGELOG.md).
- [ ] Independent verification pending. Reproduce the README cart check with a new evaluation identity and confirm a rejected edit leaves the same version.

Risk: unversioned retries may duplicate adds. Re-read before retry. No checkout yet. After P3 verification, P4 starts with a locked preview snapshot. First test an eligible cart yielding an expiring owner-bound preview with current cart and profile revisions and no order.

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
