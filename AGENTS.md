# Nivaala · instructions for coding agents

Food ordering with Genie, an assistant that orders through MCP. Read in this order:

1. [PROJECT.md](PROJECT.md): current checkpoint, working rules, handoff format
2. [docs/ROADMAP.md](docs/ROADMAP.md): the only feature tracker, and every open check
3. For the task at hand: [ARCHITECTURE](ARCHITECTURE.md), [API](docs/API.md), [DESIGN](docs/DESIGN.md), [EVALUATION](docs/EVALUATION.md)

## Commands

`npm run typecheck`, `npm test`, `npm run build`, then `npm run test:e2e`. Database tests need `TEST_DATABASE_URL`, browser tests `E2E_DATABASE_URL` (database `nivaala_e2e`), both on 127.0.0.1 and disposable. Setup is in [README](README.md).

## Rules that must not break

- Diet, allergens and budget are enforced on the server for REST, MCP and Genie. Only the signed-in person loosens a diet, an allergy or the saved budget.
- Nothing is ordered without a preview and explicit approval. Above ₹2,000 needs a second one.
- No invented orders, history, tool activity or results. Simulated things say so.
- Tests use the scripted model. Real model calls cost production quota, so ask first.
- Never commit or print `.env*`, `.neon`, `.local/`, `BRIEF.md`, `NIVAALA_MASTER.md`, datasets or tokens.
- Pushing `main` deploys. Deploying, production migrations and anything paid need the developer's approval. Never force push or rewrite history.
- Before a commit check `git var GIT_AUTHOR_IDENT` and `git var GIT_COMMITTER_IDENT`.
- Update the tracker row with its evidence in the same commit as the feature.
