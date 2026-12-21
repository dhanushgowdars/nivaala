# AI usage and verification

Record meaningful contributions with an actual date, tool, accepted and rejected suggestions, checks, unresolved limits and a commit reference when available. Keep the README summary accurate. Never include secrets or personal prompts.

| Date | Assistance | Decision and verification |
|---|---|---|
| 21 Dec 2026 | ChatGPT and Codex planning and starter | Adopted one shared provider boundary and repository handoff. Dropped separate assistant-specific files. Reviewed the challenge dataset and validated counts. |
| 21 Dec 2026 | Gemini 3.1 Flash-Lite runtime probes | Developer logged three English successes. Two 503s and one local timeout on a repeated Hinglish request leave its quality unknown. No assumption about the cause. |
| 21 Dec 2026 | Cloudflare Llama 3.3 70B runtime probes and AI-assisted diagnosis | The two search cases returned quoted booleans and integers. Retained strict scoring, added field-specific conversion, tested false and rejected invalid types. Developer observed 18 offline passes and 4/6 raw, 6/6 normalized on a live rerun. No live provider switch tested. |
| 21 Dec 2026 | Codex documentation and comparison runner | Added paired single-turn prompts, independent provider selection, status command and four offline tests. 22 passed in the packaging workspace. Paired live results, developer review and full application verification pending. |

## Repeatable entry

Record the task and change, why the developer kept or rejected it, commands run, observed evidence, remaining uncertainty and one design explanation. For provider comparisons record model ID, date, tested revision, raw and normalized scores, latency, errors and skips. Separate offline, live synthetic and official evaluation results. Do not substitute tool argument scores for completed orders.
