# Nivaala · Twiggy Genie | Start here

## Current checkpoint · 22 December 2026 IST

**P4 LIVE VERIFIED REST subset** from c2380b46b69b1facfcfd10ac21be9a3dd0e4321d. See [release evidence](docs/CHANGELOG.md).

- [x] P4.1 schema and 0003_orders, replay on disposable PostgreSQL 18 and linked Neon production migration (11 tables, 4 journal entries).
- [x] P4.2 preview, P4.3 expiring approvals, P4.4 second challenge.
- [x] P4.5 atomic placement, P4.6 retry recovery, P4.7 final cart policy.
- [x] P4.8 persistent simulator, P4.9 tracking, P4.10 cancellation.
- [x] P4.11 offline ci install, typecheck, build, 61 passed / 0 failed / 0 skipped including PostgreSQL and compiled HTTP. Audit and supplemental D2114 and D0076 passed.
- [x] P4.12 implementation 4166ce8 passed both Actions jobs, matched Render and passed synthetic checkout through delivery. See CHANGELOG.

Next after independent review, P5 register the eight typed tools over Streamable HTTP. First check that an anonymous client is denied and a fresh evaluation bearer can list exactly eight tools.

P3 independent review confirmed Actions and public probes only. Independent source and authenticated checks remain pending for P3 and P4. REST callers control consent. No conversational approval yet.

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
