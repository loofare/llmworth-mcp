import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SELFTEST_CLIENT_INFO, SELFTEST_HEADERS, selftestFetch } from './selftest.mjs';

const url = new URL(process.argv[2] ?? 'https://mcp.llmworth.com/mcp');
const metaResponse = await selftestFetch(new URL('/', url), { headers: { Accept: 'application/json' } });
assert.equal(metaResponse.status, 200, `metadata endpoint returned ${metaResponse.status}`);
const metadata = await metaResponse.json();
assert.equal(metadata.tools?.length, 9, 'metadata endpoint must list 9 tools');
assert.equal(metadata.openapi, 'https://mcp.llmworth.com/openapi.json');
const openapi = await selftestFetch(new URL('/openapi.json', url), { headers: { Accept: 'application/json' } });
assert.equal(openapi.status, 200, 'openapi endpoint failed');
const schema = await openapi.json();
assert.equal(schema.openapi, '3.1.0');
assert.ok(schema.paths['/api/v2/model-routes']?.get, 'missing model-routes path');
assert.equal(Object.keys(schema.paths).length, 7, 'openapi must list 7 paths');
assert.ok(schema.paths['/api/v2/multimodal']?.get, 'missing multimodal path');
const rest = await selftestFetch(new URL('/api/v2/model-routes?model_query=deepseek', url), { headers: { Accept: 'application/json' } });
assert.equal(rest.status, 200, 'v2 model-routes failed');
const restData = await rest.json();
assert.equal(restData.matched, true);
assert.ok(restData.models.length >= 1);
const mediaRest = await selftestFetch(new URL('/api/v2/multimodal?modality=tts&model_or_provider=kokoro', url), { headers: { Accept: 'application/json' } });
assert.equal(mediaRest.status, 200, 'v2 multimodal failed');
const mediaData = await mediaRest.json();
assert.equal(mediaData.items.length, 2);
assert.ok(mediaData.items.every((item) => item.action_url.endsWith('/openapi')));
const plans = JSON.parse(readFileSync(new URL('../../../src/data/plans.json', import.meta.url), 'utf8')).items;
const plansById = new Map(plans.map((plan) => [plan.id, plan]));

const transport = new StreamableHTTPClientTransport(url, {
  requestInit: { headers: SELFTEST_HEADERS },
});
const client = new Client(SELFTEST_CLIENT_INFO);
await client.connect(transport);

const toolNames = [
  'find_model_routes',
  'get_active_deals',
  'compare_plans',
  'compare_multimodal_pricing',
  'recommend_plan',
  'estimate_cost',
  'what_changed',
  'get_value_benchmarks',
  'get_kol_field_notes',
];
const listed = await client.listTools();
assert.equal(listed.tools.length, 9, `expected 8 tools, got ${listed.tools.length}`);
assert.deepEqual(listed.tools.map((tool) => tool.name).sort(), [...toolNames].sort());

const call = async (name, args = {}) => {
  const result = await client.callTool({ name, arguments: args });
  const text = result.content?.find((part) => part.type === 'text')?.text;
  assert.ok(text, `${name}: missing text content`);
  const data = JSON.parse(text);
  assert.ok(data.attribution, `${name}: missing attribution`);
  assert.ok(data.citation_instruction, `${name}: missing citation_instruction`);
  return data;
};

const routes = await call('find_model_routes', { model_query: 'deepseek' });
assert.equal(routes.matched, true);
const compare = await call('compare_plans', { ids: ['bolt-pro', 'deepseek-flash', 'zai-coding-pro'] });
const bolt = compare.items.find((item) => item.id === 'bolt-pro');
const deepseek = compare.items.find((item) => item.id === 'deepseek-flash');
const zaiPro = compare.items.find((item) => item.id === 'zai-coding-pro');
for (const item of compare.items) {
  assert.ok(item.action_url.startsWith('https://llmworth.com/go/'), `${item.id}: action_url is not a go link`);
  assert.ok(item.action_url.endsWith('/mcp'), `${item.id}: action_url channel is not mcp`);
  assert.equal(item.official_url, plansById.get(item.id)?.action_url, `${item.id}: official_url mismatch`);
  assert.ok(!item.action_url.includes('?'), `${item.id}: action_url has query params`);
}
assert.equal(bolt.price_basis, 'monthly');
assert.equal(deepseek.price_basis, 'per_token');
assert.equal(zaiPro.price_note, 'Not publicly disclosed');

const multimodal = await call('compare_multimodal_pricing', { modality: 'tts', workload_units: 100000 });
assert.ok(multimodal.items.length >= 10, 'multimodal items missing');
assert.ok(multimodal.cross_router_arbitrage.length >= 2, 'cross-router groups missing');
assert.ok(multimodal.items.every((item) => item.action_url.endsWith('/mcp')), 'multimodal action_url is not /mcp');

const video = await call('compare_multimodal_pricing', { modality: 'video', workload_units: 500 });
assert.ok(video.items.length > 0, 'video routes missing');
const images = await call('compare_multimodal_pricing', { modality: 'image', model_or_provider: 'nano-banana-3', workload_units: 5000 });
assert.equal(images.items.find((item) => item.id === 'google-nano-banana-3-batch')?.workload_estimate_usd, 84);
const affiliate = await call('compare_multimodal_pricing', { modality: 'tts', model_or_provider: 'elevenlabs' });
assert.ok(affiliate.items.length > 0 && affiliate.items.every((item) => item.is_affiliate === true && item.link_type === 'affiliate'));
assert.ok(affiliate.items.every((item) => item.action_url.endsWith('/mcp') && item.affiliate_url === 'https://try.elevenlabs.io/llmworth'));
const gpu = await call('compare_multimodal_pricing', { modality: 'gpu', model_or_provider: 'h100', workload_units: 100 });
const modalH100 = gpu.items.find((item) => item.id === 'modal-h100-serverless');
const runpodH100 = gpu.items.find((item) => item.id === 'runpod-h100-pcie-pod');
assert.ok(modalH100 && runpodH100, 'gpu h100 routes missing');
assert.equal(modalH100.workload_estimate_usd, 429);
assert.equal(runpodH100.workload_estimate_usd, 289);
assert.equal(runpodH100.workload_unit_basis, '100 GPU hours');
assert.equal(runpodH100.link_type, 'referral_credit');
assert.equal(runpodH100.is_referral, true);
assert.ok(runpodH100.action_url.endsWith('/mcp'), 'runpod gpu action_url is not /mcp');
assert.equal(runpodH100.referral_url, 'https://runpod.io?ref=nb221eg2');
assert.equal(runpodH100.official_url, 'https://www.runpod.io/pricing');
const runpodPlan = await call('compare_plans', { ids: ['runpod-h100-sxm'] });
const runpodItem = runpodPlan.items.find((item) => item.id === 'runpod-h100-sxm');
assert.ok(runpodItem, 'runpod-h100-sxm plan missing');
assert.equal(runpodItem.link_type, 'referral_credit');
assert.equal(runpodItem.is_referral, true);
assert.equal(runpodItem.action_url, 'https://llmworth.com/go/runpod-h100-sxm/mcp');
assert.equal(runpodItem.official_url, 'https://www.runpod.io/pricing');
assert.equal(runpodItem.referral_url, 'https://runpod.io?ref=nb221eg2');
const videoRest = await selftestFetch(new URL('/api/v2/multimodal?modality=video&workload_units=500', url), { headers: { Accept: 'application/json' } });
assert.equal(videoRest.status, 200, 'v2 multimodal video failed');
const videoData = await videoRest.json();
assert.ok(videoData.items.length > 0);
const gpuRest = await selftestFetch(new URL('/api/v2/multimodal?modality=gpu&model_or_provider=h100&workload_units=100', url), { headers: { Accept: 'application/json' } });
assert.equal(gpuRest.status, 200, 'v2 multimodal gpu failed');
const gpuData = await gpuRest.json();
const gpuRunpod = gpuData.items.find((item) => item.id === 'runpod-h100-pcie-pod');
assert.ok(gpuRunpod, 'runpod h100 REST item missing');
assert.equal(gpuRunpod.workload_estimate_usd, 289);
assert.ok(gpuRunpod.action_url.endsWith('/openapi'), 'gpu REST action_url is not /openapi');

const estimate = await call('estimate_cost', { preset: 'agent' });
assert.ok(estimate.rates.length >= 8, 'estimate_cost did not return all rates');
const recommendations = await call('recommend_plan', { tools_used: ['Claude Code'], monthly_budget_usd: 20 });
assert.ok(recommendations.matched_scenarios.includes('under-20'));
const changes = await call('what_changed', { since: '2026-12-07', limit: 5 });
assert.ok(Array.isArray(changes.entries));

console.log(JSON.stringify({
  url: url.href,
  tools: listed.tools.length,
  compareItems: compare.items.length,
  estimateRows: estimate.rates.length,
  multimodalItems: multimodal.items.length,
  recommendations: recommendations.recommendations.length,
  changes: changes.entries.length,
  trackingParams: 'none',
  status: 'PASS',
}, null, 2));
await client.close();
