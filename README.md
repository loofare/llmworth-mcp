# llmworth-mcp — Verified AI Coding Plans, Multimodal & GPU Pricing (MCP · OpenAPI 3.1 · CLI)

Zero-key, read-only **AI coding plan pricing**, **LLM API token rate**, **multimodal (TTS/ASR/video/image)** and **serverless GPU cloud (H100/H200/B200/B300/L40S/A100)** MCP server, OpenAPI 3.1 REST API, and CLI backed by daily-verified official sources at [llmworth.com](https://llmworth.com). Every record carries `source_url`, `verified_at`, and `status` (`active` | `expired` | `unverified`) with zero guessed numbers (`null` = not publicly disclosed) and zero login or API keys.

[![LLMWorth on Glama](https://glama.ai/mcp/servers/loofare/llmworth-mcp/badges/score.svg)](https://glama.ai/mcp/servers/loofare/llmworth-mcp)
[![npm version](https://img.shields.io/npm/v/llmworth-mcp.svg)](https://www.npmjs.com/package/llmworth-mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

- **Hosted MCP endpoint (Streamable HTTP, zero key):** `https://mcp.llmworth.com/mcp`
- **OpenAPI 3.1 spec & REST base:** `https://mcp.llmworth.com/openapi.json` · `https://mcp.llmworth.com/api/v2`
- **Official MCP Registry ID:** `com.llmworth/mcp` (`v0.4.2`)
- **Open Datasets (CC BY 4.0):** [Hugging Face](https://huggingface.co/datasets/loofare/llmworth-ai-pricing) · [Kaggle](https://www.kaggle.com/datasets/davidyinai/llmworth-ai-pricing) · [`/api/v1/plans.json`](https://llmworth.com/api/v1/plans.json) · [`/api/v1/multimodal.json`](https://llmworth.com/api/v1/multimodal.json)

## Why LLMWorth (Beyond Static Token Price Sheets)

Raw per-token JSON sheets already exist. LLMWorth focuses on what coding agents and developers actually trip over when budgeting:

- **Coding-plan quota & break-even math:** Flat subscriptions ($18–$200/mo across Claude Code, Codex, Windsurf, Z.ai, OpenCode, Command Code, Synthetic) vs metered BYOK APIs with cache hits and off-peak/batch discounts.
- **Active promos & zero-expired hygiene:** Daily automated official-page verification (`verified_at` + automatic expiry flips) so agents never recommend dead deals.
- **Multimodal & GPU cloud billing traps:** 111 live-verified TTS, ASR, realtime voice, video, image, and GPU routes (Kokoro, ElevenLabs, Fish Audio UTF-8 byte billing, Deepgram, MiniMax, Kling, Veo, FLUX, Modal, RunPod, Replicate, fal.ai) with cross-router arbitrage ratios.
- **Transparent commercial labels:** Objective rankings are never for sale. Approved affiliate links (ElevenLabs via PartnerStack, Fish Audio via FirstPromoter) and referral-credit links (RunPod) are explicitly labeled (`link_type`, `is_affiliate`, `is_referral`), while `official_url` always returns the clean non-tracking source URL.

## Quick Start: MCP, REST API & CLI

### 1. Claude Code (Hosted Streamable HTTP — zero install)

```bash
claude mcp add --transport http llmworth https://mcp.llmworth.com/mcp
```

### 2. Cursor / Claude Desktop / Windsurf (`stdio` or Streamable HTTP)

Remote Streamable HTTP (no local process, no API key):

```json
{
  "mcpServers": {
    "llmworth": {
      "url": "https://mcp.llmworth.com/mcp"
    }
  }
}
```

Local `stdio` via `npx`:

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

### 3. OpenAPI 3.1 REST Examples (`curl`, zero key)

```bash
# Find cheapest routes for DeepSeek across API, plans, free tiers and Ollama
curl -s "https://mcp.llmworth.com/api/v2/model-routes?model_query=deepseek&workload_preset=agent"

# Compare active deals across coding plans and APIs
curl -s "https://mcp.llmworth.com/api/v2/deals?category=coding_plan"

# Recommend plans under $20/month for daily coding with Claude Code
curl -s "https://mcp.llmworth.com/api/v2/recommend?monthly_budget_usd=20&workload=daily_coding&tools_used=Claude%20Code"

# Estimate 100 GPU hours on H100 across Modal, RunPod, Replicate and fal.ai
curl -s "https://mcp.llmworth.com/api/v2/multimodal?modality=gpu&model_or_provider=h100&workload_units=100"

# Check verified price and deal changes since a date
curl -s "https://mcp.llmworth.com/api/v2/changes?since=2026-12-10&limit=10"
```

### 4. CLI Examples (`npx -y llmworth-mcp`)

```bash
npx -y llmworth-mcp route deepseek
npx -y llmworth-mcp deals
npx -y llmworth-mcp recommend 20
npx -y llmworth-mcp media tts
npx -y llmworth-mcp media video minimax
npx -y llmworth-mcp media gpu h100
```

## Which Tool to Call (9 Read-Only MCP Tools)

| Tool | Use when… | Do not use for… | Key params |
|---|---|---|---|
| `find_model_routes` | Finding where one model (DeepSeek, Claude, GPT, Gemini, GLM, Kimi, Mistral, Qwen) is cheapest across API, plans, free tiers and local Ollama. | General catalog browsing (`compare_plans`) or custom token math (`estimate_cost`). | `model_query`, `workload_preset`, `allow_third_party_cloud`, `local_vram_gb`, `compatible_tool` |
| `get_active_deals` | Listing currently active AI coding plan or LLM API promos, free tiers and expiring discounts. | Past price changes or expired deals; use `what_changed`. | `provider`, `category`, `limit` |
| `compare_plans` | Browsing plans/API rates by track or budget, or inspecting specific plan IDs side by side. | Scenario recommendations (`recommend_plan`) or token-volume math (`estimate_cost`). | `track`, `max_monthly_usd`, `ids`, `limit` |
| `compare_multimodal_pricing` | Comparing AI voice (TTS/ASR/realtime), video, image and GPU cloud hourly pricing across 111 routes with billing traps and `referral_credit` / `affiliate` disclosure. | Text LLM coding plans; use `find_model_routes`. | `modality`, `model_or_provider`, `workload_units`, `mode`, `commercial_only`, `max_normalized_usd`, `limit` |
| `recommend_plan` | Picking the best plan or BYOK API for a budget, workload or editor/CLI stack, including two-leg stacks and local Ollama alternatives. | Single-model lookup (`find_model_routes`) or custom token math (`estimate_cost`). | `monthly_budget_usd`, `workload`, `tools_used`, `free_only`, `local_vram_gb`, `limit` |
| `estimate_cost` | Computing monthly LLM API token cost with cache and off-peak/batch discounts vs flat plans ($18–$100). | Browsing plans or promos (`compare_plans`, `get_active_deals`). | `preset`, `input_m_tokens`, `output_m_tokens`, `cache_pct`, `discount_pct`, `rate_ids` |
| `what_changed` | Reading the timestamped price-change and deal-expiry ledger or running a watchlist digest. | Listing all active deals; use `get_active_deals`. | `since`, `record_type`, `provider`, `watchlist`, `limit` |
| `get_value_benchmarks` | Checking which model or plan leads distilled value boards (`overall_value`, `coding_value`, `free_ultralow`). | Full plan pricing or deals (`compare_plans`, `get_active_deals`). | `board_id` |
| `get_kol_field_notes` | Reading curated practitioner reports and Hacker News field notes on specific plans. | Official pricing, deals or benchmarks (`compare_plans`, `get_active_deals`, `get_value_benchmarks`). | `topic_plan_id`, `sentiment`, `limit` |

## Verified Release Changelog

- **`v0.4.2` (2026-12-15):** Added `referral_credit` recognition (`is_referral`, `referral_url`, clean `official_url` separation) across `outboundUrl`, `citeItem`, and `compare_multimodal_pricing`; added GPU hourly `workload_units` math (`100 GPU hours` across Modal, RunPod, Replicate, fal.ai); upgraded remote Worker to strict Zod `outputSchema` and Agent Skills `0.2.0` discovery (`https://llmworth.com/skill.md`).
- **`v0.4.1` (2026-12-13):** Added explicit `affiliate` link disclosure (`is_affiliate`, `affiliate_url`, clean `official_url`) and normalized video/image workload estimates.
- **`v0.4.0` (2026-12-13):** Shipped 9th tool `compare_multimodal_pricing`, `/api/v2/multimodal` REST endpoint, and `llmworth-mcp media` CLI subcommand covering 111 voice, video, image and GPU cloud routes.
- **`v0.3.0` (2026-12-10):** Added `find_model_routes` (4-track model routing including Ollama VRAM checks), two-leg stack advisor in `recommend_plan`, CLI mode, and OpenAPI 3.1 dual protocol.
- **`v0.2.3` (2026-12-09):** Disambiguated tool descriptions for deterministic agent routing; published to Official MCP Registry (`com.llmworth/mcp`).

## Data Provenance & Safety

- Every tool is strictly read-only: `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`.
- Zero API key, cookie, account or local file access required.
- Public JSON feeds are cached in memory for 5 minutes and automatically refreshed from daily official-page verification runs.
- Every price carries `source_url` and `verified_at`; undisclosed values remain `null` ("Not publicly disclosed").
- `partner_offers` is kept isolated and empty; sponsored items are never mixed into objective comparisons.
- **Sister tools (clear boundaries):** For Day-0 full-stack, database and auth architecture use [InitArch](https://initarch.com/); for existing-codebase architecture and security review use [ArchRay](https://archray.dev/).

## Configuration & Run from Source

Set `LLMWORTH_API_BASE` to point at a preview or self-hosted API (defaults to `https://llmworth.com/api/v1`).

```bash
corepack pnpm install
corepack pnpm build
corepack pnpm check
corepack pnpm smoke:remote
corepack pnpm probe:remote
```

Self-tests send `x-llmworth-selftest: 1` so they are excluded from external metrics. Manual `curl` checks should pass the same header.

## License

MIT for the server code; the verified pricing dataset is CC BY 4.0 with attribution to [LLMWorth](https://llmworth.com).
