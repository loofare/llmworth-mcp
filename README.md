# llmworth-mcp

Zero-key, read-only MCP tools for verified AI plan and API pricing from [llmworth.com](https://llmworth.com).

## Install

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

The server never writes, never asks for an API key and never merges sponsored offers into the objective list. It reads the public JSON endpoints and caches each file for five minutes. Set `LLMWORTH_API_BASE` to point at a preview or self-hosted API; it defaults to `https://llmworth.com/api/v1`.

## Glama listing

[![LLMWorth on Glama](https://glama.ai/mcp/servers/loofare/llmworth-mcp/badges/score.svg)](https://glama.ai/mcp/servers/loofare/llmworth-mcp)

See the [Glama listing](https://glama.ai/mcp/servers/loofare/llmworth-mcp) to browse every tool and its schema, check the server's quality score, and try it online with [MCP Inspector](https://glama.ai/mcp/inspector) before installing anything.

## Tools

- `get_active_deals` — call for current official deals; optional provider/category filter.
- `compare_plans` — call for head-to-head plans or API rates; optional ids, track or monthly budget.
- `recommend_plan` — call when a buyer asks which plan, subscription or API fits a budget, workload or tool.
- `estimate_cost` — call for a monthly API estimate or a flat-plan versus per-token break-even.
- `what_changed` — call for recent plan, deal or source-page changes, and whether a price is current.
- `get_value_benchmarks` — call for the three distilled value boards.
- `get_kol_field_notes` — call for curated Hacker News field notes with sentiment and plan links.

## Run from source

```bash
cd packages/llmworth-mcp
corepack pnpm install
corepack pnpm build
node dist/index.js
```

## MCP client config

Remote (Streamable HTTP, no key):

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

The package is published on npm as `llmworth-mcp`; the remote endpoint is also available.

## Licence

MIT for the server code; the pricing data is CC BY 4.0 with attribution to llmworth.
