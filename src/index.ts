#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';
import { runFindModelRoutes, runGetActiveDeals, runRecommendPlan } from './handlers.js';

const args = process.argv.slice(2);

if (args.length === 0) {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
} else {
  const [command, value] = args;
  const print = (data: unknown) => console.log(JSON.stringify(data, null, 2));
  if (command === '--help' || command === '-h') {
    console.log('llmworth-mcp\n\nStdio MCP server (no args). CLI:\n  llmworth-mcp route [model]\n  llmworth-mcp deals [provider]\n  llmworth-mcp recommend [budget_usd]\n  llmworth-mcp --help');
  } else if (command === 'route') {
    print(await runFindModelRoutes({ model_query: value }));
  } else if (command === 'deals') {
    print(await runGetActiveDeals({ provider: value }));
  } else if (command === 'recommend') {
    print(await runRecommendPlan({ monthly_budget_usd: value ? Number(value) : undefined }));
  } else {
    console.error(`Unknown command: ${command}`);
    console.error('Run llmworth-mcp --help');
    process.exitCode = 1;
  }
}
