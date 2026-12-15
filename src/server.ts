import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { payload } from './client.js';
import {
  runCompareMultimodal,
  runComparePlans,
  runEstimateCost,
  runFindModelRoutes,
  runGetActiveDeals,
  runGetKolFieldNotes,
  runGetValueBenchmarks,
  runRecommendPlan,
  runWhatChanged,
} from './handlers.js';
import { VERSION } from './version.js';

export interface ServerEvent {
  event: 'initialize' | 'list_tools' | 'tool_call' | 'openapi_call';
  tool?: string | null;
  client_name?: string | null;
  client_version?: string | null;
  args?: string | null;
  ok?: boolean | null;
  ms?: number | null;
}

export interface CreateServerOptions {
  onEvent?: (event: ServerEvent) => void;
}

function sanitizeArgs(args: Record<string, unknown> | undefined, schema: Record<string, unknown>): string | null {
  if (!args) return null;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (!(key in schema) || value === undefined) continue;
    if (Array.isArray(value)) out[key] = value.slice(0, 10).map((item) => (typeof item === 'string' ? item.slice(0, 60) : item));
    else if (typeof value === 'string') out[key] = value.slice(0, 60);
    else if (typeof value === 'number' || typeof value === 'boolean') out[key] = value;
  }
  return Object.keys(out).length > 0 ? JSON.stringify(out) : null;
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

export function createServer(opts: CreateServerOptions = {}): McpServer {
  const server = new McpServer({ name: 'llmworth-mcp', version: VERSION });
  const register = (name: string, description: string, schema: Record<string, unknown>, handler: (args: any) => Promise<unknown>) => {
    server.tool(name, description, schema as any, READ_ONLY as any, (async (args: any) => {
      const started = Date.now();
      let ok = true;
      try { return await handler(args); }
      catch (error) { ok = false; throw error; }
      finally { opts.onEvent?.({ event: 'tool_call', tool: name, args: sanitizeArgs(args, schema), ok, ms: Date.now() - started }); }
    }) as any);
  };

  register(
    'find_model_routes',
    'Call when a user asks where a specific AI model (DeepSeek, Claude, GLM, GPT/Codex, Gemini, Mistral, Kimi, Qwen) is cheapest across APIs, flat coding plans, free tiers, and local Ollama. Returns 4-track routes with source_url, verified_at, and honest local caveats. Do not use for general catalog browsing (compare_plans) or custom token math (estimate_cost).',
    {
      model_query: z.string().optional().describe('Model slug, name, family, or alias, e.g. "deepseek", "GLM-5.3", "Claude". Omit for the eight-model index.'),
      workload_preset: z.enum(['solo', 'agent', 'batch']).optional().describe('Optional cost-model preset for API estimates: solo 15M/3M, agent 60M/12M, batch 100M/20M.'),
      allow_third_party_cloud: z.boolean().optional().describe('Default true. Set false to keep only official API routes and drop third-party hosts.'),
      local_vram_gb: z.number().nonnegative().optional().describe('Optional local VRAM/unified memory in GB; each Ollama route gets fits_local_vram.'),
      compatible_tool: z.string().optional().describe('Case-insensitive substring filter on subscription compatible_tools, e.g. "Claude Code".'),
    },
    async (args) => payload(await runFindModelRoutes(args, 'mcp')),
  );

  register(
    'get_active_deals',
    'Call when a user asks which AI coding plans or LLM API deals are currently active, free, discounted, or expiring. Returns live deals with deal_grade, skip_if, source_url, verified_at and separate empty partner_offers. Do not use for past price changes or expired deals — use what_changed instead.',
    {
      provider: z.string().optional().describe('Exact case-sensitive provider name, e.g. "DeepSeek", "Z.ai", "Claude". Omit for all.'),
      category: z.enum(['coding_plan', 'api_inference', 'consumer_baseline']).optional().describe('Offer category filter. Omit for all.'),
      limit: z.number().int().min(1).max(50).optional().describe('Maximum active deals (1-50, default 20).'),
    },
    async (args) => payload(await runGetActiveDeals(args, 'mcp')),
  );

  register(
    'compare_plans',
    'Call when a user wants to browse AI plans/API rates by track or budget, or inspect specific plan IDs. Returns price_display, monthly_usd (null if undisclosed), source_url and not_found IDs. Do not use for single-model cross-channel lookup (find_model_routes), scenario recommendations (recommend_plan), or token math (estimate_cost).',
    {
      track: z.enum(['coding_plan', 'api_inference', 'consumer_baseline']).optional().describe('Plan track filter. Ignored when ids is provided.'),
      max_monthly_usd: z.number().nonnegative().optional().describe('Maximum monthly flat price in USD. Excludes null/per-token rows; ignored when ids is provided.'),
      ids: z.array(z.string()).max(20).optional().describe('Exact plan IDs for side-by-side lookup. Overrides track and max_monthly_usd; unknown IDs return in not_found.'),
      limit: z.number().int().min(1).max(50).optional().describe('Maximum plans (1-50, default 20).'),
    },
    async (args) => payload(await runComparePlans(args, 'mcp')),
  );

  register(
    'get_value_benchmarks',
    'Call when a user asks which AI model or coding plan leads distilled benchmark boards (overall_value, coding_value, free_ultralow). Returns ranked models with upstream citations and cheapest verified plan_id. Do not use for plan pricing or deals — use compare_plans or get_active_deals.',
    { board_id: z.enum(['overall_value', 'coding_value', 'free_ultralow']).optional().describe('Filter to one board; omit for all three.') },
    async (args) => payload(await runGetValueBenchmarks(args)),
  );

  register(
    'get_kol_field_notes',
    'Call when a user asks what developers report in practice about an AI coding tool or plan (curated Hacker News field notes with sentiment, verdict, key points, source_url). Do not use for official pricing, deals or benchmarks — use compare_plans, get_active_deals or get_value_benchmarks.',
    {
      topic_plan_id: z.string().optional().describe('Exact plan ID the field note covers, e.g. "claude-pro". Omit for all.'),
      sentiment: z.enum(['positive', 'mixed', 'negative']).optional().describe('Filter by sentiment. Omit for all.'),
      limit: z.number().int().min(1).max(20).optional().describe('Maximum field notes (1-20, default 10).'),
    },
    async (args) => payload(await runGetKolFieldNotes(args)),
  );

  register(
    'recommend_plan',
    'Call when a user asks which AI coding plan or BYOK API fits their budget, workload or tools, including possible two-leg stacks and local Ollama alternatives. Do not use for single-model route lookup (find_model_routes) or custom token math (estimate_cost).',
    {
      monthly_budget_usd: z.number().nonnegative().optional().describe('Monthly flat-plan budget in USD, e.g. 20 (0 means free routes only).'),
      workload: z.enum(['light_chat', 'daily_coding', 'heavy_agent', 'api_byok', 'app_builder', 'team']).optional().describe('Primary usage pattern.'),
      tools_used: z.array(z.string()).max(20).optional().describe('Tools/editors used, e.g. ["Claude Code", "Cline", "Cursor"].'),
      free_only: z.boolean().optional().describe('Set true to restrict flat recommendations to $0 tiers.'),
      local_vram_gb: z.number().nonnegative().optional().describe('Optional local VRAM in GB to annotate Ollama alternatives.'),
      limit: z.number().int().min(1).max(10).optional().describe('Maximum picks per list (1-10, default 5).'),
    },
    async (args) => payload(await runRecommendPlan(args, 'mcp')),
  );

  register(
    'estimate_cost',
    'Call when a user asks what a monthly LLM API token workload will cost, or whether a flat coding plan ($18-$100) beats pay-per-token APIs. Applies cache and off-peak/batch discounts and returns sorted rates plus break-even. Do not use to browse plans or promos — use compare_plans or get_active_deals.',
    {
      preset: z.enum(['solo', 'agent', 'batch']).optional().describe('Preset: solo 15M/3M, agent 60M/12M, batch 100M/20M.'),
      input_m_tokens: z.number().nonnegative().optional().describe('Monthly input tokens in millions.'),
      output_m_tokens: z.number().nonnegative().optional().describe('Monthly output tokens in millions.'),
      cache_pct: z.number().min(0).max(90).optional().describe('Percent of input from cache (0-90).'),
      discount_pct: z.number().min(0).max(100).optional().describe('Percent eligible for off-peak/batch discount (0-100).'),
      rate_ids: z.array(z.string()).max(20).optional().describe('Specific cost-model rate IDs; omit for all rates.'),
    },
    async (args) => payload(await runEstimateCost(args, 'mcp')),
  );

  register(
    'compare_multimodal_pricing',
    'Call when a user compares AI voice (TTS, ASR, realtime), video, image or GPU hourly math (H100, H200, B200, B300, L40S, A100 at Modal, RunPod, Replicate, fal.ai; workload_units = GPU hours), or checks cross-router spreads. Returns raw rates, normalized cost, gotchas, referral_credit disclosure and source_url. Do not use for text LLM coding plans — use find_model_routes.',
    {
      modality: z.enum(['tts', 'asr', 'realtime_voice', 'video', 'image', 'doc_parse', 'gpu']).optional().describe('Voice/multimodal modality filter: tts, asr, realtime_voice, video, image, doc_parse or gpu.'),
      model_or_provider: z.string().optional().describe('Case-insensitive substring match on id, canonical model, provider or model name, e.g. "kokoro", "minimax", "nano-banana" or "Deepgram".'),
      workload_units: z.number().nonnegative().optional().describe('Optional volume: chars for tts, hours for asr, minutes for realtime_voice, output seconds for video, image count for image, or GPU hours for gpu.'),
      mode: z.enum(['sync', 'batch', 'streaming', 'realtime', 'subscription']).optional().describe('Billing mode filter.'),
      commercial_only: z.boolean().optional().describe('Set true to return only commercial_ok PAYG routes and exclude non-commercial/paid-tier-only traps.'),
      max_normalized_usd: z.number().nonnegative().optional().describe('Maximum normalized unit price in USD (excludes null/token-only routes).'),
      limit: z.number().int().min(1).max(50).optional().describe('Maximum routes (1-50, default 20).'),
    },
    async (args) => payload(await runCompareMultimodal(args, 'mcp')),
  );

  register(
    'what_changed',
    'Call when a user asks what changed in AI plan or API pricing since a date, or wants a watchlist digest. Reads the timestamped ledger from 2026-12-07; source_page entries are pending review, not confirmed price changes. Do not use for all active deals — use get_active_deals.',
    {
      since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Inclusive UTC start date YYYY-MM-DD, e.g. "2026-12-07".'),
      record_type: z.enum(['plan', 'deal', 'multimodal', 'source_page']).optional().describe('Filter by entry type.'),
      provider: z.string().optional().describe('Exact provider name.'),
      watchlist: z.array(z.string()).max(20).optional().describe('Keywords matched against record_id, provider, name or source_url.'),
      limit: z.number().int().min(1).max(100).optional().describe('Maximum entries (1-100, default 50).'),
    },
    async (args) => payload(await runWhatChanged(args, 'mcp')),
  );

  return server;
}
