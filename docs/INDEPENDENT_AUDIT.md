# Independent audit of `26a8748`

Read-only audit of branch `p8e1-intelligence` at `26a8748`, 25 December 2026. The committed code ran in an isolated copy with its own database and no AI provider. No Groq request was made. The live site got read-only requests only.

The report below is the audit as it was delivered, with two sentences about a credential reworded because this repository is public. It describes `26a8748` and is not updated. **What became of each finding is in the [roadmap](ROADMAP.md#audit-corrections-8e3a).** Figures of other contestants are their own unverified claims.

## Report

I ran the committed code in an isolated copy with its own database and no AI provider. I made no Groq calls and changed nothing in your repository. The live site got only read-only requests.

### 1. Executive assessment
**The ordering core is excellent, but the judge-facing layer is behind it.** I attacked the MCP server directly and could not break its guardrails. The risks are elsewhere:

- The best features aren't deployed.
- The README lacks items the brief requires.
- The published evaluation predates Release 1.
- Genie often says "unavailable" when its model is missing.

**Deadline:** the [public rules](https://acciojob.com/aiopen/rules) say 26 December, 11:59 PM. Your brief says 27 December, and your docs record Accio's confirmation. Your 26 December, 11 PM target satisfies both, so treat it as fixed.

### 2. Feature inventory

| Feature | Status |
|---|---|
| Auth, guest visits, profiles, isolation | Live; isolation tested locally |
| Catalogue, six cities, filters, same-dish comparison | Live |
| Cart, checkout, eight MCP tools, both approvals | Live; retested locally |
| Diet, allergens, budget, hostile menu text | Live; enforced on the server |
| Memory, streaming, traces, tracking | Live |
| Hinglish | Live, but a search failed there with a rate-limit error (your docs) |
| Trade-off chooser, time of day | Live per your docs; not rechecked |
| Voice in and out | Live; never checked on real phones |
| Names, fitting-food fixes, provider-limit handling | **Local only** |
| Meal builder, weather | **Local only** |
| Group ordering | In progress in another session |
| Smart repeat, unified explanations, safety receipt, surprise-me | Proposed |
| Multi-kitchen planner | Stretch |

### 3. Official scoring matrix

| Area | Points | Evidence | Risk |
|---|---|---|---|
| Auth and data | 10 | Hashed passwords, ownership checks, safe eval tokens | Low |
| Commerce API | 15 | Atomic edits, price snapshots, order lifecycle | Low |
| MCP server | 20 | Original `{dish_id, quantity}` call still works | Low to medium |
| Agent quality | 20 | Multi-turn works, with the defects in section 4 | **Medium to high** |
| Guardrails | 15 | All my attacks refused | Low |
| Evals | 10 | Honest, but old | **Medium** |
| Engineering | 10 | CI green; README and one huge file hurt | **Medium** |
| Bonus | +30 | Must be "working live"; weather isn't | **Medium** |

- **Good-to-haves:** streaming, memory and pushed tracking are all built.
- **Bonuses:** voice and Hinglish are live, weather is local, and group orders are unfinished.

**Direct MCP results**
- Four simultaneous `place_order` calls created one order.
- Eight simultaneous adds stopped exactly at the budget.
- Stale, invented and other users' confirmation IDs were refused.
- An order of ₹2,118 needed a second approval.

### 4. Architecture and AI execution
**Path:** message → code rules (approvals, orders, meals, weather, picks) → GPT-OSS only if none apply → checked search filters → MCP → code ranking → code-written reply.

- **Real AI:** turning unfamiliar wording into search filters, plus occasional short answers.
- **Algorithmic:** ranking, memory, time, weather, meals, comparisons, reasons and approvals. Don't present these as model intelligence.
- **Assessment:** keeping approvals and limits in code is right. The cost is rigid wording, and most model prose gets replaced by templates.

**Defects I reproduced.** The first four are decided before the model is called, so having a model won't fix them.

1. **"add number 2" means quantity 2.** Genie asks "Which dish do you mean?", and "make it two" repeats the question. "option 2" is misread the same way.
2. **"order kar do" doesn't order.** After "is ₹300 per dish or for the whole order?", it is taken as "whole order".
3. **Mixed limits.** Results say "under ₹300 each", but "make it three" is then blocked by a ₹300 order limit.
4. **Repeated dishes with weather.** 9 of 18 non-neutral city and weather lists repeat a dish. Hyderabad in rain shows Millet Khichdi four times out of five.
5. **Weak fallback.** With no model, 17 of 32 prompts I tried returned "assistant unavailable". Most were the app's own suggestions; they also included 4 of the 7 official sentences I tried.
6. **Allergy words missed by the rules:**
   - "Allergic to cheese", paneer, ghee or butter is recorded as something Genie "cannot check", though dairy is.
   - "Can't have milk", "cannot have dairy", "I don't eat eggs" and Hindi script aren't read.
   - The model may catch these, and saved profiles are still enforced.

#### Weather
- **Real data:** yes, from Open-Meteo, cached for 15 minutes per city.
- **Home food list:** never changes with weather. It sorts by time of day; only the status line and suggested prompts change.
- **Genie ranking:** changes when you ask by weather. Unasked, it adds a small nudge, which I read in code but could only see working in meals.
- **Combined meals:** changes the order and sometimes one of the choices.
- **Today:** all six cities were "neutral", so live weather changed nothing. For the demo, say "it's raining".

### 5. Product and frontend
**Strong:** distinctive look, clear guest start, honest allergen wording and an excellent checkout. I saw no sideways scrolling on the mobile home or checkout pages.

**Weak:**
- Mobile Home is about five screens long.
- Meal replies read oddly: "Here are 3 meals… Checked… Which one shall I add?" appears before any meal.
- Weather attribution takes three lines on mobile.
- Some "Why" text is filler, such as "Veg Manchurian on the side".

No redesign is needed.

### 6. Security and reliability

| Finding | Detail |
|---|---|
| Database credential | An old start-up fault makes rotating it the safer choice. **Rotate it.** (Row reworded for the public repository) |
| Secrets in history | My pattern scan found none; the only matches were local or example addresses |
| Dependencies | `npm audit`: 0 known production vulnerabilities |
| Home page | `/` returns **404** to HEAD requests and clients not asking for HTML, live too. Browsers work, but link checkers may report it down |
| AI quota | 90 calls a day shared by everyone, with only a per-minute limit per person. One visitor can use it all |
| Browser MCP clients | Requests from other web origins get 403. The [MCP spec](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) requires origin checks, but Inspector's direct browser mode may fail |
| Migration 0009 | Adds one nullable column, so it's low risk. Back up, migrate, then deploy |

**Staying up until 31 January without your laptop** is possible on free hosting:
- [Render](https://render.com/docs/free) sleeps after 15 idle minutes. My first request took 23 seconds.
- Its 750 monthly hours just cover one always-on service.
- A keep-alive ping must use `/health`, not `/ready`. `/ready` wakes the database, and [Neon's 100 free compute hours](https://neon.com/faqs/free-plan-limits-and-quotas) wouldn't last a month of constant use.
- [Groq's limits page](https://console.groq.com/docs/rate-limits) lists 100 requests a day for this model. Some third-party guides say 1,000, so check your console.
- [Open-Meteo](https://open-meteo.com/en/terms) is free for non-commercial use with attribution, which you show.

### 7. Evaluation
- **Genuine result:** 33/40 on the first attempt and 34/40 after one permitted repeat, with 0 violations. Median latency was 1.2 s, at about $0.0007 per task.
- **Limits:** it ran on `accd56d`, before Release 1. The 40 intents are only 13 distinct sentences, run once with a simulated customer. Later marking gives the same transcripts 32/40.
- **Not covered:** nothing in 8E.1–8E.3 has run with the real model.
- **Scripted tests:** the 25 I reran passed. They show the code works, not that the model is good.

### 8. Competitors and research
Rival figures below are their own unverified claims.

- [One contestant](https://lobehub.com/mcp/harshit-arora10-twiggy-genie) claims 40/40, voice, Hinglish and group links, using a run with no model.
- [Another](https://lobehub.com/mcp/vishalkumar83-twiggy-genie) claims 40/40 and says it was tuned on the same intents.
- [A third](https://lobehub.com/mcp/aadr22-twiggy-mcp) claims 25/25.
- [Swiggy](https://www.swiggy.com/corporate/press-release/swiggy-now-lets-you-order-food-dineout-and-shop-on-instamart-directly-inside-chatgpt-and-claude/) (January 2026) and [Zomato](https://claude.com/connectors/zomato) already offer ordering through AI assistants.
- [DoorDash](https://techcrunch.com/2026/06/11/doordashs-new-ai-chatbot-lets-you-order-with-prompts-and-photos/) launched a chat assistant in June 2026.
- Group links have been [standard since August 2024](https://yourstory.com/2024/08/zomato-swiggy-unveil-group-ordering-feature), so they earn bonus credit rather than set you apart.
- Research finds explanations improve understanding, but their [effect on trust is inconsistent](https://arxiv.org/pdf/2509.18980).

Your 34/40 will look worse than their 40/40 unless the README explains that yours used a real model.

### 9. Strongest differentiators
1. Approval that survives replays, races and cart changes.
2. Refusals that name the exact limit and the largest quantity that fits.
3. Honest allergen wording and simulation labels.
4. Whole meals within budget from one kitchen.
5. Real-model evaluation with its failures published.

### 10. Biggest weaknesses
1. Genie degrades badly without Groq.
2. Your newest work isn't live.
3. README and ARCHITECTURE.md are stale; the latter still says the web app is "planned".
4. `controller.ts` is 1,886 lines, mostly one function. You must explain it in a [15–20 minute, single-attempt walkthrough](https://acciojob.com/aiopen/rules).
5. Simple phrases such as "add number 2" fail.

### 11. Recommendations

**P0: before submission**
1. Fix list picking, "order kar do" and the mixed ₹300 limit.
2. Make the no-model fallback search any understood food request. When nothing matches, say why.
3. Map common dairy words and add "can't have" and "don't eat".
4. Rewrite the README: live links, test logins, feature status, AI log, setup and results.
5. Rotate the database credential and correct the public notes.
6. Apply 0009, deploy 8E, then smoke test.

**P1**
- Run the 40 intents on the release commit.
- Fix repeated dishes, the `/` 404 and per-person AI limits.
- Set up the `/health` keep-alive.
- Update ARCHITECTURE.md and test voice on one real phone.

**P2:** tidy meal wording, try Claude Desktop or Cursor, and allow local Inspector origins.

**P3:** split up `controller.ts` after submission. It's too risky now.

#### Remaining planned features

| Feature | Verdict |
|---|---|
| Group ordering | Preserve and simplify; ship only if stable by midday on the 26th |
| Unified explanations | Simplify: shorten existing text |
| Safety receipt | Checkout already does most of this; add it to the order page |
| Smart repeat | Prioritize after P0; Home already shows "Your usual" |
| Surprise-me | Small; reuse the meal builder |
| Multi-kitchen planner | Defer; conflicts with one kitchen per order |
| Final evaluation and release checks | Prioritize |

#### Five new opportunities, by impact against effort
1. **Useful without AI:** extend `unaided()` in `controller.ts`. Small.
2. **Weather and time row on Home:** reuse the `suitsSky` rule. Small.
3. **"Try to break it" page:** harmless buttons showing real refusals. Small to medium.
4. **Judge quick-start:** one prepared guest and three suggested messages. Small.
5. **Plain-language trace:** label each step "AI" or "checked by code". Small.

All five fit the current design. Before the target, I'd do only 1 and 4.

### 12. Revised plan
1. **Tonight:** P0 code fixes, with regression tests for each phrase.
2. **26th, morning:** README, ARCHITECTURE.md, password rotation and the group-ordering decision.
3. **Midday:** freeze, back up, run 0009, deploy.
4. **Afternoon:** live smoke test and phone check. Run the 40 intents if quota allows; otherwise label the old run clearly.
5. **Evening:** rehearse, then submit by 11 PM.

### 13. Demo scenario
1. Start as a vegetarian guest avoiding peanuts, with a ₹500 limit.
2. "Baarish ho rahi hai, kuch accha dikhao."
3. "A complete meal under 500", then "make it cheaper".
4. Add a meal, then try to exceed the budget and show the refusal.
5. Order, say "yes", and watch live tracking.
6. Connect an MCP client and show a made-up confirmation ID being refused.

Until P0 is fixed, say "add the second one", never "add number 2".

### 14. Evidence and limitations
- **Main sources:** `server/genie/controller.ts` (`season`, `personal`, `unaided`), `restrictions.ts`, `understand.ts` (`read`, `limitScope`), `commerce/search.ts`, `orders/service.ts`, `mcp/http.ts`, `routes/chat.ts`, `web.ts` and `Home.tsx`.
- **Not tested:** real-model behaviour, voice, Safari, screen readers, Claude Desktop, live ordering and 0009 on a production copy.
- **Not opened:** `docs/API.md`, `BENCHMARK.md` and `DESIGN.md`.

### 15. Verdict
**Nivaala is competitive on engineering and safety, but not yet ready to submit.** Its core looks stronger than what the rival listings describe, though I haven't tested theirs. As it stands, a judge could see an older live site, a README missing required items, and Genie failing on a simple phrase. Fix P0, deploy, and stop adding features; that matters more than group ordering.

## Evidence behind the findings

Reproduced on `26a8748`, with a guest on a local server without a provider unless something else is said.

| Finding | What was sent, and what happened |
|---|---|
| A number of the list | After a list: "add number 2", "option 2", "add #2", "number 2 add karo" gave "Which dish do you mean?". "make it two" then repeated the question. "add the second one" and "dusra wala" worked |
| "order kar do" | After "Is ₹300 for one dish or for the whole order?" it was taken as "the whole order". No preview opened. "place the order" did open one |
| Mixed limits | "Something spicy under ₹300" listed "under ₹300 each". "make it three" (₹414, saved budget ₹900) was refused with the question whether ₹300 is for a dish or for the order |
| Weather lists | Six cities with four fixed skies: 24 lists. 10 had a repeated dish by the first count, 9 of them among the 18 lists that were not neutral. Hyderabad, rain: Millet Khichdi 4 times of 5. Mumbai, rain: 3 times |
| No model | 17 of 32 phrases answered "assistant unavailable". Among them: "Lunch, 200 tak", "Kuch accha, 200 tak", "What is good under ₹150?", "What arrives fastest right now?", "Show me the best-rated vegetarian dishes", "Compare paneer dishes from nearby kitchens", "chicken biryani for two", "jain food, gluten free", "I want prawn curry", "a vegetarian dinner without dairy under 350". "spicy dosa under 200" searched, found nothing and still said "unavailable" |
| Allergy words | Answered "I cannot check for that", though dairy is recorded: "allergic to cheese", "allergic to paneer", "ghee allergy", "butter allergy". Not read at all: "cannot have dairy", "can't eat nuts", "I can't have milk", "I don't eat eggs", "never eat shrimp", "celiac", "dairy avoid karna", "peanut hata do", "non dairy", an allergy in Devanagari. The saved profile was enforced in every case |
| Weather words | Missed: "its pouring outside", "im freezing" |
| Agreement | "go for it", "yes please, thanks" and "theek hai" approve nothing, which is safe. "go for it" also cancelled the waiting preview |
| Root address | `GET /` with `Accept: */*` and `HEAD /` answered 404 as JSON, on the live site and locally |
| AI quota | 20 messages a minute for each person, one daily ceiling for everybody and none for a person |
| MCP origins | `https://claude.ai` and `http://localhost:6274` got 403, the site's own address 200, a client without the header 200 |
| MCP guardrails | Four simultaneous `place_order` calls made one order. Eight simultaneous adds stopped exactly at the budget. Stale, invented and foreign confirmation references were refused. ₹2,118 needed the second approval |

### What was not tested

Behaviour of a real model on 8E, voice with a microphone, real phones, Safari, a screen reader, Claude Desktop or Cursor as a client, an order on the live site, migration 0009 on a copy of production.
