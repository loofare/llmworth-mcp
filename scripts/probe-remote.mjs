import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { PROBE_CLIENT_INFO, SELFTEST_HEADERS } from './selftest.mjs';

const args = process.argv.slice(2);
let endpoint = 'https://mcp.llmworth.com/mcp';
const urlIndex = args.indexOf('--url');
if (urlIndex !== -1) {
  endpoint = args[urlIndex + 1] ?? endpoint;
  args.splice(urlIndex, 2);
}
const [toolName, rawArgs] = args;

const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
  requestInit: { headers: SELFTEST_HEADERS },
});
const client = new Client(PROBE_CLIENT_INFO);
await client.connect(transport);

if (!toolName) {
  const listed = await client.listTools();
  console.log(`${listed.tools.length} tools`);
  for (const tool of listed.tools) console.log(`- ${tool.name}`);
} else {
  let toolArgs = {};
  if (rawArgs) {
    try {
      toolArgs = JSON.parse(rawArgs);
    } catch (error) {
      console.error(`Invalid JSON arguments: ${error.message}`);
      process.exit(1);
    }
  }
  const result = await client.callTool({ name: toolName, arguments: toolArgs });
  const text = result.content?.find((part) => part.type === 'text')?.text;
  console.log(text ? JSON.stringify(JSON.parse(text), null, 2) : JSON.stringify(result, null, 2));
}

await client.close();
