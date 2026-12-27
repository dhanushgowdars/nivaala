![Nivaala: food ordering with Genie, an assistant that finds, compares and orders food through MCP, and asks before it places anything](docs/images/banner.webp)

# Nivaala | Twiggy Genie

[![Checks](https://github.com/dhanushgowdars/nivaala/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/dhanushgowdars/nivaala/actions/workflows/check.yml)
[![Release 2](https://img.shields.io/badge/release-2-06474a)](docs/RELEASE.md#release-2-as-it-went-27-december)
[![MCP, 8 tools](https://img.shields.io/badge/MCP-8_tools-bd1657)](docs/MCP.md)
[![Node 24, TypeScript](https://img.shields.io/badge/Node_24-TypeScript-3f8b88)](docs/SETUP.md)

A food ordering website, an MCP server and an assistant that share one set of rules. Say what you want in English, Hindi or Hinglish, compare real choices from the menus, and approve the exact order.

**[Open the app](https://nivaala-ojmd.onrender.com)** · **[Evaluator guide](docs/EVALUATOR_GUIDE.md)** · **[Features with pictures](docs/FEATURES.md)** · **[Connect over MCP](docs/MCP.md)**

MCP endpoint: `https://nivaala-ojmd.onrender.com/mcp`, with a [free test token](docs/MCP.md#1-get-a-token). The host sleeps when idle, so the first page can take half a minute.

![Genie compares three complete dinners under ₹600 in a table and explains the recommended one](docs/images/genie-meal.webp)

## The problem and the answer

Twiggy Genie, a challenge of India AI Open, asks for an assistant that can order food for somebody. The hard part is trust: a language model can misread an allergy, overspend or order something nobody agreed to.

In Nivaala the model reads the request, and **code decides what is allowed**. The server checks diet, declared allergens and budget at every step, for the website, for Genie and for any other assistant on MCP. An order needs a preview and a clear yes to exactly that cart. When the model is away, rules read plain requests and ordering goes on.

Kitchens and dishes come from the challenge's data: 120 kitchens and 3,000 dishes in six cities. Orders, delivery and payment are simulated.

## What it does

| | |
|---|---|
| ![Order preview in the chat. The answer looks good is not taken as approval](docs/images/genie-approval.webp) | ![Group order with three people, their choices and what each one pays](docs/images/group-host.webp) |
| **Asks before it orders.** "looks good" is no approval. Above ₹2,000 it asks a second time | **Orders for a group.** Each friend chooses within their own diet and limit, the host approves once |

- **Finds and compares:** whole meals within a budget, the same dish across kitchens, `cheaper` or `faster` as a follow-up, always with the reason.
- **Shows its work:** the MCP calls behind each reply, live tracking in the chat, and a safety receipt with what was checked.
- **Plans:** suggested meals or your own dishes, from several kitchens with one approval. All orders are placed or none.
- **Adapts:** a memory you can read and clear, smart repeat, Surprise me, time of day and weather.
- **Speaks:** voice in and out through the browser. A spoken word alone never places an order.

[See every feature with pictures](docs/FEATURES.md)

## How it is built

```mermaid
flowchart LR
  P[Person in the browser] --> W[React website]
  W --> A[Express API]
  W --> G[Genie controller]
  G <-->|reads the request| M[GPT-OSS 120B on Groq]
  G -->|MCP client| T[MCP server, 8 tools]
  X[Other assistants] -->|bearer token| T
  A --> C[Commerce rules: diet, allergens, budget, approval]
  T --> C
  C --> D[(PostgreSQL on Neon)]
```

TypeScript throughout: Express 5, Drizzle and PostgreSQL, React 19 with Vite, the official MCP SDK over Streamable HTTP. One Render service, checked by GitHub Actions. The language model is GPT-OSS 120B on Groq, chosen in a [comparison of seven](docs/BENCHMARK.md). [Architecture](ARCHITECTURE.md) has the diagrams for a turn, an approval, several kitchens, groups and the database.

## Official evaluation

| What | Result | Read it as |
|---|---|---|
| 40 official intents with the genuine model | **33/40** (24 December), **32/40** (27 December, stricter marking), **0 constraint violations** | First attempts on two earlier commits. Not repeated on the released code |
| 200 new requests without any model | 91/200 | How far the rules alone get |
| MCP server from outside | 410 of 411 checks | The one failure was corrected afterwards |
| CI on the released commit | 665 database tests, 194 in Chrome, none failed | The model is scripted there |
| Production smoke | All steps passed, with 6 requests to the genuine model | The deployed service works. No rate |

A task of the last official run took 1.2 seconds at the median, 8.2 MCP calls and one model request, about $0.00075 at list price, with nothing billed. That was on a laptop and not on the free host.

[Evaluation](docs/EVALUATION.md#what-was-measured-and-what-each-number-means) says what each number proves and what it does not, with the failures.

## Run it

Node 24, PostgreSQL and the [challenge data](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip) in `data/twiggy_genie_v1`.

```bash
git clone https://github.com/dhanushgowdars/nivaala.git
cd nivaala
npm ci
cp .env.example .env    # then fill in the database and, if you like, a model key
npm run db:migrate
npm run db:seed
npm run build
npm start               # http://localhost:3000
```

[Setup](docs/SETUP.md) goes through it step by step, for Windows too, with every setting and the tests. Without a model key everything works except the model.

## Known limits

- An allergy or a diet put in unusual words can be missed: 2 of 18 unseen sentences, then 0 of 16 after the correction. One saved in the profile always holds.
- Menus list seven allergens and nothing about traces.
- Genie sometimes asks once more than needed, and may answer Hindi in Hinglish. Its steps stream live, its text arrives in one piece.
- On 27 December production had no weather report, for a [cause not confirmed](docs/WEATHER.md#in-production-27-december-2026). Suggestions then follow the time of day.
- Not tested: real phones and microphones, Claude Desktop, Cursor.

Everything open is in the [roadmap](docs/ROADMAP.md#outstanding-checks).

## Built with AI

Claude Code wrote most of the code, tests and documents, after a start with ChatGPT and Codex. The developer set scope and policy, reviewed each stage and approved each release. [AI usage](docs/AI_USAGE.md) has the log by date, with what was checked and how.

## Documents

| To | Read |
|---|---|
| Try and judge it | [Evaluator guide](docs/EVALUATOR_GUIDE.md) · [Features](docs/FEATURES.md) · [Evaluation](docs/EVALUATION.md) · [Acceptance register](docs/FINAL_ACCEPTANCE_REGISTER.md) |
| Understand it | [Architecture](ARCHITECTURE.md) · [API](docs/API.md) · [Design](docs/DESIGN.md) · [Model comparison](docs/BENCHMARK.md) · [Weather, data by Open-Meteo.com](docs/WEATHER.md) |
| Run or connect it | [Setup](docs/SETUP.md) · [MCP](docs/MCP.md) · [Deployment](docs/DEPLOYMENT.md) · [Development](docs/DEVELOPMENT.md) |
| Follow the work | [Project guide](PROJECT.md) · [Roadmap](docs/ROADMAP.md) · [Releases](docs/RELEASE.md) · [Changelog](docs/CHANGELOG.md) · [Independent audit](docs/INDEPENDENT_AUDIT.md) · [AI usage](docs/AI_USAGE.md) |
