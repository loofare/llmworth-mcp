import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const transport = new StdioClientTransport({
  command: 'node',
  args: ['dist/index.js'],
  cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
  env: { ...process.env, LLMWORTH_API_BASE: 'https://llmworth.com/api/v1' },
});
const client = new Client({ name: 'llmworth-smoke', version: '1.0.0' });
await client.connect(transport);

const toolNames = [
  'get_active_deals',
  'compare_plans',
  'recommend_plan',
  'estimate_cost',
  'what_changed',
  'get_value_benchmarks',
  'get_kol_field_notes',
];
const listed = await client.listTools();
assert.equal(listed.tools.length, 7, `expected 7 tools, got ${listed.tools.length}`);
assert.deepEqual(listed.tools.map((t) => t.name).sort(), [...toolNames].sort());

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

const cost = await call('estimate_cost', { preset: 'agent' });
responses.push(cost);
for (const row of cost.rates) {
  assert.ok(typeof row.monthly_cost_usd === 'number' && row.monthly_cost_usd > 0, `bad estimate row ${row.rate_id}`);
  assert.ok(row.outbound_url || row.action_url, `estimate row ${row.rate_id} missing outbound link`);
}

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
  changes: changed.entries.length,
  trackingParams: 'none',
  status: 'PASS',
}, null, 2));
