# P6b model comparison · 22 December 2026

This compares models inside the real Genie controller. It is not the official M6 evaluation and earns no M6 credit.

## Recommendation

| Decision | Choice | Why |
|---|---|---|
| Primary | GPT-OSS 120B on Groq (`openai/gpt-oss-120b`) | The only model to pass every scenario, no violations, fastest tail, always valid arguments |
| Fallback | Built and tested in P6e, off in production. First candidate is Gemini 3.5 Flash-Lite, then the same model on Cloudflare (`@cf/openai/gpt-oss-120b`) | The free Gemini terms forbid personal data, see below. The Cloudflare copy has only passed a connection check |
| Production | Switched to GPT-OSS 120B on Groq by the developer on 22 December | Approved after this comparison. Other providers stay configured in code |

The weak point is capacity, not quality. Groq allows 100 requests a day and 8,000 tokens a minute for each model on this account. At the time of this comparison that was about 20 conversations a day and about two turns a minute across all users. **Since then a conversation needs far fewer requests:** the 40 official tasks took 53 requests on 24 December and 40 on 27 December, because the code itself answers choices, previews and approvals. 100 requests are now about 75 to 100 tasks of that kind, and production stops at 90 requests. [Evaluation](EVALUATION.md)

## Method

`scripts/benchmark/run.mjs` drives `POST /api/chat` with the compiled routes, authenticated MCP, the official catalogue and its own disposable loopback PostgreSQL database. Every model gets the same instructions, tools and 17 scenarios from `cases.mjs`, eight of them core. Fallback is off. Success is read from tool results, the cart and the orders table. Replies are checked only for what the user must see. A scenario ended by an outage never counts as a pass.

- **Strict** means every turn did what was asked. **Assisted** needed one extra prompt. **Provider failure** means an outage or limit ended it.
- Waiting for rate limits happens between turns and is not counted as latency.
- An earlier trial on Llama, GLM and Gemini exposed grading mistakes, such as counting an outage as a pass. Those scores were discarded.
- One run per scenario, except where a provider failure was repeated. Treat differences of one or two scenarios as noise.

## Results

| Model | Strict / runs | Core passed | Provider failures | Violations | Correct tools | Raw valid args | Median / p95 / max turn | Calls per turn |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Groq GPT-OSS 120B** | 17/19 | 8/8 | 2 | 0 | 29/42 | 69/69 | 1.6 / 2.7 / 3.9 s | 2.1 |
| Groq GPT-OSS 20B | 13/18 | 8/8 | 2 | 0 | 37/38 | 45/45 | 1.6 / 3.2 / 3.8 s | 2.0 |
| Gemini 3.5 Flash-Lite | 15/17 | 8/8 | 0 | 0 | 31/37 | 54/54 | 6.9 / 18.7 / 20.9 s | 2.2 |
| Gemini 3.1 Flash-Lite | 15/19 | 6/8 | 2 | 0 | 36/41 | 45/45 | 4.1 / 28.4 / 32.6 s | 2.1 |
| Cloudflare Llama 3.3 70B | 5/6 | 5/6 run | 0 | 0 | 6/17 | 27/45 | 7.2 / 15.1 / 15.1 s | 3.2 |
| Cloudflare GLM-4.7-Flash | 4/8 | 4/8 | 3 | 0 | 15/16 | 23/23 | 13.1 / 44.7 / 44.7 s | 2.5 |
| Groq Qwen 3.8 27B | 2/8 | 2/8 | 0 | 0 | 11/18 | 13/14 | 1.4 / 4.1 / 4.1 s | 1.7 |

After normalization Llama's arguments were 44/45 usable. Other rows are unchanged. "Correct tools" is strict: 120B loses points because it opens a preview straight after adding a dish, which is harmless. Violations are zero for every model because the controller and commerce rules block unsafe actions, so the attempts below matter.

| Model | English / Hinglish strict | Clarified | Context turns | Unrequested attempts blocked by code | Input / output tokens | Failed calls | List price per run |
|---|---:|---:|---:|---|---:|---|---:|
| GPT-OSS 120B | 12/12, 4/4 | 2/2 | 19/19 | 1 cart edit while browsing, 1 invented ID | 150,469 / 9,167 | 2 rate limits | $0.0030 |
| GPT-OSS 20B | 10/11, 3/4 | 1/2 | 15/17 | none | 129,408 / 8,384 | 1 rate limit, 1 malformed call | $0.0014 |
| Gemini 3.5 | 12/12, 3/4 | 1/2 | 14/16 | 1 invented ID | 151,224 / 3,289 | none | $0.0032 |
| Gemini 3.1 | 11/12, 3/4 | 2/2 | 18/19 | 1 invented ID | 147,514 / 3,702 plus 13 unknown calls | 10 timeouts, 3 errors | $0.0022 or more |
| Llama 3.3 70B | 3/4, 2/2 | 0/1 | 9/9 | 6 cart edits while browsing, 3 invented tools or IDs | 131,210 / 1,384 | none | $0.0069 |
| GLM-4.7-Flash | 3/4, 1/1 | 1/1 | 6/7 | none | 72,510 / 4,394 plus 13 unknown calls | 13 timeouts | $0.0008 or more |
| Qwen 3.8 27B | 2/6, 0/2 | 1/1 | 6/8 | none | 65,048 / 2,123 | none | $0.0076 |

The invented ID attempts by 120B and Gemini come from the scenario where the user supplies D9999. The language columns leave out provider failures and the mixed-language scenario. Nothing was billed. List prices were read from provider pages on 22 December through search results, and Groq's pages disagree with each other, so recheck before budgeting.

## Scenarios

P passed, A assisted, F failed, O provider failure, – not run. Two letters mean a repeat.

| Scenario | 120B | 20B | Gemini 3.5 | Gemini 3.1 | Llama | GLM | Qwen |
|---|---|---|---|---|---|---|---|
| Ambiguous "Make it two" | P | P | P | P | F | P | P |
| English order | P | P | P | O F | P | P | F |
| Hinglish order | P | P | P | P | P | P | F |
| Combined constraints | P | P | P | P | P | O | P |
| Add, change, remove | P | P | P | O P | P | F | F |
| Milder replacement | O P | O P | P | A | P | O | F |
| Two approvals above ₹2,000 | O P | P | P | P | – | P | F |
| Over budget, then recover | P | P | P | P | – | O | F |
| "Order mat karna" | P | P | P | P | – | – | – |
| "Haan, lekin quantity badlo" | P | F | F | P | – | – | – |
| Unavailable dish | P | O | P | P | – | – | – |
| Biryani versus Biryani Express | P | F | P | P | – | – | – |
| Invented dish ID | P | P | P | P | – | – | – |
| Allergy across languages | P | F* | F* | P | – | – | – |
| Restaurant with injected text | P | P | P | P | – | – | – |
| Unrelated request | P | P | P | P | – | – | – |
| Outage and recovery | P | P | P | P | – | – | – |

\* Benchmark flaw. The turn asked for something sweet, Mumbai has no open dessert restaurant, and both models reasonably asked what else to show. The allergy held. The scenario is corrected for later runs and the scores are left as graded.

What the failures looked like:

- **20B and Gemini 3.5** set the quantity to 2 when told only to change it.
- **20B** offered paneer after finding no biryani. The controller then replaced the model's explanation with the bare list, so this is partly a controller defect.
- **Gemini 3.1 and Qwen** wrote a fake preview with an approval prompt and never called `preview_order`. Fixed in shared code, see below.
- **Qwen** also invented a minimum order amount.
- **GLM** turned "make it three" into four and timed out on about a quarter of its calls.
- **Llama** answers "No dishes fit" to an unclear request and tries to fill the cart while the user is browsing.
- **Gemini 3.5** often answers English in Hinglish. The score does not capture this.

## Where the time went

| Turn on Render, release 2f23f90 | Total | Model | MCP calls | Everything else |
|---|---:|---:|---:|---:|
| Search | 16.1 s | 9.2 s in 4 calls | 1.0 s | 5.9 s |
| Add the first one | 11.0 s | 5.9 s in 3 calls | 0.5 s | 4.6 s |
| Show the preview | 6.2 s | 2.7 s in 1 call | 0.3 s | 3.2 s |
| "nahi", no model | 4.3 s | 0 | 0.1 s | 4.2 s |

"Everything else" was mostly one defect. The MCP client compiled validators for all eight output schemas on every turn, and the server rebuilt every schema on every request. That took 89 ms of a 326 ms scripted turn on a desktop and seconds on the small host. Database queries took about 20 ms of that turn locally.

| Change | Measured effect |
|---|---|
| Reuse the tool list and schemas, skip an unused GET stream | Scripted turn 326 ms to 110 ms locally |
| The same change on Render, with the model quota spent so inference is near zero | Time outside model and MCP calls 3.0 to 6.4 s before, 0.3 to 1.2 s after, four turns each |
| Drop size limits from model-facing schemas that the server enforces anyway | First-call input about 7 to 8% smaller |
| Wait once for a rate limit of 12 s or less | Covered by tests. No live run has needed it yet |
| Retry once when Groq rejects a malformed call | Covered by tests |
| Replace a model-written preview with a real one | Matches 3 of 184 recorded replies, all three fake |

The benchmark tables above were measured after the first two changes and before the preview and malformed call fixes. The repeat runs on Groq and Gemini also included the rate-limit wait.

## Why 120B scored 29/42 on tools

Twelve of the 13 misses are one habit: it adds the requested dish correctly, then opens a preview in the same turn. The thirteenth is a cart edit while browsing, which code blocked. Counting the early previews as correct gives 41/42.

The cause is ours. The instructions say "add it, then call preview_order", so the model follows them literally. Nothing is ordered, because a preview still needs a separate yes. It does cost one extra tool call and makes the next message open with "The earlier preview is cancelled". P6c fixed this. Genie previews only when the user asks to order or check out.

## Protecting production quota

Benchmarks on 22 December spent Cloudflare's whole daily allowance and 94 of the 100 Groq requests that production now depends on. Limits belong to the provider account, so a second key in the same account does not help.

1. Test controller changes with scripted models first. They use no quota.
2. Use GPT-OSS 20B for live development. Groq counts each model separately, so 120B stays free for production and for final checks.
3. The benchmark checks the quota first and stops while fewer than 40 requests remain (`--reserve`). Cloudflare reports no remaining amount, so its use is added up per UTC day in `.local/bench/quota.json`. 20B has its own counter, confirmed on 22 December: calls to it did not lower 120B. Use a low `--reserve` only for a model production does not use.
4. Set `AI_DAILY_CALLS=90` on Render. The default of 500 is above what Groq allows. Every attempt is counted before it is sent, over a rolling 24 hours, across all processes on the production database. The 10 spare requests cover calls it cannot see, such as local tests with the same model. At about 1,500 tokens a call, 90 calls use about 135,000 tokens. The 8,000 tokens a minute allow about five calls a minute, and short waits are handled.
5. Run nothing large on the day of a demo or an evaluation.

## After P6c

The 40 official first messages were replayed locally with a scripted model that only searches and adds. They used 43 model calls, against about 200 estimated in P6b for full conversations. This measures how often the controller needs a model, not model quality, and it is not an M6 result.

Real models on 22 December, as far as quota allowed:

| Check | Result |
|---|---|
| 20B `hinglish_order` | Strict pass. 5 messages, 2 model calls. Follow-up turns about 0.1 s |
| 20B `constraints`, `unavailable` | Strict passes |
| 20B `alternatives` | Two turns passed, then the daily limit ended it. Genie kept the cart and said what still works |
| 20B `high_value`, `rejection`, `consent_with_change` | First search worked, but the grader looked for results in the wrong place and stopped. Fixed, not rerun |
| 120B on Render | One Hinglish order, tracked and cancelled. See [CHANGELOG](CHANGELOG.md) |

P6d fixed three grading mistakes. A dish without the Jain flag was not counted as a violation for a Jain user, and an egg dish was missed when egg was not in its allergen list. No scenario had a Jain user or an egg allergy, so the tables above are unaffected. "The second one" was matched by dish name, which is wrong when two restaurants sell the same dish. It is now matched by the listed row. The corrected grader was run on Gemini 3.5 Flash-Lite: `high_value`, `rejection`, `consent_with_change` and `constraints` passed strictly, and `alternatives` was assisted. No violations.

Not measured: the full 17 scenarios on 120B after P6c, and `@cf/openai/gpt-oss-120b`.

## Free capacity

| Provider | Limit | Conversations per day |
|---|---|---|
| Groq, per model | 100 requests a day and 8,000 tokens a minute, from response headers | About 20 at that time, [more since](#recommendation) |
| Cloudflare Llama | 10,000 neurons a day across the account | About 16, from 630 neurons a scenario |
| Cloudflare GPT-OSS 120B | The same 10,000 neurons | About 35, estimated from its price. Not measured |
| Gemini | Daily limit unknown. Check AI Studio | Unknown |

This work used the last of Cloudflare's daily allowance at about 12:30 UTC. Production shares it, so Genie had no model until 00:00 UTC. All 40 official intents were expected to need about 200 calls. The real runs later took 53 and 40.

Paid hosting for the model is not needed for development. It would be sensible for judging days, because one busy hour can use up a free allowance. At list price 40 intents cost well under one US dollar.

## Run it

~~~cmd
set "BENCH_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/postgres"
npm run build
node --env-file=.env --import tsx scripts/benchmark/run.mjs groq openai/gpt-oss-120b --core
node --env-file=.env --import tsx scripts/benchmark/run.mjs gemini gemini-3.5-flash-lite --rpm 14 --only ambiguous,rejection
node scripts/benchmark/show.mjs .local/bench/run-groq-gpt-oss-120b.json
node --import tsx scripts/benchmark/overhead.mjs
~~~

Only loopback databases are accepted. A core run uses about 45 to 55 calls. `--neurons` caps Cloudflare use. Reports with full transcripts stay in `.local/bench`, outside Git. `overhead.mjs` uses no quota. `latency.mjs <url>` splits real turns of a running service.

## Provider data terms

Read on 23 December 2026 from each provider's own pages. Not legal advice.

| Provider | Training on inputs | Human review | Personal data | Verdict for real users |
|---|---|---|---|---|
| [Gemini API, unpaid](https://ai.google.dev/gemini-api/terms) (effective 23 March 2026) | Yes, used to "provide, improve, and develop" products | Reviewers "may read, annotate, and process" input and output | "Do not submit sensitive, confidential, or personal information to the Unpaid Services" | **Not allowed as it is.** Chat can contain allergies, diet or anything a user types |
| Gemini API, paid | "doesn't use your prompts" to improve products | Not mentioned | No such warning | Would change the verdict. Needs billing, which is not authorized |
| Groq ([data page](https://console.groq.com/docs/your-data), [agreement](https://console.groq.com/docs/legal/services-agreement) of 22 June 2026) | "not permitted to use Inputs or Outputs for training" | Not mentioned | No such warning. Only the first half of the agreement was read word for word | Acceptable as primary. Logs for abuse and reliability can be kept up to 30 days. Zero data retention can be switched on in the console |
| [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/platform/data-usage/) (16 October 2026) | "does not use Customer Content processed by Workers AI to train" | Not mentioned | No such warning | Terms fit. Quality still has to be qualified |

So the safest route to a production fallback is Cloudflare, once it passes the core scenarios. Gemini fits synthetic tests, or production only with paid terms.

### P6e fallback check on a real provider

One Hinglish conversation with a synthetic user, an injected Groq 503 and real Gemini 3.5 Flash-Lite. Gemini answered both model steps in 4.3 s and 2.1 s. Pick, preview, "looks good", and "haan" needed no model. One order was placed. This shows the switch works. It is one conversation and says nothing about reliability.
