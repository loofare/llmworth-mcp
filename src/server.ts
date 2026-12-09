import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  ATTRIBUTION,
  CITATION_INSTRUCTION,
  benchmarksFile,
  bestForFile,
  changesFile,
  citeItem,
  citedResponse,
  costModelFile,
  dealsFile,
  notesFile,
  outboundUrl,
  payload,
  plansFile,
  type ChangeEntry,
  type CostRate,
  type Deal,
  type Plan,
} from './client.js';

import { VERSION } from './version.js';

export interface ServerEvent {
  event: 'initialize' | 'list_tools' | 'tool_call';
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
    if (Array.isArray(value)) {
      out[key] = value.slice(0, 10).map((item) => (typeof item === 'string' ? item.slice(0, 60) : item));
    } else if (typeof value === 'string') {
      out[key] = value.slice(0, 60);
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      out[key] = value;
    }
  }
  return Object.keys(out).length > 0 ? JSON.stringify(out) : null;
}

// Every tool reads a public dataset and returns it; none of them change state.
const READ_ONLY: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean } = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

export function createServer(opts: CreateServerOptions = {}): McpServer {
  const server = new McpServer({ name: 'llmworth-mcp', version: VERSION });
  const onEvent = opts.onEvent;
  const register = (
    name: string,
    description: string,
    schema: Record<string, unknown>,
    handler: (args: any, extra: any) => Promise<unknown>,
  ): void => {
    server.tool(name, description, schema as any, READ_ONLY as any, (async (args: any, extra: any) => {
      const started = Date.now();
      let ok = true;
      try {
        return await handler(args, extra);
      } catch (error) {
        ok = false;
        throw error;
      } finally {
        onEvent?.({
          event: 'tool_call',
          tool: name,
          args: sanitizeArgs(args, schema),
          ok,
          ms: Date.now() - started,
        });
      }
    }) as any);
  };


const SCENARIO_RULES: Array<{ slug: string; rule: string }> = [
  { slug: 'free-ai-coding', rule: 'free_only or monthly_budget_usd === 0' },
  { slug: 'api-agents', rule: 'tools include cline/aider/opencode/byok, or workload api_byok' },
  { slug: 'claude-code-heavy', rule: 'tools include Claude Code and workload heavy_agent' },
  { slug: 'ide-switchers', rule: 'tools include cursor' },
  { slug: 'solo-mvp-builders', rule: 'workload app_builder' },
  { slug: 'under-20', rule: 'monthly_budget_usd <= 20' },
];
const SCENARIO_ORDER = SCENARIO_RULES.map((item) => item.slug);

function estimate(
  row: CostRate,
  inputM: number,
  outputM: number,
  cachePct: number,
  discountPct: number,
): number {
  const cacheShare = Math.min(Math.max(cachePct, 0), 90) / 100;
  const discountedShare = Math.min(Math.max(discountPct, 0), 100) / 100;
  const cacheTokens = inputM * cacheShare;
  const freshTokens = inputM - cacheTokens;
  const blended = (rate: number, isCache: boolean) => {
    const cacheFactor = isCache && !row.cacheAlsoDiscounted ? 1 : row.discountFactor;
    return rate * (1 - discountedShare + discountedShare * cacheFactor);
  };
  return (
    freshTokens * blended(row.input, false) +
    cacheTokens * blended(row.cache, true) +
    outputM * blended(row.output, false)
  );
}

const round2 = (value: number) => Number(value.toFixed(2));

function isRemoved(entry: ChangeEntry): boolean {
  return entry.field === '_record' && (entry.old === 'removed' || entry.new === 'removed');
}

register(
  'get_active_deals',
  'Call when a user asks which AI coding plans or LLM API deals are currently active, free, discounted, or expiring. Returns live active deals with discount_summary, expires_at, source_url, verified_at, action_url, and separate empty partner_offers (cached 5m). Do not use for past price changes or expired deals — use what_changed instead.',
  {
    provider: z.string().optional().describe('Exact case-sensitive provider name, e.g. "DeepSeek", "Z.ai", "Claude", "OpenRouter". Omit for all providers.'),
    category: z.enum(['coding_plan', 'api_inference', 'consumer_baseline']).optional().describe('Filter by offer category: coding_plan, api_inference, or consumer_baseline. Omit for all categories.'),
    limit: z.number().int().min(1).max(50).optional().describe('Maximum active deals to return (1-50, default 20).'),
  },
  async ({ provider, category, limit }) => {
    const file = await dealsFile();
    const items = file.items
      .filter((deal) => deal.status === 'active')
      .filter((deal) => (provider ? deal.provider === provider : true))
      .filter((deal) => (category ? deal.category === category : true))
      .slice(0, limit ?? 20)
      .map(citeItem);
    return payload(
      citedResponse(
        {
          items,
          partner_offers: [],
          note: 'Official links only. An empty partner_offers array means no sponsored inventory is mixed in.',
        },
        file.updated_at,
      ),
    );
  },
);

register(
  'compare_plans',
  'Call when a user wants to browse AI plans/API rates by track or budget, or inspect specific plan IDs side-by-side. Returns price_display, monthly_usd (null if undisclosed), price_basis, source_url, verified_at, and not_found IDs. Do not use for scenario recommendations (use recommend_plan) or monthly token-volume math (use estimate_cost).',
  {
    track: z.enum(['coding_plan', 'api_inference', 'consumer_baseline']).optional().describe('Plan track filter (coding_plan, api_inference, consumer_baseline). Ignored when ids is provided.'),
    max_monthly_usd: z.number().nonnegative().optional().describe('Maximum monthly flat price in USD, e.g. 20. Excludes null/per-token rows; ignored when ids is provided.'),
    ids: z.array(z.string()).max(20).optional().describe('Exact plan IDs for side-by-side detail lookup, e.g. ["claude-pro", "zai-coding-lite", "deepseek-flash"]. Overrides track and max_monthly_usd; unknown IDs return in not_found.'),
    limit: z.number().int().min(1).max(50).optional().describe('Maximum plans to return (1-50, default 20).'),
  },
  async ({ track, max_monthly_usd, ids, limit }) => {
    const file = await plansFile();
    let items: Plan[];
    const not_found: string[] = [];
    if (ids && ids.length > 0) {
      const byId = new Map(file.items.map((plan) => [plan.id, plan]));
      items = ids.flatMap((id: string) => {
        const plan = byId.get(id);
        if (!plan) {
          not_found.push(id);
          return [];
        }
        return [plan];
      });
      if (limit) items = items.slice(0, limit);
    } else {
      items = file.items
        .filter((plan) => (track ? plan.track === track : true))
        .filter((plan) =>
          max_monthly_usd === undefined
            ? true
            : plan.monthly_usd !== null && plan.monthly_usd <= max_monthly_usd,
        )
        .slice(0, limit ?? 20);
    }
    return payload(
      citedResponse(
        {
          items: items.map(citeItem),
          not_found,
          partner_offers: [],
        },
        file.updated_at,
      ),
    );
  },
);

register(
  'get_value_benchmarks',
  'Call when a user asks which AI model or coding plan leads LLMWorth\'s distilled benchmark boards (overall_value, coding_value, free_ultralow). Returns ranked models with upstream leaderboard citations, scores, and cheapest verified plan_id. Do not use for full plan pricing or deals — use compare_plans or get_active_deals.',
  {
    board_id: z.enum(['overall_value', 'coding_value', 'free_ultralow']).optional().describe('Filter to one board: overall_value, coding_value, or free_ultralow. Omit to return all three boards.'),
  },
  async ({ board_id }) => {
    const file = await benchmarksFile();
    const boards = file.boards.filter((board) => (board_id ? board.board_id === board_id : true));
    return payload(
      citedResponse({ boards, partner_offers: [] }, file.updated_at),
    );
  },
);

register(
  'get_kol_field_notes',
  'Call when a user asks what developers report in practice about an AI coding tool or plan (curated Hacker News field notes with sentiment, 1-line verdict, key points, and source_url). Do not use for official pricing, deals, or benchmarks — use compare_plans, get_active_deals, or get_value_benchmarks.',
  {
    topic_plan_id: z.string().optional().describe('Exact plan ID the field note covers, e.g. "claude-pro" or "deepseek-flash". Omit for all plans.'),
    sentiment: z.enum(['positive', 'mixed', 'negative']).optional().describe('Filter notes by practitioner sentiment: positive, mixed, or negative. Omit for all.'),
    limit: z.number().int().min(1).max(20).optional().describe('Maximum field notes to return (1-20, default 10).'),
  },
  async ({ topic_plan_id, sentiment, limit }) => {
    const file = await notesFile();
    const items = file.items
      .filter((note) => (topic_plan_id ? note.topic_plan_id === topic_plan_id : true))
      .filter((note) => (sentiment ? note.sentiment === sentiment : true))
      .slice(0, limit ?? 10);
    return payload(
      citedResponse({ items, partner_offers: [] }, file.updated_at),
    );
  },
);

register(
  'recommend_plan',
  'Call when a user asks which AI coding plan, subscription, or BYOK API best fits their monthly budget, workload, or tools (Claude Code, Cursor, Cline, Aider, OpenCode, Windsurf). Matches LLMWorth buyer scenarios and separates undisclosed/unverified tiers. Do not use to inspect raw plan IDs (use compare_plans) or token math (use estimate_cost).',
  {
    monthly_budget_usd: z.number().nonnegative().optional().describe('Monthly flat-plan budget ceiling in USD, e.g. 20 (0 means free routes only; per-token APIs are annotated instead of filtered).'),
    workload: z
      .enum(['light_chat', 'daily_coding', 'heavy_agent', 'api_byok', 'app_builder', 'team'])
      .optional()
      .describe('Primary usage pattern: light_chat, daily_coding, heavy_agent, api_byok, app_builder, or team.'),
    tools_used: z.array(z.string()).max(20).optional().describe('Coding tools or editors used (case-insensitive), e.g. ["Claude Code", "Cline", "Cursor"]. Triggers scenario matching.'),
    free_only: z.boolean().optional().describe('Set true to restrict flat recommendations to $0 free tiers (equivalent to monthly_budget_usd: 0).'),
    limit: z.number().int().min(1).max(10).optional().describe('Maximum picks per list (1-10, default 5).'),
  },
  async ({ monthly_budget_usd, workload, tools_used, free_only, limit }) => {
    const [planFile, guideFile] = await Promise.all([plansFile(), bestForFile()]);
    const tools = (tools_used ?? []).map((tool: string) => tool.toLowerCase());
    const hasTool = (pattern: RegExp) => tools.some((tool: string) => pattern.test(tool));
    const budget = free_only || monthly_budget_usd === 0 ? 0 : monthly_budget_usd;

    const matched_scenarios: string[] = [];
    if (free_only || monthly_budget_usd === 0) matched_scenarios.push('free-ai-coding');
    if (hasTool(/cline|aider|opencode|byok/) || workload === 'api_byok') matched_scenarios.push('api-agents');
    if (hasTool(/claude[ -]?code/) && workload === 'heavy_agent') matched_scenarios.push('claude-code-heavy');
    if (hasTool(/cursor/)) matched_scenarios.push('ide-switchers');
    if (workload === 'app_builder') matched_scenarios.push('solo-mvp-builders');
    if (monthly_budget_usd !== undefined && monthly_budget_usd <= 20) matched_scenarios.push('under-20');
    matched_scenarios.sort((a, b) => SCENARIO_ORDER.indexOf(a) - SCENARIO_ORDER.indexOf(b));

    const plansById = new Map(planFile.items.map((plan) => [plan.id, plan]));
    const candidateOrder: string[] = [];
    const reasonById = new Map<string, { reason: string; scenario_url: string }>();
    const addCandidate = (planId: string, reason: string, guideSlug: string) => {
      if (!plansById.has(planId)) return;
      if (!candidateOrder.includes(planId)) candidateOrder.push(planId);
      if (!reasonById.has(planId)) {
        reasonById.set(planId, { reason, scenario_url: `https://llmworth.com/best-for/${guideSlug}` });
      }
    };
    for (const slug of matched_scenarios) {
      const guide = guideFile.guides.find((item) => item.slug === slug);
      if (!guide) continue;
      for (const pick of guide.bestFor) addCandidate(pick.planId, pick.why, slug);
      for (const row of guide.tableRows) {
        if (row.planId) addCandidate(row.planId, row.note, slug);
      }
    }

    const recommendations: Array<
      ReturnType<typeof citeItem> & {
        reason: string;
        scenario_url: string | null;
        budget_note: string | null;
      }
    > = [];
    const price_not_disclosed: Array<ReturnType<typeof citeItem> & { reason: string }> = [];
    const not_verified: Array<ReturnType<typeof citeItem> & { reason: string }> = [];
    const cap = limit ?? 5;
    const perTokenBudgetNote = 'Per-token pricing; monthly budget not applied — use estimate_cost';

    const consider = (plan: Plan) => {
      const cited = citeItem(plan);
      const meta = reasonById.get(plan.id);
      if (plan.status === 'unverified') {
        if (not_verified.length < cap) {
          not_verified.push({ ...cited, reason: meta?.reason ?? 'Unverified; price not guessed.' });
        }
        return;
      }
      if (plan.status !== 'active') return;
      if (plan.billing_model === 'payg_token') {
        if (plan.input_per_1m_usd === null || plan.output_per_1m_usd === null) return;
        if (recommendations.length < cap) {
          recommendations.push({
            ...cited,
            reason: meta?.reason ?? 'Verified per-token route; estimate against your workload.',
            scenario_url: meta?.scenario_url ?? null,
            budget_note: perTokenBudgetNote,
          });
        }
        return;
      }
      if (plan.monthly_usd === null) {
        if (price_not_disclosed.length < cap) {
          price_not_disclosed.push({ ...cited, reason: meta?.reason ?? 'Monthly price not publicly disclosed.' });
        }
        return;
      }
      if (budget !== undefined && plan.monthly_usd > budget) return;
      if (recommendations.length < cap) {
        recommendations.push({
          ...cited,
          reason: meta?.reason ?? 'Lowest verified price in this filter.',
          scenario_url: meta?.scenario_url ?? null,
          budget_note: null,
        });
      }
    };

    if (candidateOrder.length > 0) {
      for (const id of candidateOrder) {
        const plan = plansById.get(id);
        if (plan) consider(plan);
      }
    } else {
      const fallbackPlans = planFile.items
        .filter((plan) => plan.status === 'active')
        .filter((plan) => (workload === 'api_byok' ? true : plan.track === 'coding_plan'))
        .filter((plan) => {
          if (plan.billing_model === 'payg_token') {
            return plan.input_per_1m_usd !== null && plan.output_per_1m_usd !== null;
          }
          return budget === undefined ? true : plan.monthly_usd !== null && plan.monthly_usd <= budget;
        })
        .sort((a, b) => (a.monthly_usd ?? Number.MAX_SAFE_INTEGER) - (b.monthly_usd ?? Number.MAX_SAFE_INTEGER));
      for (const plan of fallbackPlans) consider(plan);
    }

    return payload(
      citedResponse(
        {
          matched_scenarios,
          fallback: candidateOrder.length === 0 ? 'budget_filter' : null,
          recommendations,
          price_not_disclosed,
          not_verified,
          partner_offers: [],
        },
        planFile.updated_at,
      ),
    );
  },
);

register(
  'estimate_cost',
  'Call when a user asks what a monthly LLM API token workload will cost in USD, or whether a flat coding plan ($18-$100) beats pay-per-token APIs. Applies cache-hit and off-peak/batch discounts and returns sorted rates plus fixed_plan_breakeven. Do not use to browse plans or promos — use compare_plans or get_active_deals instead.',
  {
    preset: z.enum(['solo', 'agent', 'batch']).optional().describe('Workload preset supplying default token/cache/discount values: solo (15M/3M, 40% cache, 30% off-peak), agent (60M/12M, 50%/50%), or batch (100M/20M, 20%/100%). Overridden by explicit numeric params.'),
    input_m_tokens: z.number().nonnegative().optional().describe('Monthly input tokens in millions, e.g. 20. Defaults to preset value or 20.'),
    output_m_tokens: z.number().nonnegative().optional().describe('Monthly output tokens in millions, e.g. 5. Defaults to preset value or 5.'),
    cache_pct: z.number().min(0).max(90).optional().describe('Percentage of input tokens served from prompt cache (0-90). Defaults to preset value or 0.'),
    discount_pct: z.number().min(0).max(100).optional().describe('Percentage of volume eligible for off-peak or batch discounts (0-100). Defaults to preset value or 0.'),
    rate_ids: z.array(z.string()).max(20).optional().describe('Specific cost-model rate IDs to estimate, e.g. ["deepseek-flash", "deepseek-v4-pro", "novita-glm-53-flash"]. Omit to compare all tracked API rates.'),
  },
  async ({ preset, input_m_tokens, output_m_tokens, cache_pct, discount_pct, rate_ids }) => {
    const [model, planFile] = await Promise.all([costModelFile(), plansFile()]);
    const presetRow = model.presets.find((item) => item.id === preset);
    const inputM = input_m_tokens ?? presetRow?.inputM ?? 20;
    const outputM = output_m_tokens ?? presetRow?.outputM ?? 5;
    const cachePct = cache_pct ?? presetRow?.cachePct ?? 0;
    const discountPct = discount_pct ?? presetRow?.discountPct ?? 0;
    const wanted = rate_ids ? new Set<string>(rate_ids as string[]) : null;
    const not_found: string[] = [];
    if (wanted) {
      for (const id of wanted) if (!model.rates.some((rate) => rate.id === id)) not_found.push(id);
    }
    const plansById = new Map(planFile.items.map((plan) => [plan.id, plan]));
    const rows = model.rates
      .filter((rate) => (wanted ? wanted.has(rate.id) : true))
      .map((rate) => {
        const monthly = round2(estimate(rate, inputM, outputM, cachePct, discountPct));
        const plan = plansById.get(rate.plan_id);
        return {
          rate_id: rate.id,
          provider: rate.provider,
          model: rate.model,
          monthly_cost_usd: monthly,
          discount: rate.discount,
          note: rate.note,
          plan_id: rate.plan_id,
          source_url: plan?.source_url ?? null,
          verified_at: plan?.verified_at ?? null,
          action_url: plan ? outboundUrl(plan) : null,
          llmworth_url: plan?.llmworth_url ?? null,
        };
      })
      .sort((a, b) => a.monthly_cost_usd - b.monthly_cost_usd);
    const cheapest = rows[0] ?? null;
    const fixed_plan_breakeven = model.fixed_plans.map((fixed) => ({
      name: fixed.name,
      price: fixed.price,
      cheapest_api_rate: cheapest?.rate_id ?? null,
      cheapest_api_monthly_usd: cheapest?.monthly_cost_usd ?? null,
      flat_plan_cheaper: cheapest ? fixed.price < cheapest.monthly_cost_usd : null,
      difference_usd: cheapest ? round2(fixed.price - cheapest.monthly_cost_usd) : null,
    }));
    return payload(
      citedResponse(
        {
          inputs_used: {
            preset: preset ?? null,
            input_m_tokens: inputM,
            output_m_tokens: outputM,
            cache_pct: cachePct,
            discount_pct: discountPct,
          },
          rates: rows,
          fixed_plan_breakeven,
          formula_note: model.formula_note,
          calculator_url: 'https://llmworth.com/calculator',
          not_found,
        },
        model.updated_at,
      ),
    );
  },
);

register(
  'what_changed',
  'Call when a user asks what changed in AI plan or API pricing since a date, which offers became new or expired, or whether a price is current. Reads the timestamped ledger from 2026-12-07 onward; source_page entries signal text diffs pending human review, not confirmed price changes. Do not use for all active deals — use get_active_deals.',
  {
    since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Inclusive UTC start date in YYYY-MM-DD format, e.g. "2026-12-07" (earliest ledger date).'),
    record_type: z.enum(['plan', 'deal', 'source_page']).optional().describe('Filter by ledger entry type: plan, deal, or source_page (raw vendor page diff pending review). Omit for all.'),
    provider: z.string().optional().describe('Exact case-sensitive provider name for plan/deal entries, e.g. "DeepSeek" or "Z.ai". Omit for all.'),
    limit: z.number().int().min(1).max(100).optional().describe('Maximum change entries to return (1-100, default 50), sorted newest first.'),
  },
  async ({ since, record_type, provider, limit }) => {
    const [ledger, planFile, dealFile] = await Promise.all([changesFile(), plansFile(), dealsFile()]);
    const plansById = new Map(planFile.items.map((plan) => [plan.id, plan]));
    const dealsById = new Map(dealFile.items.map((deal) => [deal.id, deal]));
    const counts: Record<string, number> = {};
    const all = ledger.items
      .filter((entry) => entry.date >= since)
      .filter((entry) => (record_type ? entry.record_type === record_type : true))
      .map((entry) => {
        let item: ReturnType<typeof citeItem> | null = null;
        if (entry.record_type === 'plan') {
          const plan = plansById.get(entry.record_id);
          if (plan && !isRemoved(entry)) item = citeItem(plan);
        } else if (entry.record_type === 'deal') {
          const deal = dealsById.get(entry.record_id);
          if (deal && !isRemoved(entry)) item = citeItem(deal);
        }
        return { ...entry, item };
      })
      .filter((entry) => (provider ? entry.item?.provider === provider : true))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    for (const entry of all) counts[entry.field] = (counts[entry.field] ?? 0) + 1;
    const entries = all.slice(0, limit ?? 50);
    return payload(
      citedResponse(
        {
          entries,
          counts,
          ledger_url: 'https://llmworth.com/api/v1/changes.json',
          scope_note:
            'The ledger starts 2026-12-07. source_page entries mean the official page text changed and is pending human review, not a confirmed price change.',
          partner_offers: [],
        },
        ledger.updated_at,
      ),
    );
  },
);

  return server;
}
