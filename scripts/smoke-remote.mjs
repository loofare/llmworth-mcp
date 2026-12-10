import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SELFTEST_CLIENT_INFO, SELFTEST_HEADERS, selftestFetch } from './selftest.mjs';

const url = new URL(process.argv[2] ?? 'https://mcp.llmworth.com/mcp');
const metaResponse = await selftestFetch(new URL('/', url), { headers: { Accept: 'application/json' } });
assert.equal(metaResponse.status, 200, `metadata endpoint returned ${metaResponse.status}`);
const metadata = await metaResponse.json();
assert.equal(metadata.tools?.length, 8, 'metadata endpoint must list 8 tools');
assert.equal(metadata.openapi, 'https://mcp.llmworth.com/openapi.json');
const openapi = await selftestFetch(new URL('/openapi.json', url), { headers: { Accept: 'application/json' } });
assert.equal(openapi.status, 200, 'openapi endpoint failed');
const schema = await openapi.json();
assert.equal(schema.openapi, '3.1.0');
assert.ok(schema.paths['/api/v2/model-routes']?.get, 'missing model-routes path');
const rest = await selftestFetch(new URL('/api/v2/model-routes?model_query=deepseek', url), { headers: { Accept: 'application/json' } });
assert.equal(rest.status, 200, 'v2 model-routes failed');
const restData = await rest.json();
assert.equal(restData.matched, true);
assert.ok(restData.models.length >= 1);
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
  'recommend_plan',
  'estimate_cost',
  'what_changed',
  'get_value_benchmarks',
  'get_kol_field_notes',
];
const listed = await client.listTools();
assert.equal(listed.tools.length, 8, `expected 8 tools, got ${listed.tools.length}`);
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
  recommendations: recommendations.recommendations.length,
  changes: changes.entries.length,
  trackingParams: 'none',
  status: 'PASS',
}, null, 2));
await client.close();
