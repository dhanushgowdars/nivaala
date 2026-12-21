# Nivaala · Twiggy Genie | Start here

## Current checkpoint · 21 December 2026 IST

**Next task · P1a** — start the Express and TypeScript server. Keep the tested ESM provider modules intact. Hosting feasibility carries forward from P0.

- Baseline on main at a0624d0. The developer pushed to origin/main and GitHub Actions offline-tests #1 passed. Local Node 24.19.0 passed 22/22 tests. The developer verified .env was ignored and untracked.
- Local dataset audit passed with 120 restaurants, 111 open, 3,000 dishes and 40 intents across 13 distinct texts. Seed and database integration are pending.
- Paired live probes at this baseline — Cloudflare 7/12 raw, 12/12 normalized, zero service errors. Gemini returned two HTTP 503s and skipped ten. Use Cloudflare for development. Leave AI_FALLBACK empty until qualified. Local environment settings are private and must be verified locally.
- Pending risks include hosted HTTPS and streaming support, database persistence, Gemini availability and live fallback. The probes exercised no MCP actions. Official M6 evaluations have not run.
- P1a acceptance — validate PORT, start the server, return HTTP 200 with {"status":"ok"} from GET /health, prove it with an HTTP test, typecheck, build and retain the existing tests in CI. Report database readiness separately once connected. No model credentials should be required for health checks. Verify the hosted endpoint after choosing a host.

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
4. Review staged files, commit and push meaningful milestones to the correct remote. Never backdate. No reset, clean, force push or wholesale folder replacement to resolve a mismatch. Keep local-only secrets and original data separately backed up. If switching machines, verify the pushed SHA matches the checkout before resuming.
5. On interruption, mark partial work and failing tests. Save a recoverable local work-in-progress commit on a development branch before moving machines, and transfer it securely. Do not call a partial feature complete.

## Handoff format

- Task / date / branch / verified base SHA
- Changed files and user-visible behaviour
- Commands run with observed totals, failures and skipped live checks
- Decisions, unresolved issue and next exact action
- Acceptance test for the next action and one walkthrough explanation
