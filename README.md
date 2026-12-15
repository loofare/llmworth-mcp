# llmworth-mcp

Zero-key, read-only MCP tools for verified AI plan and API pricing from [llmworth.com](https://llmworth.com). Current release: v0.4.2.

[![LLMWorth on Glama](https://glama.ai/mcp/servers/loofare/llmworth-mcp/badges/score.svg)](https://glama.ai/mcp/servers/loofare/llmworth-mcp)

## Install & Connect

```bash
npx -y llmworth-mcp
```

Claude Desktop / Cursor:

```json
{
  "mcpServers": {
    "llmworth": {
      "command": "npx",
      "args": ["-y", "llmworth-mcp"]
    }
  }
}
```

Remote Streamable HTTP (no key):

```json
{
  "mcpServers": {
    "llmworth": {
      "url": "https://mcp.llmworth.com/mcp"
    }
  }
}
```

Local source package:

```json
{
  "mcpServers": {
    "llmworth": {
      "command": "node",
      "args": ["/absolute/path/to/packages/llmworth-mcp/dist/index.js"]
    }
  }
}
```

## Which Tool to Call

| Tool | Use when… | Do not use for… | Key params |
|---|---|---|---|
| `find_model_routes` | Where one model is cheapest across API, plans, free tiers and Ollama. | General catalog browsing (`compare_plans`) or custom token math (`estimate_cost`). | `model_query`, `workload_preset`, `allow_third_party_cloud`, `local_vram_gb`, `compatible_tool` |
| `get_active_deals` | Which AI coding plans or LLM API deals are active, free, discounted or expiring. | Past price changes or expired deals; use `what_changed`. | `provider`, `category`, `limit` |
| `compare_plans` | Browsing plans/API rates by track or budget, or inspecting specific plan IDs side by side. | Scenario recommendations (`recommend_plan`) or token-volume math (`estimate_cost`). | `track`, `max_monthly_usd`, `ids`, `limit` |
| `compare_multimodal_pricing` | AI voice, video, image and GPU cloud hourly comparison; character/hour/minute/second/image/GPU-hour bills; 111 routes across Kokoro, ElevenLabs, MiniMax H3, Kling, Veo, FLUX, Nano Banana, Modal, RunPod, Replicate and fal.ai, with referral_credit disclosure. | Text LLM coding plans; use `find_model_routes`. | `modality`, `model_or_provider`, `workload_units`, `mode`, `commercial_only`, `max_normalized_usd`, `limit` |
| `recommend_plan` | Which plan or BYOK API fits a budget, workload or tools, including two-leg stacks and local Ollama alternatives. | Single-model route lookup (`find_model_routes`) or custom token math (`estimate_cost`). | `monthly_budget_usd`, `workload`, `tools_used`, `free_only`, `local_vram_gb`, `limit` |
| `estimate_cost` | Monthly LLM API cost, or whether a flat plan ($18–$100) beats pay-per-token. | Browsing plans or promos (`compare_plans`, `get_active_deals`). | `preset`, `input_m_tokens`, `output_m_tokens`, `cache_pct`, `discount_pct`, `rate_ids` |
| `what_changed` | What changed since a date, or a personalized watchlist digest. | Listing all active deals; use `get_active_deals`. | `since`, `record_type`, `provider`, `watchlist`, `limit` |
| `get_value_benchmarks` | Which model or plan leads the distilled value boards. | Full plan pricing or deals (`compare_plans`, `get_active_deals`). | `board_id` |
| `get_kol_field_notes` | Practitioner reports, Hacker News sentiment and field notes. | Official pricing, deals or benchmarks (`compare_plans`, `get_active_deals`, `get_value_benchmarks`). | `topic_plan_id`, `sentiment`, `limit` |

## OpenAPI 3.1 & CLI

- REST base: `https://mcp.llmworth.com/api/v2`
- OpenAPI: `https://mcp.llmworth.com/openapi.json` (7 paths incl. `/api/v2/multimodal`)
- CLI: `npx -y llmworth-mcp route deepseek`, `npx -y llmworth-mcp deals`, `npx -y llmworth-mcp recommend 30`, `npx -y llmworth-mcp media tts` / `npx -y llmworth-mcp media video minimax` / `npx -y llmworth-mcp media gpu h100`

## Data Provenance & Safety

- Every tool is read-only: `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`.
- No API key, cookie or login is required.
- Each public JSON file is cached in memory for five minutes.
- Every price carries `source_url` and `verified_at`.
- `null` means "Not publicly disclosed" — the server never fills a missing number.
- `partner_offers` is always empty; sponsored inventory is never merged into editorial results.

## Configuration

Set `LLMWORTH_API_BASE` to use a preview or self-hosted API. It defaults to `https://llmworth.com/api/v1`.

## Run from Source & Self-Test

```bash
cd packages/llmworth-mcp
corepack pnpm install
corepack pnpm build
corepack pnpm check
corepack pnpm smoke:remote
corepack pnpm probe:remote
```

Self-tests send `x-llmworth-selftest: 1` so they are excluded from external metrics. Manual `curl` checks should send the same header.

## Licence

MIT for the server code; the pricing data is CC BY 4.0 with attribution to llmworth.
