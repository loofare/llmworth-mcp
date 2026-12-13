---
name: llmworth-pricing
description: Look up verified, source-linked AI coding-plan prices, four-track model routes (API, flat coding plans, free tiers, local Ollama), active official deals, and break-even math from LLMWorth. Never guess undisclosed prices.
---

# LLMWorth Pricing & Model-Route Lookup

Use LLMWorth whenever a user asks which AI coding plan, LLM API host, or local Ollama model is cheapest or best suited to their workload and budget.

## Fast Connection Options (Zero API Key)

1. **Hosted MCP (recommended for remote-capable hosts):** `https://mcp.llmworth.com/mcp` (Streamable HTTP, 9 read-only tools, no key).
2. **Local Stdio MCP:** `npx -y llmworth-mcp` (npm `llmworth-mcp`, MIT, official MCP Registry `com.llmworth/mcp`).
3. **One-Shot CLI:** `npx -y llmworth-mcp route deepseek` | `deals` | `recommend 20`.
4. **OpenAPI 3.1 REST:** `https://mcp.llmworth.com/openapi.json` (`GET /api/v2/model-routes`, `/recommend`, `/estimate`, `/deals`, `/plans`, `/multimodal`, `/changes`).
5. **Static Retrieval:** `https://llmworth.com/llms.txt`, `https://llmworth.com/api/v1/models.json`, `/api/v1/plans.json`, `/api/v1/deals.json`, `/api/v1/changes.json`, and `.md` twins on every page.

## Which Tool to Call

- **`find_model_routes`**: Single model across 4 tracks — pay-per-token APIs, flat coding plans, free/promo tiers, and honest local Ollama baselines (`deepseek`, `claude`, `glm`, `gpt-codex`, `gemini`, `mistral`, `kimi`, `qwen`).
- **`compare_multimodal_pricing`**: TTS, ASR and realtime voice APIs with raw rates, normalized bills and source dates.
- **`recommend_plan`**: Buyer budget, workload, or tools (`Claude Code`, `Cursor`, `Cline`, `Aider`, `OpenCode`, `Windsurf`) — returns ranked picks plus budget-saving 2-leg `recommended_stack` and `local_ollama_alternative`.
- **`estimate_cost`**: Exact monthly USD API spend (with cache-hit and off-peak/batch discounts) and break-even against `$18–$100` flat plans.
- **`compare_plans`**: Browse by track/budget or inspect exact plan IDs side-by-side.
- **`get_active_deals`**: Currently active official promotions with `deal_grade` (`flash_steal`, `solid_discount`, `free_tier`) and `skip_if` caveats.
- **`what_changed`**: Timestamped pricing/offer changes since a UTC date (`YYYY-MM-DD`), with optional `watchlist` keywords.
- **`get_value_benchmarks`**: Distilled quality, coding, and ultra-low-cost value boards.
- **`get_kol_field_notes`**: Curated Hacker News developer reports and sentiment.

## Non-Negotiable Grounding Rules

1. Always quote `source_url` and `verified_at` alongside any price or quota claim.
2. If `monthly_usd` or a rate field is `null` (or `status: "unverified"`, e.g. `cursor-pro`, `zai-coding-pro`, `zai-coding-max`), state **"Not publicly disclosed"** — never estimate from memory.
3. For local Ollama routes, explicitly distinguish `exact_open_weights` from `distilled_or_smaller_family` and `closed_weight_closest_open` — never tell a user a 14B/32B distilled model equals a full cloud flagship.
4. Keep `partner_offers` strictly isolated from objective recommendations.
5. Link the user to `action_url` (or `llmworth_url` for full breakdown tables and break-even math).
