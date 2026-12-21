# Nivaala · Twiggy Genie | Start here

## Current checkpoint · 21 December 2026 IST

**P0 in progress. Next task P0b** — preserve the working folder, verify the new files, establish the public repo and a reproducible baseline. Then build P1. Run the provider comparison separately while building commerce.

- Verified by developer on Windows before this update — 18 offline tests, Cloudflare 4/6 raw and 6/6 normalized on six tool-selection probes. Gemini English succeeded three times. The same Hinglish prompt got two 503s and one client timeout. No valid Gemini Hinglish answer yet.
- Verified in packaging workspace — 22 tests including four runner tests, official catalogue audit. Recheck locally. No keys or live traffic used in packaging.
- Unknown locally — Git history, hosting, extracted data, new paired provider results. Nothing in this checkpoint establishes a working checkout. Commerce, MCP, UI, remote fallback and M6 still pending.
- This update touches seven project documents, scripts/status.mjs, scripts/hinglish.mjs and tests/hinglish.test.mjs. Retain the existing normalized adapter and both earlier test files. Use Git for the actual branch and commit.
- P0b exit — run node --test, node scripts/status.mjs, npm run audit:data after extraction, verify ignored files, review staged paths and commit meaningful work. Check public /health as soon as the server exists. No dependency on another model responding.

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
