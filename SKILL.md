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

- `get_active_deals` — call for current official deals.
- `compare_plans` — call for head-to-head plans or API rates.
- `recommend_plan` — call when a buyer asks which plan or API fits a budget, workload or tool.
- `estimate_cost` — call for a monthly API estimate or flat-plan break-even.
- `what_changed` — call for recent ledger changes and price freshness.
- `get_value_benchmarks` — call for the three value boards.
- `get_kol_field_notes` — call for curated Hacker News field notes.

Remote endpoint: `https://mcp.llmworth.com/mcp` (Streamable HTTP, no key). Set `LLMWORTH_API_BASE` for a preview or self-hosted API. The package is not yet on npm.
