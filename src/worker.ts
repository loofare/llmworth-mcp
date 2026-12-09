import { VERSION } from './version.js';
import { createServer, type ServerEvent } from './server.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';

interface D1Prepared {
  bind(...values: unknown[]): { run(): Promise<unknown> };
}
interface D1Binding {
  prepare(query: string): D1Prepared;
}
interface Env { METRICS?: D1Binding }
interface ExecutionContext { waitUntil(promise: Promise<unknown>): void }

const TOOLS = [
  'get_active_deals',
  'compare_plans',
  'get_value_benchmarks',
  'get_kol_field_notes',
  'recommend_plan',
  'estimate_cost',
  'what_changed',
];

const ALLOW_HEADERS = 'content-type, mcp-protocol-version, mcp-session-id, authorization, x-llmworth-selftest';

function cors(headers: Headers = new Headers()): Headers {
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', 'POST, GET, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', ALLOW_HEADERS);
  headers.set('Access-Control-Expose-Headers', 'mcp-session-id');
  return headers;
}

function uaOf(request: Request): string {
  return (request.headers.get('User-Agent') ?? '').slice(0, 200);
}

function isSelf(request: Request, clientName?: string | null): boolean {
  return request.headers.get('x-llmworth-selftest') === '1' || Boolean(clientName?.startsWith('llmworth-'));
}

function countryOf(request: Request): string | null {
  return (request as Request & { cf?: { country?: string } }).cf?.country ?? null;
}

function recordEvent(
  env: Env,
  ctx: ExecutionContext,
  request: Request,
  event: ServerEvent,
  clientName?: string | null,
  clientVersion?: string | null,
): void {
  if (!env.METRICS) return;
  const write = env.METRICS.prepare(
    'INSERT INTO mcp_events (ts, event, tool, client_name, client_version, ua, country, is_self, args, ok, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(
      new Date().toISOString(),
      event.event,
      event.tool ?? null,
      clientName ?? event.client_name ?? null,
      clientVersion ?? event.client_version ?? null,
      uaOf(request),
      countryOf(request),
      isSelf(request, clientName ?? event.client_name) ? 1 : 0,
      event.args ?? null,
      event.ok === undefined ? null : event.ok ? 1 : 0,
      event.ms ?? null,
    )
    .run();
  ctx.waitUntil(write.catch(() => undefined));
}

async function logRequestEvents(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<void> {
  let body: unknown;
  try {
    body = await request.clone().json();
  } catch {
    return;
  }
  const messages = Array.isArray(body) ? body : [body];
  for (const raw of messages) {
    const message = raw as { method?: string; params?: { clientInfo?: { name?: string; version?: string } } };
    if (message.method === 'initialize') {
      const client = message.params?.clientInfo;
      recordEvent(env, ctx, request, {
        event: 'initialize',
        client_name: client?.name ?? null,
        client_version: client?.version ?? null,
      }, client?.name, client?.version);
    } else if (message.method === 'tools/list') {
      recordEvent(env, ctx, request, { event: 'list_tools' });
    }
  }
}

async function handleMcp(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: cors(new Headers({ Allow: 'POST' })),
    });
  }

  await logRequestEvents(request, env, ctx);

  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  });
  const server = createServer({
    onEvent: (event) => recordEvent(env, ctx, request, event),
  });
  await server.connect(transport);
  const response = await transport.handleRequest(request);
  const headers = cors(new Headers(response.headers));
  return new Response(response.body, { status: response.status, headers });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors() });
    }

    if (url.pathname === '/') {
      return new Response(JSON.stringify({
        name: 'llmworth-mcp',
        version: VERSION,
        endpoint: 'https://mcp.llmworth.com/mcp',
        docs: 'https://llmworth.com/mcp',
        tools: TOOLS,
      }), {
        status: 200,
        headers: cors(new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })),
      });
    }

    if (url.pathname === '/mcp') {
      return handleMcp(request, env, ctx);
    }

    return new Response('Not found', { status: 404, headers: cors() });
  },
};
