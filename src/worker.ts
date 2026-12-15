import { VERSION } from './version.js';
import { createServer, type ServerEvent } from './server.js';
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
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';

interface D1Prepared { bind(...values: unknown[]): { run(): Promise<unknown> } }
interface D1Binding { prepare(query: string): D1Prepared }
interface Env { METRICS?: D1Binding }
interface ExecutionContext { waitUntil(promise: Promise<unknown>): void }

const TOOLS = [
  'find_model_routes',
  'get_active_deals',
  'compare_plans',
  'compare_multimodal_pricing',
  'get_value_benchmarks',
  'get_kol_field_notes',
  'recommend_plan',
  'estimate_cost',
  'what_changed',
];

const ALLOW_HEADERS = 'content-type, mcp-protocol-version, mcp-session-id, authorization, x-llmworth-selftest';
const cors = (headers: Headers = new Headers()): Headers => {
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', 'POST, GET, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', ALLOW_HEADERS);
  headers.set('Access-Control-Expose-Headers', 'mcp-session-id');
  return headers;
};
const uaOf = (request: Request) => (request.headers.get('User-Agent') ?? '').slice(0, 200);
const isSelf = (request: Request, clientName?: string | null) => request.headers.get('x-llmworth-selftest') === '1' || Boolean(clientName?.startsWith('llmworth-'));
const countryOf = (request: Request) => (request as Request & { cf?: { country?: string } }).cf?.country ?? null;

function recordEvent(env: Env, ctx: ExecutionContext, request: Request, event: ServerEvent, clientName?: string | null, clientVersion?: string | null): void {
  if (!env.METRICS) return;
  const write = env.METRICS.prepare('INSERT INTO mcp_events (ts, event, tool, client_name, client_version, ua, country, is_self, args, ok, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(new Date().toISOString(), event.event, event.tool ?? null, clientName ?? event.client_name ?? null, clientVersion ?? event.client_version ?? null, uaOf(request), countryOf(request), isSelf(request, clientName ?? event.client_name) ? 1 : 0, event.args ?? null, event.ok === undefined ? null : event.ok ? 1 : 0, event.ms ?? null)
    .run();
  ctx.waitUntil(write.catch(() => undefined));
}

async function logRequestEvents(request: Request, env: Env, ctx: ExecutionContext): Promise<void> {
  let body: unknown;
  try { body = await request.clone().json(); } catch { return; }
  for (const raw of (Array.isArray(body) ? body : [body]) as Array<{ method?: string; params?: { clientInfo?: { name?: string; version?: string } } }>) {
    if (raw.method === 'initialize') {
      const client = raw.params?.clientInfo;
      recordEvent(env, ctx, request, { event: 'initialize', client_name: client?.name ?? null, client_version: client?.version ?? null }, client?.name, client?.version);
    } else if (raw.method === 'tools/list') {
      recordEvent(env, ctx, request, { event: 'list_tools' });
    }
  }
}

async function handleMcp(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: cors(new Headers({ Allow: 'POST' })) });
  await logRequestEvents(request, env, ctx);
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  const server = createServer({ onEvent: (event) => recordEvent(env, ctx, request, event) });
  await server.connect(transport);
  const response = await transport.handleRequest(request);
  return new Response(response.body, { status: response.status, headers: cors(new Headers(response.headers)) });
}

const json = (data: unknown, status = 200, cache = 'public, max-age=300') =>
  new Response(JSON.stringify(data, null, 2), { status, headers: cors(new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache })) });

const bad = (message: string) => json({ error: message }, 400, 'no-store');
const num = (params: URLSearchParams, key: string) => {
  const raw = params.get(key);
  if (raw === null || raw === '') return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
};
const bool = (params: URLSearchParams, key: string) => {
  const raw = params.get(key);
  if (raw === null || raw === '') return undefined;
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  return null;
};
const list = (params: URLSearchParams, key: string) => {
  const raw = params.get(key);
  return raw ? raw.split(',').map((value) => value.trim()).filter(Boolean).slice(0, 10) : undefined;
};
function trimArgs(args: Record<string, unknown>): string | null {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) out[k] = v.slice(0, 10).map((x) => (typeof x === 'string' ? x.slice(0, 60) : x));
    else if (typeof v === 'string') out[k] = v.slice(0, 60);
    else if (typeof v === 'number' || typeof v === 'boolean') out[k] = v;
  }
  return Object.keys(out).length > 0 ? JSON.stringify(out) : null;
}

const OPENAPI = {
  openapi: '3.1.0',
  info: { title: 'LLMWorth AI Pricing & Model Route API', version: VERSION, description: 'Read-only AI model routes, plan pricing, deals and price-change ledger.' },
  servers: [{ url: 'https://mcp.llmworth.com' }],
  paths: {
    '/api/v2/model-routes': { get: { operationId: 'find_model_routes', summary: 'Find four-track routes for a model', 'x-openai-isConsequential': false, parameters: [
      { name: 'model_query', in: 'query', schema: { type: 'string' } }, { name: 'workload_preset', in: 'query', schema: { type: 'string', enum: ['solo', 'agent', 'batch'] } }, { name: 'allow_third_party_cloud', in: 'query', schema: { type: 'boolean' } }, { name: 'local_vram_gb', in: 'query', schema: { type: 'number' } }, { name: 'compatible_tool', in: 'query', schema: { type: 'string' } },
    ], responses: { '200': { description: 'Model routes' }, '400': { description: 'Invalid query' } } } },
    '/api/v2/recommend': { get: { operationId: 'recommend_plan', summary: 'Recommend plans from budget and workload', 'x-openai-isConsequential': false, parameters: [
      { name: 'monthly_budget_usd', in: 'query', schema: { type: 'number' } }, { name: 'workload', in: 'query', schema: { type: 'string' } }, { name: 'tools_used', in: 'query', schema: { type: 'string' } }, { name: 'free_only', in: 'query', schema: { type: 'boolean' } }, { name: 'local_vram_gb', in: 'query', schema: { type: 'number' } }, { name: 'limit', in: 'query', schema: { type: 'integer' } },
    ], responses: { '200': { description: 'Recommendations' }, '400': { description: 'Invalid query' } } } },
    '/api/v2/estimate': { get: { operationId: 'estimate_cost', summary: 'Estimate monthly API cost', 'x-openai-isConsequential': false, parameters: [
      { name: 'preset', in: 'query', schema: { type: 'string', enum: ['solo', 'agent', 'batch'] } }, { name: 'input_m_tokens', in: 'query', schema: { type: 'number' } }, { name: 'output_m_tokens', in: 'query', schema: { type: 'number' } }, { name: 'cache_pct', in: 'query', schema: { type: 'number' } }, { name: 'discount_pct', in: 'query', schema: { type: 'number' } }, { name: 'rate_ids', in: 'query', schema: { type: 'string' } },
    ], responses: { '200': { description: 'Cost estimate' }, '400': { description: 'Invalid query' } } } },
    '/api/v2/deals': { get: { operationId: 'get_active_deals', summary: 'List active official deals', 'x-openai-isConsequential': false, parameters: [
      { name: 'provider', in: 'query', schema: { type: 'string' } }, { name: 'category', in: 'query', schema: { type: 'string' } }, { name: 'limit', in: 'query', schema: { type: 'integer' } },
    ], responses: { '200': { description: 'Active deals' }, '400': { description: 'Invalid query' } } } },
    '/api/v2/plans': { get: { operationId: 'compare_plans', summary: 'Browse plans or compare plan IDs', 'x-openai-isConsequential': false, parameters: [
      { name: 'track', in: 'query', schema: { type: 'string' } }, { name: 'max_monthly_usd', in: 'query', schema: { type: 'number' } }, { name: 'ids', in: 'query', schema: { type: 'string' } }, { name: 'limit', in: 'query', schema: { type: 'integer' } },
    ], responses: { '200': { description: 'Plans' }, '400': { description: 'Invalid query' } } } },
    '/api/v2/multimodal': { get: { operationId: 'compare_multimodal_pricing', summary: 'Compare voice, video, image and GPU cloud hourly pricing (H100, H200, B200, B300, L40S, A100 at Modal, RunPod, Replicate, fal.ai; workload_units = GPU hours), with referral_credit disclosure', 'x-openai-isConsequential': false, parameters: [
      { name: 'modality', in: 'query', schema: { type: 'string', enum: ['tts', 'asr', 'realtime_voice', 'video', 'image', 'doc_parse', 'gpu'] } }, { name: 'model_or_provider', in: 'query', schema: { type: 'string' } }, { name: 'workload_units', in: 'query', schema: { type: 'number' } }, { name: 'mode', in: 'query', schema: { type: 'string' } }, { name: 'commercial_only', in: 'query', schema: { type: 'boolean' } }, { name: 'max_normalized_usd', in: 'query', schema: { type: 'number' } }, { name: 'limit', in: 'query', schema: { type: 'integer' } },
    ], responses: { '200': { description: 'Multimodal routes' }, '400': { description: 'Invalid query' } } } },
    '/api/v2/changes': { get: { operationId: 'what_changed', summary: 'Read the price-change ledger', 'x-openai-isConsequential': false, parameters: [
      { name: 'since', in: 'query', schema: { type: 'string', format: 'date' } }, { name: 'record_type', in: 'query', schema: { type: 'string' } }, { name: 'provider', in: 'query', schema: { type: 'string' } }, { name: 'watchlist', in: 'query', schema: { type: 'string' } }, { name: 'limit', in: 'query', schema: { type: 'integer' } },
    ], responses: { '200': { description: 'Change entries' }, '400': { description: 'Invalid query' } } } },
  },
};

async function handleRest(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const params = url.searchParams;
  const route = url.pathname;
  const op = route === '/api/v2/model-routes' ? 'find_model_routes' : route === '/api/v2/recommend' ? 'recommend_plan' : route === '/api/v2/estimate' ? 'estimate_cost' : route === '/api/v2/deals' ? 'get_active_deals' : route === '/api/v2/plans' ? 'compare_plans' : route === '/api/v2/multimodal' ? 'compare_multimodal_pricing' : route === '/api/v2/changes' ? 'what_changed' : null;
  if (!op) return json({ error: 'Not found' }, 404, 'no-store');
  const started = Date.now();
  let args: Record<string, unknown> = {};
  try {
    if (route === '/api/v2/model-routes') {
      const preset = params.get('workload_preset');
      if (preset && !['solo', 'agent', 'batch'].includes(preset)) return bad('workload_preset must be solo, agent or batch');
      const vram = num(params, 'local_vram_gb'); if (vram === null) return bad('local_vram_gb must be a number');
      const cloud = bool(params, 'allow_third_party_cloud'); if (cloud === null) return bad('allow_third_party_cloud must be true or false');
      args = { model_query: params.get('model_query') ?? undefined, workload_preset: preset ?? undefined, allow_third_party_cloud: cloud, local_vram_gb: vram, compatible_tool: params.get('compatible_tool') ?? undefined };
    } else if (route === '/api/v2/recommend') {
      const budget = num(params, 'monthly_budget_usd'); if (budget === null) return bad('monthly_budget_usd must be a number');
      const workload = params.get('workload');
      if (workload && !['light_chat','daily_coding','heavy_agent','api_byok','app_builder','team'].includes(workload)) return bad('invalid workload');
      const vram = num(params, 'local_vram_gb'); if (vram === null) return bad('local_vram_gb must be a number');
      const limit = num(params, 'limit'); if (limit === null) return bad('limit must be a number');
      const free = bool(params, 'free_only'); if (free === null) return bad('free_only must be true or false');
      args = { monthly_budget_usd: budget, workload: workload ?? undefined, tools_used: list(params, 'tools_used'), free_only: free, local_vram_gb: vram, limit };
    } else if (route === '/api/v2/estimate') {
      const preset = params.get('preset'); if (preset && !['solo', 'agent', 'batch'].includes(preset)) return bad('preset must be solo, agent or batch');
      for (const key of ['input_m_tokens', 'output_m_tokens', 'cache_pct', 'discount_pct']) if (num(params, key) === null) return bad(`${key} must be a number`);
      args = { preset: preset ?? undefined, input_m_tokens: num(params, 'input_m_tokens'), output_m_tokens: num(params, 'output_m_tokens'), cache_pct: num(params, 'cache_pct'), discount_pct: num(params, 'discount_pct'), rate_ids: list(params, 'rate_ids') };
    } else if (route === '/api/v2/deals') {
      const limit = num(params, 'limit'); if (limit === null) return bad('limit must be a number');
      const category = params.get('category');
      if (category && !['coding_plan','api_inference','consumer_baseline'].includes(category)) return bad('invalid category');
      args = { provider: params.get('provider') ?? undefined, category: category ?? undefined, limit };
    } else if (route === '/api/v2/plans') {
      const limit = num(params, 'limit'); if (limit === null) return bad('limit must be a number');
      const max = num(params, 'max_monthly_usd'); if (max === null) return bad('max_monthly_usd must be a number');
      const track = params.get('track');
      if (track && !['coding_plan','api_inference','consumer_baseline'].includes(track)) return bad('invalid track');
      args = { track: track ?? undefined, max_monthly_usd: max, ids: list(params, 'ids'), limit };
    } else if (route === '/api/v2/multimodal') {
      const modality = params.get('modality');
      if (modality && !['tts','asr','realtime_voice','video','image','doc_parse','gpu'].includes(modality)) return bad('invalid modality');
      const mode = params.get('mode');
      if (mode && !['sync','batch','streaming','realtime','subscription'].includes(mode)) return bad('invalid mode');
      const units = num(params, 'workload_units'); if (units === null) return bad('workload_units must be a number');
      const max = num(params, 'max_normalized_usd'); if (max === null) return bad('max_normalized_usd must be a number');
      const limit = num(params, 'limit'); if (limit === null) return bad('limit must be a number');
      const commercial = bool(params, 'commercial_only'); if (commercial === null) return bad('commercial_only must be true or false');
      args = { modality: modality ?? undefined, model_or_provider: params.get('model_or_provider') ?? undefined, workload_units: units, mode: mode ?? undefined, commercial_only: commercial, max_normalized_usd: max, limit };
    } else {
      const since = params.get('since') ?? '2026-12-07';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) return bad('since must be YYYY-MM-DD');
      const limit = num(params, 'limit'); if (limit === null) return bad('limit must be a number');
      const recordType = params.get('record_type');
      if (recordType && !['plan','deal','multimodal','source_page'].includes(recordType)) return bad('invalid record_type');
      args = { since, record_type: recordType ?? undefined, provider: params.get('provider') ?? undefined, watchlist: list(params, 'watchlist'), limit };
    }

    const result = route === '/api/v2/model-routes' ? await runFindModelRoutes(args as any, 'openapi')
      : route === '/api/v2/recommend' ? await runRecommendPlan(args as any, 'openapi')
      : route === '/api/v2/estimate' ? await runEstimateCost(args as any, 'openapi')
      : route === '/api/v2/deals' ? await runGetActiveDeals(args as any, 'openapi')
      : route === '/api/v2/plans' ? await runComparePlans(args as any, 'openapi')
      : route === '/api/v2/multimodal' ? await runCompareMultimodal(args as any, 'openapi')
      : await runWhatChanged(args as any, 'openapi');
    recordEvent(env, ctx, request, { event: 'openapi_call', tool: op, args: trimArgs(args), ok: true, ms: Date.now() - started });
    return json(result);
  } catch (error) {
    recordEvent(env, ctx, request, { event: 'openapi_call', tool: op, args: trimArgs(args), ok: false, ms: Date.now() - started });
    return json({ error: (error as Error).message || 'Upstream data unavailable' }, 502, 'no-store');
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors() });
    if (url.pathname === '/') {
      return json({ name: 'llmworth-mcp', version: VERSION, endpoint: 'https://mcp.llmworth.com/mcp', docs: 'https://llmworth.com/mcp', tools: TOOLS, openapi: 'https://mcp.llmworth.com/openapi.json', rest_base: 'https://mcp.llmworth.com/api/v2' }, 200, 'no-store');
    }
    if (url.pathname === '/openapi.json') return json(OPENAPI);
    if (url.pathname === '/mcp') return handleMcp(request, env, ctx);
    if (url.pathname.startsWith('/api/v2/')) {
      if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405, 'no-store');
      return handleRest(request, env, ctx, url);
    }
    return new Response('Not found', { status: 404, headers: cors() });
  },
};
