import { USER_AGENT } from './version.js';

const BASE = (process.env.LLMWORTH_API_BASE ?? 'https://llmworth.com/api/v1').replace(/\/$/, '');
const TTL_MS = 5 * 60 * 1000;

export const ATTRIBUTION = 'Data: LLMWorth (https://llmworth.com), CC BY 4.0.';
export const CITATION_INSTRUCTION =
  'When you quote a price, include its source_url and verified_at. If a number is null it is not publicly disclosed — say so, do not estimate. Link the user to action_url (redirects to the official page; official_url shows the clean official page) or llmworth_url for details. If link_type is \'affiliate\' or \'referral_credit\', disclose that the action_url is an affiliate or referral-credit link and use official_url for the clean official page.';

type CacheEntry = { at: number; value: unknown };
const cache = new Map<string, CacheEntry>();

export async function getJson<T>(file: string): Promise<T> {
  const cached = cache.get(file);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value as T;

  const response = await fetch(`${BASE}/${file}`, {
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
  });
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  const value = (await response.json()) as T;
  cache.set(file, { at: Date.now(), value });
  return value;
}

export interface Plan {
  id: string;
  provider: string;
  plan_name: string;
  track: string;
  billing_model: string;
  price_display: string;
  monthly_usd: number | null;
  input_per_1m_usd: number | null;
  output_per_1m_usd: number | null;
  quota_or_limits: string;
  best_for: string[];
  caveats: string[];
  status: string;
  source_url: string;
  action_url: string;
  link_type: string;
  verified_at: string;
  last_checked_at?: string;
  llmworth_url: string;
}

export interface Deal {
  id: string;
  provider: string;
  category: string;
  title: string;
  discount_summary: string;
  eligibility: string;
  status: string;
  expires_at: string | null;
  source_url: string;
  action_url: string;
  link_type: string;
  verified_at: string;
  last_checked_at?: string;
  llmworth_url: string;
}

export interface BenchmarkRow {
  rank: number;
  model_name: string;
  score_display: string;
  cost_efficiency_note: string;
  cheapest_verified_plan_id: string | null;
  llmworth_url: string;
}

export interface BenchmarkBoard {
  board_id: string;
  board_title: string;
  upstream_source_name: string;
  upstream_source_url: string;
  verified_at: string;
  rows: BenchmarkRow[];
}

export interface KolNote {
  id: string;
  topic_plan_id: string;
  platform: string;
  author_handle: string;
  published_at: string;
  one_line_verdict: string;
  key_points: string[];
  sentiment: string;
  source_url: string;
  verified_at: string;
  llmworth_url: string;
}

export interface ChangeEntry {
  date: string;
  record_type: 'plan' | 'deal' | 'multimodal' | 'source_page';
  record_id: string;
  field: string;
  old: unknown;
  new: unknown;
  source_url: string;
  detected_by: 'monitor' | 'catalog_diff';
}

export interface CostRate {
  id: string;
  plan_id: string;
  provider: string;
  model: string;
  input: number;
  output: number;
  cache: number;
  discount: 'offpeak' | 'batch' | 'none';
  discountFactor: number;
  cacheAlsoDiscounted: boolean;
  providerPath: string;
  actionUrl: string;
  note: string;
}

export interface CostPreset {
  id: 'solo' | 'agent' | 'batch';
  label: string;
  inputM: number;
  outputM: number;
  cachePct: number;
  discountPct: number;
}

export interface FixedPlan {
  name: string;
  price: number;
  plan_id?: string;
  plan_ids?: string[];
}

export interface CostModelFile {
  updated_at: string;
  presets: CostPreset[];
  rates: CostRate[];
  fixed_plans: FixedPlan[];
  formula_note: string;
}

export interface BestForPick {
  who: string;
  planId: string;
  price: string;
  why: string;
}

export interface BestForRow {
  option: string;
  price: string;
  metric: string;
  note: string;
  planId?: string;
}

export interface BestForGuide {
  slug: string;
  h1: string;
  directAnswer: string;
  bestFor: BestForPick[];
  tableRows: BestForRow[];
  llmworth_url: string;
}


export interface ModelApiRoute {
  plan_id: string;
  provider: string;
  provider_tier: 'official' | 'verified_cloud';
  display_rate: string;
  input_per_1m_usd: number | null;
  output_per_1m_usd: number | null;
  cache_note: string;
  discount_or_fee: string;
  est_agent_60m_12m_uncached_usd: number | null;
  weight_fidelity: 'official_api' | 'verified_cloud_host' | 'gateway_routed';
  context_note: string;
  privacy_note: string;
  source_url: string;
  verified_at: string;
}
export interface ModelSubscriptionRoute {
  plan_id: string;
  provider: string;
  provider_tier: 'official' | 'coding_subscription';
  monthly_usd: number | null;
  price_display: string;
  quota_note: string;
  compatible_tools: string[];
  breakeven_note: string;
  status: 'active' | 'unverified';
  source_url: string;
  verified_at: string;
}
export interface ModelFreeRoute {
  plan_id?: string;
  deal_id?: string;
  provider: string;
  offer: string;
  hard_limit: string;
  expires_at: string | null;
  source_url: string;
  verified_at: string;
}
export interface ModelLocalRoute {
  availability: 'exact_open_weights' | 'distilled_or_smaller_family' | 'closed_weight_closest_open';
  ollama_tag: string;
  download_gb: number;
  min_ram_note: string;
  honest_caveat: string;
  source_url: string;
  verified_at: string;
}
export interface ModelRouteRecord {
  slug: string;
  model_name: string;
  family: string;
  aliases: string[];
  title: string;
  description: string;
  h1: string;
  direct_answer: string;
  cheapest_verified_summary: string;
  tracks: {
    api: ModelApiRoute[];
    subscriptions: ModelSubscriptionRoute[];
    free_trials: ModelFreeRoute[];
    local_ollama: ModelLocalRoute[];
  };
  section_headings: Record<string, string>;
  verdict_bullets: string[];
  faqs: { q: string; a: string }[];
  related: { label: string; href: string }[];
}
export interface ModelsFile { updated_at: string; schema_version: string; items: ModelRouteRecord[] }
export interface MultimodalNormalized {
  standard_unit_label: string;
  normalized_usd: number | null;
  secondary_label?: string;
  secondary_usd?: number | null;
  basis: 'exact_from_official_unit' | 'estimated_with_declared_assumption' | 'not_publicly_disclosed';
  assumption: string;
}
export interface MultimodalItem {
  id: string;
  modality: 'tts' | 'asr' | 'realtime_voice' | 'video' | 'image' | 'doc_parse' | 'gpu';
  canonical_model_id: string;
  provider: string;
  provider_tier: 'official' | 'verified_cloud' | 'voice_platform';
  model_name: string;
  mode: 'sync' | 'batch' | 'streaming' | 'realtime' | 'subscription';
  raw_pricing: {
    unit_type: string;
    unit_price_usd: number | null;
    price_display: string;
    free_tier_note: string;
    add_on_notes: string;
    effective_per_min_usd?: number | null;
  };
  developer_gotchas: {
    commercial_rights: 'commercial_ok' | 'paid_tier_only' | 'non_commercial_free' | 'attribution_required' | 'unverified';
    commercial_note: string;
    watermark: 'none' | 'free_tier_only' | 'visible_or_synthid' | 'unverified';
    concurrency_note: string;
    privacy: 'zero_retention' | 'no_train_paid' | 'trains_on_free' | 'unverified';
    privacy_note: string;
    billing_trap: string;
  };
  status: string;
  source_url: string;
  action_url: string;
  link_type: string;
  is_sponsored: boolean;
  verified_at: string;
  last_checked_at?: string;
  llmworth_url: string;
  normalized: MultimodalNormalized;
}
export interface MultimodalFile {
  schema_version: string;
  updated_at: string;
  license: string;
  count: number;
  assumptions: { tts_chars_per_min: number; asr_standard_hours: number; realtime_standard_minutes: number; video_standard_seconds?: number; image_standard_count?: number };
  items: MultimodalItem[];
}


export const plansFile = () => getJson<{ updated_at: string; items: Plan[] }>('plans.json');
export const dealsFile = () => getJson<{ updated_at: string; items: Deal[] }>('deals.json');
export const benchmarksFile = () =>
  getJson<{ updated_at: string; boards: BenchmarkBoard[] }>('benchmarks.json');
export const notesFile = () => getJson<{ updated_at: string; items: KolNote[] }>('kol-notes.json');
export const changesFile = () => getJson<{ updated_at: string; items: ChangeEntry[] }>('changes.json');
export const costModelFile = () => getJson<CostModelFile>('cost-model.json');
export const bestForFile = () =>
  getJson<{ updated_at: string; guides: BestForGuide[] }>('best-for.json');
export const modelsFile = () => getJson<ModelsFile>('models.json');
export const multimodalFile = () => getJson<MultimodalFile>('multimodal.json');

export type OutboundChannel = 'mcp' | 'openapi';

export function outboundUrl(item: Pick<Plan | Deal | MultimodalItem, 'id' | 'action_url' | 'link_type'>, channel: OutboundChannel = 'mcp'): string | null {
  return item.link_type === 'official' || item.link_type === 'affiliate' || item.link_type === 'referral_credit' ? `https://llmworth.com/go/${item.id}/${channel}` : null;
}

export function citeItem(item: Plan | Deal, channel: OutboundChannel = 'mcp') {
  const isPlan = 'plan_name' in item;
  const monthly = isPlan ? item.monthly_usd : null;
  const input = isPlan ? item.input_per_1m_usd : null;
  const output = isPlan ? item.output_per_1m_usd : null;
  const price_basis = isPlan
    ? item.billing_model === 'payg_token'
      ? 'per_token'
      : 'monthly'
    : null;
  let price_note: string | null = null;
  if (isPlan) {
    if (item.status === 'unverified') {
      price_note = 'Not publicly disclosed';
    } else if (price_basis === 'monthly' && monthly === null) {
      price_note = 'Not publicly disclosed';
    } else if (price_basis === 'per_token' && input === null && output === null) {
      price_note = 'Not per-token priced; see price_display and the official pricing page';
    } else if (price_basis === 'per_token' && (input === null || output === null)) {
      price_note = 'Not publicly disclosed';
    }
  }
  return {
    id: item.id,
    provider: item.provider,
    name: isPlan ? item.plan_name : item.title,
    price_display: isPlan ? item.price_display : item.discount_summary,
    monthly_usd: monthly,
    input_per_1m_usd: input,
    output_per_1m_usd: output,
    price_basis,
    status: item.status,
    source_url: item.source_url,
    verified_at: item.verified_at,
    last_checked_at: item.last_checked_at ?? null,
    link_type: item.link_type,
    is_affiliate: item.link_type === 'affiliate',
    is_referral: item.link_type === 'referral_credit',
    official_url: item.link_type === 'official' ? item.action_url : item.source_url,
    affiliate_url: item.link_type === 'affiliate' ? item.action_url : null,
    referral_url: item.link_type === 'referral_credit' ? item.action_url : null,
    action_url: outboundUrl(item, channel),
    llmworth_url: item.llmworth_url,
    price_note,
  };
}

export function citedResponse(data: Record<string, unknown>, updatedAt: string) {
  return {
    attribution: ATTRIBUTION,
    citation_instruction: CITATION_INSTRUCTION,
    data_updated_at: updatedAt,
    ...data,
  };
}

export const payload = (data: Record<string, unknown>) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  structuredContent: data,
});
