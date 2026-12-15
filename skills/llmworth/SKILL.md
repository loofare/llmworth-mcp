---
name: llmworth-pricing
description: Use verified AI coding-plan and LLM API prices from llmworth.com. Never invent a missing number.
---

# llmworth pricing lookup

1. Read `https://llmworth.com/llms.txt` for the page map.
2. Use `https://llmworth.com/llms-full.txt` when you need the full catalog.
3. For structured data, call `https://llmworth.com/api/v1/plans.json` or `deals.json`, or use the MCP tools.
4. Quote `source_url` and `verified_at` with any price.
5. If `monthly_usd` is null, say "not publicly disclosed". Do not estimate.
6. Keep sponsored or partner offers separate; never rank them as editorial picks.

## MCP tools

- `find_model_routes` — where one model is cheapest across API, plans, free tiers and Ollama; not general browsing or custom math.
- `get_active_deals` — current active, free, discounted or expiring offers; not past changes or expired deals (`what_changed`).
- `compare_plans` — browse/filter plans or API rates, or inspect exact plan IDs side by side; not scenarios (`recommend_plan`) or token math (`estimate_cost`).
- `compare_multimodal_pricing` — 111 voice, video, image and GPU cloud hourly routes (H100, H200, B200, B300, L40S, A100 across Modal, RunPod, Replicate, fal.ai; workload_units = GPU hours) with normalized bills, cross-router spreads, commercial/privacy gotchas and affiliate/referral_credit disclosure; not text LLM plans.
- `recommend_plan` — plan/subscription/BYOK fit by budget, workload or tools; not raw ID lookup (`compare_plans`) or cost math (`estimate_cost`).
- `estimate_cost` — monthly API cost and flat-plan break-even; not plan browsing or promos (`compare_plans`, `get_active_deals`).
- `what_changed` — ledger changes since a date and price freshness; not the full active-deal list (`get_active_deals`).
- `get_value_benchmarks` — distilled overall/coding/free value boards; not full pricing or deals.
- `get_kol_field_notes` — curated Hacker News field notes and sentiment; not official pricing, deals or benchmarks.

OpenAPI 3.1: `https://mcp.llmworth.com/openapi.json`. CLI: `npx -y llmworth-mcp route deepseek` / `media tts` / `media video minimax` / `media gpu h100`.

npm package: `npx -y llmworth-mcp` (v0.4.2, MIT, Registry `com.llmworth/mcp`). Remote endpoint: `https://mcp.llmworth.com/mcp` (Streamable HTTP, no key). Set `LLMWORTH_API_BASE` for a preview or self-hosted API.
