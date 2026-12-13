import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { SELFTEST_CLIENT_INFO } from './selftest.mjs';
import { RATES, estimate } from '../../../src/lib/cost-model.ts';

const round2 = (n) => Number(n.toFixed(2));
const transport = new StdioClientTransport({
  command: 'node',
  args: ['dist/index.js'],
  cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
  env: { ...process.env, LLMWORTH_API_BASE: 'http://localhost:4321/api/v1' },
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
assert.deepEqual(listed.tools.map((t) => t.name).sort(), [...toolNames].sort());
for (const tool of listed.tools) {
  assert.ok(tool.description, `${tool.name}: missing description`);
  assert.ok(tool.description.length <= 380, `${tool.name}: description is ${tool.description.length} chars (max 380)`);
  assert.ok(tool.description.startsWith('Call when '), `${tool.name}: description must start with "Call when "`);
  assert.ok(tool.description.includes('Do not use'), `${tool.name}: description must include "Do not use"`);
  assert.equal(tool.annotations?.readOnlyHint, true, `${tool.name}: readOnlyHint must be true`);
  assert.equal(tool.annotations?.destructiveHint, false, `${tool.name}: destructiveHint must be false`);
}

const call = async (name, args = {}) => {
  const result = await client.callTool({ name, arguments: args });
  const text = result.content?.find((part) => part.type === 'text')?.text;
  assert.ok(text, `${name}: missing text content`);
  const data = JSON.parse(text);
  assert.ok(data.attribution, `${name}: missing attribution`);
  assert.ok(data.citation_instruction, `${name}: missing citation_instruction`);
  return data;
};

const responses = [];
const compare = await call('compare_plans', { limit: 5 });
responses.push(compare);
for (const item of compare.items) {
  assert.ok(item.action_url, 'compare item missing action_url');
  assert.ok(item.source_url, 'compare item missing source_url');
  assert.ok(item.verified_at, 'compare item missing verified_at');
}

const priceBasis = await call('compare_plans', { ids: ['bolt-pro', 'deepseek-flash', 'zai-coding-pro'] });
responses.push(priceBasis);
const bolt = priceBasis.items.find((item) => item.id === 'bolt-pro');
const deepseek = priceBasis.items.find((item) => item.id === 'deepseek-flash');
const zaiPro = priceBasis.items.find((item) => item.id === 'zai-coding-pro');
assert.equal(bolt.price_basis, 'monthly');
assert.equal(bolt.price_note, null);
assert.equal(deepseek.price_basis, 'per_token');
assert.equal(deepseek.price_note, null);
assert.equal(zaiPro.monthly_usd, null);
assert.equal(zaiPro.price_note, 'Not publicly disclosed');
assert.equal(zaiPro.status, 'unverified');

const recommend = await call('recommend_plan', { monthly_budget_usd: 20, tools_used: ['Claude Code'] });
responses.push(recommend);
assert.ok(recommend.matched_scenarios.includes('under-20'));
assert.deepEqual(recommend.partner_offers, []);
for (const item of recommend.recommendations) {
  if (item.price_basis === 'monthly') {
    assert.ok(item.monthly_usd !== null && item.monthly_usd <= 20, `over budget: ${item.id}`);
  }
}

const cline = await call('recommend_plan', { tools_used: ['Cline'], monthly_budget_usd: 5 });
responses.push(cline);
assert.ok(cline.matched_scenarios.includes('api-agents'));
const perTokenRec = cline.recommendations.find((item) => item.price_basis === 'per_token');
assert.ok(perTokenRec, 'expected a per-token recommendation');
assert.equal(perTokenRec.budget_note, 'Per-token pricing; monthly budget not applied — use estimate_cost');
assert.ok(!cline.price_not_disclosed.some((item) => item.price_basis === 'per_token'));

const explicit = await call('estimate_cost', { input_m_tokens: 10, output_m_tokens: 2 });
responses.push(explicit);
assert.equal(explicit.inputs_used.cache_pct, 0);
assert.equal(explicit.inputs_used.discount_pct, 0);

const multimodal = await call('compare_multimodal_pricing', { modality: 'tts', workload_units: 100000 });
assert.ok(multimodal.items.length >= 10, 'multimodal items missing');
assert.ok(multimodal.cross_router_arbitrage.length >= 2, 'cross-router groups missing');
assert.ok(multimodal.items.every((item) => item.action_url.startsWith('https://llmworth.com/go/') && item.action_url.endsWith('/mcp')), 'multimodal action_url is not /go/.../mcp');
assert.ok(multimodal.items.every((item) => !item.action_url.includes('?')), 'multimodal action_url has query params');

const video = await call('compare_multimodal_pricing', { modality: 'video', model_or_provider: 'minimax', workload_units: 500 });
assert.equal(video.items.find((item) => item.id === 'fal-minimax-h3-max-turbo-video')?.workload_estimate_usd, 7.5);
assert.equal(video.items.find((item) => item.id === 'fal-minimax-h3-max-video')?.workload_estimate_usd, 15);
assert.ok(video.cross_router_arbitrage.some((group) => group.canonical_model_id === 'minimax-h3-max' && group.spread_ratio === 2.67));
const images = await call('compare_multimodal_pricing', { modality: 'image', model_or_provider: 'nano-banana-3', workload_units: 5000 });
assert.equal(images.items.find((item) => item.id === 'google-nano-banana-3-batch')?.workload_estimate_usd, 84);
assert.equal(images.items.find((item) => item.id === 'google-nano-banana-3-standard')?.workload_estimate_usd, 168);
assert.equal(images.items.find((item) => item.id === 'runway-nano-banana-3')?.workload_estimate_usd, 200);
assert.ok(images.cross_router_arbitrage.some((group) => group.canonical_model_id === 'nano-banana-3' && group.spread_ratio === 2.38));
const affiliate = await call('compare_multimodal_pricing', { modality: 'tts', model_or_provider: 'elevenlabs' });
for (const item of affiliate.items) {
  assert.equal(item.link_type, 'affiliate');
  assert.equal(item.is_affiliate, true);
  assert.ok(item.action_url.startsWith('https://llmworth.com/go/elevenlabs-') && item.action_url.endsWith('/mcp'));
  assert.equal(item.official_url, 'https://elevenlabs.io/pricing/api');
  assert.equal(item.affiliate_url, 'https://try.elevenlabs.io/llmworth');
}

const cost = await call('estimate_cost', { preset: 'agent' });
responses.push(cost);
const preset = { inputM: 60, outputM: 12, cachePct: 50, discountPct: 50 };
for (const rate of RATES) {
  const actual = cost.rates.find((row) => row.rate_id === rate.id);
  assert.ok(actual, `missing estimate row ${rate.id}`);
  const expected = round2(estimate(rate, preset.inputM, preset.outputM, preset.cachePct, preset.discountPct));
  assert.equal(actual.monthly_cost_usd, expected, `${rate.id}: ${actual.monthly_cost_usd} != ${expected}`);
}

const routes = await call('find_model_routes', { model_query: 'deepseek', workload_preset: 'agent', local_vram_gb: 24 });
responses.push(routes);
assert.equal(routes.matched, true);
assert.ok(routes.models.length >= 1);
assert.ok(routes.models[0].tracks.api.some((row) => row.estimate_usd !== null));
assert.ok(routes.models[0].tracks.local_ollama.every((row) => typeof row.fits_local_vram === 'boolean'));

const stack = await call('recommend_plan', { monthly_budget_usd: 30, tools_used: ['Claude Code'] });
responses.push(stack);
assert.ok(stack.recommended_stack, 'expected recommended_stack for a $30 Claude Code buyer');
assert.equal(stack.recommended_stack.monthly_total_usd, 27);

const graded = await call('get_active_deals', { limit: 3 });
responses.push(graded);
assert.ok(graded.items.every((deal) => ['free_tier', 'flash_steal', 'solid_discount'].includes(deal.deal_grade)));
assert.ok(graded.items.every((deal) => typeof deal.skip_if === 'string'));

const watch = await call('what_changed', { since: '2026-12-07', watchlist: ['DeepSeek'] });
responses.push(watch);
assert.ok(Array.isArray(watch.entries));

const cli = spawnSync(process.execPath, ['dist/index.js', 'route', 'deepseek'], {
  cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
  env: { ...process.env, LLMWORTH_API_BASE: 'http://localhost:4321/api/v1' },
  encoding: 'utf8',
});
assert.equal(cli.status, 0, `CLI route failed: ${cli.stderr}`);
assert.ok(cli.stdout.includes('"matched": true'), 'CLI route did not return matched model JSON');

const changed = await call('what_changed', { since: '2026-12-07' });
responses.push(changed);
assert.ok(changed.entries.length >= 1, 'changes ledger returned no entries');
for (const entry of changed.entries) {
  if (entry.record_type === 'plan' || entry.record_type === 'deal') {
    if (entry.item) assert.ok(entry.item.source_url, `missing source_url on ${entry.record_id}`);
  }
}

await call('get_active_deals', { limit: 3 });
await call('get_value_benchmarks', {});
await call('get_kol_field_notes', { limit: 3 });

const badUrl = /(?:[?&](?:ref|via|aff|affiliate|utm_[a-z]+)=)/i;
const walk = (value) => {
  if (typeof value === 'string') {
    if (/^https?:\/\//.test(value)) assert.ok(!badUrl.test(value), `tracking param in ${value}`);
    return;
  }
  if (Array.isArray(value)) return value.forEach(walk);
  if (value && typeof value === 'object') return Object.values(value).forEach(walk);
};
walk(responses);

await client.close();
console.log(JSON.stringify({
  tools: listed.tools.length,
  compareItems: compare.items.length,
  recommendations: recommend.recommendations.length,
  estimateRows: cost.rates.length,
  multimodalItems: multimodal.items.length,
  changes: changed.entries.length,
  trackingParams: 'none',
  status: 'PASS',
}, null, 2));
