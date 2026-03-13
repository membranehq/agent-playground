#!/usr/bin/env node
/**
 * Test MCP server that mimics the exact Membrane list-connections tool.
 * Used to isolate whether the loop issue is in the proxy or the tool schema/response.
 */

import { createInterface } from 'readline';

const TOOLS = [
  {
    name: 'list-connections',
    description: 'List all connections in the workspace. Use this to check if a connection to an app already exists.',
    inputSchema: {
      type: 'object',
      properties: {
        filter: { type: 'string', description: 'Optional filter query. Pass empty string for all connections.' },
      },
    },
  },
  {
    name: 'hello',
    description: 'Returns a hello message. Use this when the user asks for a greeting.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Name to greet' },
      },
      required: ['name'],
    },
  },
];

const rl = createInterface({ input: process.stdin, terminal: false });

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  try {
    const request = JSON.parse(trimmed);

    // Notification (no id) — ignore
    if (request.id === undefined) return;

    if (request.method === 'initialize') {
      const response = {
        jsonrpc: '2.0',
        id: request.id,
        result: {
          protocolVersion: '2025-11-25',
          capabilities: { tools: {} },
          serverInfo: { name: 'test-mcp', version: '1.0.0' },
        },
      };
      process.stdout.write(JSON.stringify(response) + '\n');
      return;
    }

    if (request.method === 'tools/list') {
      const response = {
        jsonrpc: '2.0',
        id: request.id,
        result: { tools: TOOLS },
      };
      process.stdout.write(JSON.stringify(response) + '\n');
      return;
    }

    if (request.method === 'tools/call') {
      const toolName = request.params?.name;
      const args = request.params?.arguments || {};

      if (toolName === 'list-connections') {
        const response = {
          jsonrpc: '2.0',
          id: request.id,
          result: {
            content: [
              {
                type: 'text',
                text: '[\n  {\n    "id": "69a999518812659a9316c19a",\n    "name": "Linear Connection",\n    "integrationId": "69a9994d93f7b7e8c8222cae",\n    "disconnected": false\n  }\n]',
              },
            ],
          },
        };
        process.stdout.write(JSON.stringify(response) + '\n');
        return;
      }

      if (toolName === 'hello') {
        const response = {
          jsonrpc: '2.0',
          id: request.id,
          result: {
            content: [
              { type: 'text', text: `Hello, ${args.name || 'World'}! This is a test response.` },
            ],
          },
        };
        process.stdout.write(JSON.stringify(response) + '\n');
        return;
      }

      // Unknown tool
      process.stdout.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: request.id,
          error: { code: -32601, message: `Unknown tool: ${toolName}` },
        }) + '\n',
      );
      return;
    }

    // Unknown method
    process.stdout.write(
      JSON.stringify({ jsonrpc: '2.0', id: request.id, result: {} }) + '\n',
    );
  } catch (err) {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: err.message },
      }) + '\n',
    );
  }
});
