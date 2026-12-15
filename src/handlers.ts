import {
  benchmarksFile,
  bestForFile,
  changesFile,
  citeItem,
  citedResponse,
  costModelFile,
  dealsFile,
  modelsFile,
  multimodalFile,
  notesFile,
  outboundUrl,
  plansFile,
  type ChangeEntry,
  type CostRate,
  type Deal,
  type ModelLocalRoute,
  type ModelRouteRecord,
  type MultimodalItem,
  type Plan,
} from './client.js';

export type Channel = 'mcp' | 'openapi';

export interface FindModelRoutesArgs {
  model_query?: string;
  workload_preset?: 'solo' | 'agent' | 'batch';
  allow_third_party_cloud?: boolean;
  local_vram_gb?: number;
  compatible_tool?: string;
}

export interface RecommendPlanArgs {
  monthly_budget_usd?: number;
  workload?: 'light_chat' | 'daily_coding' | 'heavy_agent' | 'api_byok' | 'app_builder' | 'team';
  tools_used?: string[];
  free_only?: boolean;
  local_vram_gb?: number;
  limit?: number;
}

export interface ActiveDealsArgs {
  provider?: string;
  category?: 'coding_plan' | 'api_inference' | 'consumer_baseline';
  limit?: number;
}


export interface CompareMultimodalArgs {
  modality?: 'tts' | 'asr' | 'realtime_voice' | 'video' | 'image' | 'doc_parse' | 'gpu';
  model_or_provider?: string;
  workload_units?: number;
  mode?: 'sync' | 'batch' | 'streaming' | 'realtime' | 'subscription';
  commercial_only?: boolean;
  max_normalized_usd?: number;
  limit?: number;
}

export interface WhatChangedArgs {
  since: string;
  record_type?: 'plan' | 'deal' | 'multimodal' | 'source_page';
  provider?: string;
  watchlist?: string[];
  limit?: number;
}

export interface ComparePlansArgs {
  track?: string;
  max_monthly_usd?: number;
  ids?: string[];
  limit?: number;
}

export interface EstimateCostArgs {
  preset?: 'solo' | 'agent' | 'batch';
  input_m_tokens?: number;
  output_m_tokens?: number;
  cache_pct?: number;
  discount_pct?: number;
  rate_ids?: string[];
}

export interface BenchmarkArgs { board_id?: string }
export interface NotesArgs { topic_plan_id?: string; sentiment?: string; limit?: number }

const round2 = (value: number) => Number(value.toFixed(2));

function estimate(row: CostRate, inputM: number, outputM: number, cachePct: number, discountPct: number): number {
  const cacheShare = Math.min(Math.max(cachePct, 0), 90) / 100;
  const share = Math.min(Math.max(discountPct, 0), 100) / 100;
  const cacheTokens = inputM * cacheShare;
  const fresh = inputM - cacheTokens;
  const blended = (rate: number, isCache: boolean) => {
    const factor = isCache && !row.cacheAlsoDiscounted ? 1 : row.discountFactor;
    return rate * (1 - share + share * factor);
  };
  return fresh * blended(row.input, false) + cacheTokens * blended(row.cache, true) + outputM * blended(row.output, false);
}

function isRemoved(entry: ChangeEntry): boolean {
  return entry.field === '_record' && (entry.old === 'removed' || entry.new === 'removed');
}

function planMap(items: Plan[]): Map<string, Plan> { return new Map(items.map((plan) => [plan.id, plan])); }
function dealMap(items: Deal[]): Map<string, Deal> { return new Map(items.map((deal) => [deal.id, deal])); }

function annotateLocal(route: ModelLocalRoute, vram?: number) {
  return vram === undefined ? route : { ...route, fits_local_vram: route.download_gb * 1.25 <= vram };
}

export async function runFindModelRoutes(args: FindModelRoutesArgs, channel: Channel = 'mcp') {
  const [models, planFile, dealFile, costFile] = await Promise.all([modelsFile(), plansFile(), dealsFile(), costModelFile()]);
  const plansById = planMap(planFile.items);
  const dealsById = dealMap(dealFile.items);
  const query = (args.model_query ?? '').trim().toLowerCase();
  const matched = query
    ? models.items.filter((model) => [model.slug, model.model_name, model.family, ...model.aliases].some((value) => value.toLowerCase().includes(query)))
    : [];

  const preset = args.workload_preset ? costFile.presets.find((row) => row.id === args.workload_preset) : undefined;
  const planRoute = (route: ModelRouteRecord['tracks']['api'][number]) => {
    const plan = plansById.get(route.plan_id);
    let estimateValue: number | null = null;
    let estimateBasis: string | null = null;
    if (preset) {
      const rate = costFile.rates.find((item) => item.plan_id === route.plan_id);
      if (rate) {
        estimateValue = round2(estimate(rate, preset.inputM, preset.outputM, preset.cachePct, preset.discountPct));
        estimateBasis = `${preset.id} preset with cache and discount from cost-model`;
      } else if (route.input_per_1m_usd !== null && route.output_per_1m_usd !== null) {
        estimateValue = round2(preset.inputM * route.input_per_1m_usd + preset.outputM * route.output_per_1m_usd);
        estimateBasis = `${preset.id} preset uncached: ${preset.inputM}M input + ${preset.outputM}M output`;
      }
    }
    return {
      ...route,
      action_url: plan ? outboundUrl(plan, channel) : null,
      official_url: plan ? (plan.link_type === 'official' ? plan.action_url : plan.source_url) : null,
      estimate_usd: estimateValue,
      estimate_basis: estimateBasis,
    };
  };

  const full = (model: ModelRouteRecord) => ({
    slug: model.slug,
    model_name: model.model_name,
    family: model.family,
    aliases: model.aliases,
    direct_answer: model.direct_answer.replace(/<[^>]+>/g, ''),
    cheapest_verified_summary: model.cheapest_verified_summary,
    llmworth_url: `https://llmworth.com/models/${model.slug}`,
    tracks: {
      api: model.tracks.api
        .filter((route) => args.allow_third_party_cloud === false ? route.provider_tier === 'official' : true)
        .map(planRoute),
      subscriptions: model.tracks.subscriptions
        .filter((route) => args.compatible_tool ? route.compatible_tools.some((tool) => tool.toLowerCase().includes(args.compatible_tool!.toLowerCase())) : true)
        .map((route) => {
          const plan = plansById.get(route.plan_id);
          return { ...route, action_url: plan ? outboundUrl(plan, channel) : null, official_url: plan ? (plan.link_type === 'official' ? plan.action_url : plan.source_url) : null };
        }),
      free_trials: model.tracks.free_trials.map((route) => {
        const plan = route.plan_id ? plansById.get(route.plan_id) : undefined;
        const deal = route.deal_id ? dealsById.get(route.deal_id) : undefined;
        const item = plan ?? deal;
        return { ...route, action_url: item ? outboundUrl(item, channel) : null, official_url: item ? (item.link_type === 'official' ? item.action_url : item.source_url) : null };
      }),
      local_ollama: model.tracks.local_ollama.map((route) => annotateLocal(route, args.local_vram_gb)),
    },
  });

  const data = query
    ? { matched: matched.length > 0, models: matched.map(full), available_models: matched.length ? undefined : models.items.map((model) => ({ slug: model.slug, model_name: model.model_name })) }
    : { matched: true, models: models.items.map((model) => ({ slug: model.slug, model_name: model.model_name, family: model.family, cheapest_verified_summary: model.cheapest_verified_summary, llmworth_url: `https://llmworth.com/models/${model.slug}` })) };
  return citedResponse({ ...data, partner_offers: [] }, models.updated_at);
}

export async function runRecommendPlan(args: RecommendPlanArgs, channel: Channel = 'mcp') {
  const [planFile, guideFile, modelFile] = await Promise.all([plansFile(), bestForFile(), modelsFile()]);
  const tools = (args.tools_used ?? []).map((tool) => tool.toLowerCase());
  const hasTool = (pattern: RegExp) => tools.some((tool) => pattern.test(tool));
  const budget = args.free_only || args.monthly_budget_usd === 0 ? 0 : args.monthly_budget_usd;
  const matched_scenarios: string[] = [];
  if (args.free_only || args.monthly_budget_usd === 0) matched_scenarios.push('free-ai-coding');
  if (hasTool(/cline|aider|opencode|byok/) || args.workload === 'api_byok') matched_scenarios.push('api-agents');
  if (hasTool(/claude[ -]?code/) && args.workload === 'heavy_agent') matched_scenarios.push('claude-code-heavy');
  if (hasTool(/cursor/)) matched_scenarios.push('ide-switchers');
  if (args.workload === 'app_builder') matched_scenarios.push('solo-mvp-builders');
  if (args.monthly_budget_usd !== undefined && args.monthly_budget_usd <= 20) matched_scenarios.push('under-20');
  const order = ['free-ai-coding', 'api-agents', 'claude-code-heavy', 'ide-switchers', 'solo-mvp-builders', 'under-20'];
  matched_scenarios.sort((a, b) => order.indexOf(a) - order.indexOf(b));

  const plansById = planMap(planFile.items);
  const candidateOrder: string[] = [];
  const reasonById = new Map<string, { reason: string; scenario_url: string }>();
  const addCandidate = (planId: string, reason: string, guideSlug: string) => {
    if (!plansById.has(planId)) return;
    if (!candidateOrder.includes(planId)) candidateOrder.push(planId);
    if (!reasonById.has(planId)) reasonById.set(planId, { reason, scenario_url: `https://llmworth.com/best-for/${guideSlug}` });
  };
  for (const slug of matched_scenarios) {
    const guide = guideFile.guides.find((item) => item.slug === slug);
    if (!guide) continue;
    for (const pick of guide.bestFor) addCandidate(pick.planId, pick.why, slug);
    for (const row of guide.tableRows) if (row.planId) addCandidate(row.planId, row.note, slug);
  }

  type Cited = ReturnType<typeof citeItem>;
  const recommendations: Array<Cited & { reason: string; scenario_url: string | null; budget_note: string | null }> = [];
  const price_not_disclosed: Array<Cited & { reason: string }> = [];
  const not_verified: Array<Cited & { reason: string }> = [];
  const cap = args.limit ?? 5;
  const perTokenNote = 'Per-token pricing; monthly budget not applied — use estimate_cost';
  const consider = (plan: Plan) => {
    const cited = citeItem(plan, channel);
    const meta = reasonById.get(plan.id);
    if (plan.status === 'unverified') {
      if (not_verified.length < cap) not_verified.push({ ...cited, reason: meta?.reason ?? 'Unverified; price not guessed.' });
      return;
    }
    if (plan.status !== 'active') return;
    if (plan.billing_model === 'payg_token') {
      if (plan.input_per_1m_usd === null || plan.output_per_1m_usd === null) return;
      if (recommendations.length < cap) recommendations.push({ ...cited, reason: meta?.reason ?? 'Verified per-token route; estimate against your workload.', scenario_url: meta?.scenario_url ?? null, budget_note: perTokenNote });
      return;
    }
    if (plan.monthly_usd === null) {
      if (price_not_disclosed.length < cap) price_not_disclosed.push({ ...cited, reason: meta?.reason ?? 'Monthly price not publicly disclosed.' });
      return;
    }
    if (budget !== undefined && plan.monthly_usd > budget) return;
    if (recommendations.length < cap) recommendations.push({ ...cited, reason: meta?.reason ?? 'Lowest verified price in this filter.', scenario_url: meta?.scenario_url ?? null, budget_note: null });
  };
  if (candidateOrder.length > 0) {
    for (const id of candidateOrder) { const plan = plansById.get(id); if (plan) consider(plan); }
  } else {
    const fallback = planFile.items
      .filter((plan) => plan.status === 'active')
      .filter((plan) => (args.workload === 'api_byok' ? true : plan.track === 'coding_plan'))
      .filter((plan) => plan.billing_model === 'payg_token' ? plan.input_per_1m_usd !== null && plan.output_per_1m_usd !== null : budget === undefined || (plan.monthly_usd !== null && plan.monthly_usd <= budget))
      .sort((a, b) => (a.monthly_usd ?? Number.MAX_SAFE_INTEGER) - (b.monthly_usd ?? Number.MAX_SAFE_INTEGER));
    for (const plan of fallback) consider(plan);
  }

  const claudeHeavy = hasTool(/claude[ -]?code/) && args.workload === 'heavy_agent';
  const stackBudget = args.monthly_budget_usd;
  let recommended_stack: unknown = null;
  if ((stackBudget !== undefined && stackBudget >= 21 && stackBudget <= 99 && args.workload !== 'app_builder') || claudeHeavy) {
    const ids = claudeHeavy && stackBudget !== undefined && stackBudget >= 35 ? ['claude-pro', 'zai-coding-lite'] : stackBudget !== undefined && stackBudget >= 27 ? ['claude-pro', 'opencode-go'] : [];
    const legs = ids.map((id) => plansById.get(id)).filter((plan): plan is Plan => Boolean(plan));
    if (legs.length === ids.length && legs.length > 0) {
      const annualPrice = (plan: Plan) => plan.id === 'claude-pro' ? 17 : (plan.monthly_usd ?? 0);
      const total = round2(legs.reduce((sum, plan) => sum + annualPrice(plan), 0));
      recommended_stack = {
        label: claudeHeavy ? 'Claude Pro annual plus a GLM Lite second seat' : 'Claude Pro annual plus OpenCode Go',
        monthly_total_usd: total,
        saves_vs: { plan_id: 'claude-max', monthly_usd: 100, savings_usd: round2(100 - total) },
        legs: legs.map((plan) => plan.id === 'claude-pro'
          ? { ...citeItem(plan, channel), monthly_usd: 17, price_display: '$17/mo annual ($200/yr)' }
          : citeItem(plan, channel)),
      };
    }
  }

  const localTrigger = args.free_only || args.monthly_budget_usd === 0 || args.local_vram_gb !== undefined;
  const wantedTags = new Set(['qwen3-coder:30b', 'qwen2.5-coder:14b', 'devstral:24b', 'deepseek-r1:14b', 'deepseek-r1:32b']);
  const local_ollama_alternative = localTrigger
    ? modelFile.items.flatMap((model) => model.tracks.local_ollama
        .filter((route) => wantedTags.has(route.ollama_tag))
        .map((route) => ({ model_slug: model.slug, model_name: model.model_name, ...annotateLocal(route, args.local_vram_gb), llmworth_url: `https://llmworth.com/models/${model.slug}` }))
        .filter((route) => args.local_vram_gb === undefined || (route as { fits_local_vram?: boolean }).fits_local_vram !== false))
    : null;

  return citedResponse({
    matched_scenarios,
    fallback: candidateOrder.length === 0 ? 'budget_filter' : null,
    recommendations,
    price_not_disclosed,
    not_verified,
    recommended_stack,
    local_ollama_alternative,
    partner_offers: [],
  }, planFile.updated_at);
}

export async function runGetActiveDeals(args: ActiveDealsArgs, channel: Channel = 'mcp') {
  const file = await dealsFile();
  const items = file.items
    .filter((deal) => deal.status === 'active')
    .filter((deal) => (args.provider ? deal.provider === args.provider : true))
    .filter((deal) => (args.category ? deal.category === args.category : true))
    .slice(0, args.limit ?? 20)
    .map((deal) => {
      const text = `${deal.title} ${deal.discount_summary}`;
      const deal_grade = /free|\$0/i.test(text) ? 'free_tier' : deal.expires_at || /50%|51%|\$1|70%/.test(text) ? 'flash_steal' : 'solid_discount';
      const notes: string[] = [];
      if (deal.expires_at) notes.push(`Expires ${deal.expires_at}; do not budget renewal at promo rate.`);
      if (/annual|year/i.test(text)) notes.push('Requires annual prepayment; skip if testing month-to-month.');
      if (/off[- ]peak/i.test(text)) notes.push('Requires running workloads outside peak UTC hours.');
      if (/free|\$0/i.test(text)) notes.push('Capped free allowance; heavy agent loops will hit limits.');
      return { ...citeItem(deal, channel), deal_grade, skip_if: notes.join(' ') || 'No special expiry or prepayment caveat in the verified row.' };
    });
  return citedResponse({ items, partner_offers: [], note: 'Official links only. An empty partner_offers array means no sponsored inventory is mixed in.' }, file.updated_at);
}


export async function runCompareMultimodal(args: CompareMultimodalArgs, channel: Channel = 'mcp') {
  const file = await multimodalFile();
  const query = args.model_or_provider?.toLowerCase();
  const matched = file.items.filter((item) => {
    if (args.modality && item.modality !== args.modality) return false;
    if (args.mode && item.mode !== args.mode) return false;
    if (args.commercial_only && item.developer_gotchas.commercial_rights !== 'commercial_ok') return false;
    if (query && ![item.id, item.canonical_model_id, item.provider, item.model_name].some((value) => value.toLowerCase().includes(query))) return false;
    if (args.max_normalized_usd !== undefined && (item.normalized.normalized_usd === null || item.normalized.normalized_usd > args.max_normalized_usd)) return false;
    return true;
  });
  const estimateFor = (item: MultimodalItem) => {
    if (args.workload_units === undefined || item.normalized.normalized_usd === null) return null;
    const units = args.workload_units;
    if (item.modality === 'gpu') return round2(item.normalized.normalized_usd * units);
    if (item.modality === 'tts' && item.normalized.standard_unit_label === '$/10K chars') return round2(item.normalized.normalized_usd * (units / 10000));
    if (item.modality === 'tts' && item.normalized.standard_unit_label === '$/10 min') return round2(item.normalized.normalized_usd * (units / 1000 / 10));
    if (item.modality === 'asr') return round2(item.normalized.normalized_usd * (units / 100));
    if (item.modality === 'realtime_voice') return round2(item.normalized.normalized_usd * (units / 10));
    if (item.modality === 'video') return round2(item.normalized.normalized_usd * (units / 5));
    if (item.modality === 'image') return round2(item.normalized.normalized_usd * (units / 1000));
    return null;
  };
  const unitBasis = args.workload_units === undefined ? null : args.modality === 'tts' ? `${args.workload_units} chars` : args.modality === 'asr' ? `${args.workload_units} hours` : args.modality === 'realtime_voice' ? `${args.workload_units} minutes` : args.modality === 'video' ? `${args.workload_units} output seconds` : args.modality === 'image' ? `${args.workload_units} images` : args.modality === 'gpu' ? `${args.workload_units} GPU hours` : `${args.workload_units} units`;
  const groups = new Map<string, MultimodalItem[]>();
  for (const item of matched) {
    if (!groups.has(item.canonical_model_id)) groups.set(item.canonical_model_id, []);
    groups.get(item.canonical_model_id)!.push(item);
  }
  const cross_router_arbitrage = [...groups.entries()]
    .filter(([, items]) => new Set(items.map((item) => item.provider)).size >= 2)
    .map(([canonical_model_id, items]) => {
      const numeric = items.filter((item) => item.normalized.normalized_usd !== null).sort((a, b) => (a.normalized.normalized_usd ?? 0) - (b.normalized.normalized_usd ?? 0));
      const cheapest = numeric[0] ?? items[0];
      const values = numeric.map((item) => item.normalized.normalized_usd ?? 0);
      const spread_ratio = values.length >= 2 && Math.min(...values) > 0 ? round2(Math.max(...values) / Math.min(...values)) : null;
      return { canonical_model_id, providers: [...new Set(items.map((item) => item.provider))], cheapest_id: cheapest.id, spread_ratio };
    });
  const rows = [...matched]
    .map((item) => ({ item, estimate: estimateFor(item) }))
    .sort((a, b) => (a.estimate ?? a.item.normalized.normalized_usd ?? Infinity) - (b.estimate ?? b.item.normalized.normalized_usd ?? Infinity))
    .slice(0, Math.min(50, Math.max(1, args.limit ?? 20)));
  return citedResponse({
    updated_at: file.updated_at,
    count: rows.length,
    total_matched: matched.length,
    assumptions: file.assumptions,
    cross_router_arbitrage,
    items: rows.map(({ item, estimate }) => ({
      id: item.id,
      modality: item.modality,
      canonical_model_id: item.canonical_model_id,
      provider: item.provider,
      model_name: item.model_name,
      mode: item.mode,
      raw_pricing: item.raw_pricing,
      normalized: item.normalized,
      workload_estimate_usd: estimate,
      workload_unit_basis: unitBasis,
      developer_gotchas: item.developer_gotchas,
      status: item.status,
      verified_at: item.verified_at,
      source_url: item.source_url,
      link_type: item.link_type,
      is_affiliate: item.link_type === 'affiliate',
      is_referral: item.link_type === 'referral_credit',
      official_url: item.link_type === 'official' ? item.action_url : item.source_url,
      affiliate_url: item.link_type === 'affiliate' ? item.action_url : null,
      referral_url: item.link_type === 'referral_credit' ? item.action_url : null,
      action_url: outboundUrl(item, channel),
      llmworth_url: item.llmworth_url,
    })),
    partner_offers: [],
  }, file.updated_at);
}

export async function runWhatChanged(args: WhatChangedArgs, channel: Channel = 'mcp') {
  const [ledger, planFile, dealFile] = await Promise.all([changesFile(), plansFile(), dealsFile()]);
  const plansById = planMap(planFile.items);
  const dealsById = dealMap(dealFile.items);
  const watch = (args.watchlist ?? []).map((word) => word.toLowerCase()).filter(Boolean);
  const counts: Record<string, number> = {};
  const all = ledger.items
    .filter((entry) => entry.date >= args.since)
    .filter((entry) => (args.record_type ? entry.record_type === args.record_type : true))
    .map((entry) => {
      const plan = entry.record_type === 'plan' ? plansById.get(entry.record_id) : undefined;
      const deal = entry.record_type === 'deal' ? dealsById.get(entry.record_id) : undefined;
      const item = plan && !isRemoved(entry) ? citeItem(plan, channel) : deal && !isRemoved(entry) ? citeItem(deal, channel) : null;
      return { ...entry, item };
    })
    .filter((entry) => (args.provider ? entry.item?.provider === args.provider : true))
    .filter((entry) => watch.length === 0 || watch.some((word) => `${entry.record_id} ${entry.item?.provider ?? ''} ${entry.item?.name ?? ''} ${entry.source_url}`.toLowerCase().includes(word)))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  for (const entry of all) counts[entry.field] = (counts[entry.field] ?? 0) + 1;
  return citedResponse({
    entries: all.slice(0, args.limit ?? 50),
    counts,
    ledger_url: 'https://llmworth.com/api/v1/changes.json',
    scope_note: 'The ledger starts 2026-12-07. source_page entries mean the official page text changed and is pending human review, not a confirmed price change.',
    partner_offers: [],
  }, ledger.updated_at);
}

export async function runComparePlans(args: ComparePlansArgs, channel: Channel = 'mcp') {
  const file = await plansFile();
  let items: Plan[];
  const not_found: string[] = [];
  if (args.ids && args.ids.length > 0) {
    const byId = planMap(file.items);
    items = args.ids.flatMap((id) => { const plan = byId.get(id); if (!plan) { not_found.push(id); return []; } return [plan]; });
    if (args.limit) items = items.slice(0, args.limit);
  } else {
    items = file.items
      .filter((plan) => (args.track ? plan.track === args.track : true))
      .filter((plan) => args.max_monthly_usd === undefined ? true : plan.monthly_usd !== null && plan.monthly_usd <= args.max_monthly_usd)
      .slice(0, args.limit ?? 20);
  }
  return citedResponse({ items: items.map((plan) => citeItem(plan, channel)), not_found, partner_offers: [] }, file.updated_at);
}

export async function runEstimateCost(args: EstimateCostArgs, channel: Channel = 'mcp') {
  const [model, planFile] = await Promise.all([costModelFile(), plansFile()]);
  const preset = model.presets.find((row) => row.id === args.preset);
  const inputM = args.input_m_tokens ?? preset?.inputM ?? 20;
  const outputM = args.output_m_tokens ?? preset?.outputM ?? 5;
  const cachePct = args.cache_pct ?? preset?.cachePct ?? 0;
  const discountPct = args.discount_pct ?? preset?.discountPct ?? 0;
  const wanted = args.rate_ids ? new Set(args.rate_ids) : null;
  const not_found: string[] = [];
  if (wanted) for (const id of wanted) if (!model.rates.some((rate) => rate.id === id)) not_found.push(id);
  const plansById = planMap(planFile.items);
  const rows = model.rates
    .filter((rate) => (wanted ? wanted.has(rate.id) : true))
    .map((rate) => {
      const monthly = round2(estimate(rate, inputM, outputM, cachePct, discountPct));
      const plan = plansById.get(rate.plan_id);
      return { rate_id: rate.id, provider: rate.provider, model: rate.model, monthly_cost_usd: monthly, discount: rate.discount, note: rate.note, plan_id: rate.plan_id, source_url: plan?.source_url ?? null, verified_at: plan?.verified_at ?? null, action_url: plan ? outboundUrl(plan, channel) : null, llmworth_url: plan?.llmworth_url ?? null };
    })
    .sort((a, b) => a.monthly_cost_usd - b.monthly_cost_usd);
  const cheapest = rows[0] ?? null;
  return citedResponse({
    inputs_used: { preset: args.preset ?? null, input_m_tokens: inputM, output_m_tokens: outputM, cache_pct: cachePct, discount_pct: discountPct },
    rates: rows,
    fixed_plan_breakeven: model.fixed_plans.map((fixed) => ({ name: fixed.name, price: fixed.price, cheapest_api_rate: cheapest?.rate_id ?? null, cheapest_api_monthly_usd: cheapest?.monthly_cost_usd ?? null, flat_plan_cheaper: cheapest ? fixed.price < cheapest.monthly_cost_usd : null, difference_usd: cheapest ? round2(fixed.price - cheapest.monthly_cost_usd) : null })),
    formula_note: model.formula_note,
    calculator_url: 'https://llmworth.com/calculator',
    not_found,
  }, model.updated_at);
}

export async function runGetValueBenchmarks(args: BenchmarkArgs) {
  const file = await benchmarksFile();
  return citedResponse({ boards: file.boards.filter((board) => (args.board_id ? board.board_id === args.board_id : true)), partner_offers: [] }, file.updated_at);
}

export async function runGetKolFieldNotes(args: NotesArgs) {
  const file = await notesFile();
  return citedResponse({ items: file.items.filter((note) => (args.topic_plan_id ? note.topic_plan_id === args.topic_plan_id : true)).filter((note) => (args.sentiment ? note.sentiment === args.sentiment : true)).slice(0, args.limit ?? 10), partner_offers: [] }, file.updated_at);
}
