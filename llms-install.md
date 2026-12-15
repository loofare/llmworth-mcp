# Installing `llmworth-mcp` (Agent Instructions for Cline & MCP Hosts)

`llmworth-mcp` 0.4.2 is a zero-key, read-only MCP server for verified AI coding-plan prices, four-track model routes (API, flat coding plans, free tiers, local Ollama), active official deals, token-cost break-even math, and 111 voice, video, image and GPU cloud API routes from `https://llmworth.com`.

No API key, account, or environment variable is required.

## Option 1 — Hosted Streamable HTTP (Fastest, No Local Process)

Add the following entry to your MCP settings (`cline_mcp_settings.json`, `.mcp.json`, or client MCP config):

```json
{
  "mcpServers": {
    "llmworth": {
      "type": "streamableHttp",
      "url": "https://mcp.llmworth.com/mcp",
      "disabled": false,
      "autoApprove": [
        "find_model_routes",
        "get_active_deals",
        "compare_plans",
        "compare_multimodal_pricing",
        "recommend_plan",
        "estimate_cost",
        "what_changed",
        "get_value_benchmarks",
        "get_kol_field_notes"
      ]
    }
  }
}
```

## Option 2 — Local Stdio via `npx` (Requires Node.js >= 20)

If the host prefers a local stdio process:

```json
{
  "mcpServers": {
    "llmworth": {
      "command": "npx",
      "args": ["-y", "llmworth-mcp"],
      "disabled": false,
      "autoApprove": [
        "find_model_routes",
        "get_active_deals",
        "compare_plans",
        "compare_multimodal_pricing",
        "recommend_plan",
        "estimate_cost",
        "what_changed",
        "get_value_benchmarks",
        "get_kol_field_notes"
      ]
    }
  }
}
```

## Verification

1. Confirm all 9 read-only tools are registered (including `compare_multimodal_pricing` for 78 voice/video/image routes): `find_model_routes`, `get_active_deals`, `compare_plans`, `compare_multimodal_pricing`, `recommend_plan`, `estimate_cost`, `what_changed`, `get_value_benchmarks`, `get_kol_field_notes`.
2. Call `find_model_routes` with `{"model_query": "deepseek"}`, `compare_multimodal_pricing` with `{"modality": "tts"}`, or `get_active_deals` with `{"limit": 3}`.
3. Verify the response contains official `source_url` and `verified_at` dates. No secrets or write permissions are needed.
