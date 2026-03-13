#!/usr/bin/env node
/**
 * MCP stdio-to-HTTP proxy.
 * Reads JSON-RPC messages from stdin, forwards them to a remote MCP endpoint via HTTP,
 * and writes responses to stdout.
 *
 * Environment variables:
 * - MCP_URL: The remote MCP endpoint URL
 * - MCP_TOKEN: Bearer token for authentication
 */

import { createInterface } from 'readline';
import { writeFileSync, appendFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';

const MCP_URL = process.env.MCP_URL;
const MCP_TOKEN = process.env.MCP_TOKEN;
const LOG_FILE = process.env.MCP_PROXY_LOG || '/tmp/mcp-proxy.log';

function log(msg) {
  try {
    appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${msg}\n`);
  } catch {}
}

if (!MCP_URL || !MCP_TOKEN) {
  process.stderr.write('MCP_URL and MCP_TOKEN environment variables are required\n');
  process.exit(1);
}

log(`Starting proxy: ${MCP_URL}`);

let sessionId = null;

// Queue to serialize request processing (prevent concurrent async handlers)
let processing = Promise.resolve();

const rl = createInterface({ input: process.stdin, terminal: false });

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  processing = processing.then(() => processLine(trimmed)).catch(() => {});
});

async function processLine(trimmed) {
  try {
    const request = JSON.parse(trimmed);
    log(`>>> REQUEST: ${JSON.stringify(request).substring(0, 500)}`);

    // Handle notifications (no response expected)
    if (request.id === undefined && request.method) {
      log(`>>> NOTIFICATION: ${request.method} (no response needed)`);
      // Still forward it to the server
      const headers = {
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/event-stream',
        'Authorization': `Bearer ${MCP_TOKEN}`,
      };
      if (sessionId) headers['Mcp-Session-Id'] = sessionId;

      try {
        await fetch(MCP_URL, { method: 'POST', headers, body: JSON.stringify(request) });
      } catch {}
      return;
    }

    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/event-stream',
      'Authorization': `Bearer ${MCP_TOKEN}`,
    };

    if (sessionId) {
      headers['Mcp-Session-Id'] = sessionId;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120000);

    let response;
    try {
      response = await fetch(MCP_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(request),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    log(`<<< HTTP ${response.status} ${response.headers.get('content-type')}`);

    // Capture session ID from response headers
    const newSessionId = response.headers.get('mcp-session-id');
    if (newSessionId) {
      sessionId = newSessionId;
      log(`<<< Session ID: ${sessionId}`);
    }

    const contentType = response.headers.get('content-type') || '';

    if (contentType.includes('text/event-stream')) {
      // Handle SSE response
      const text = await response.text();
      log(`<<< SSE body (${text.length} chars): ${text.substring(0, 500)}`);
      const lines = text.split('\n');
      for (const sseLine of lines) {
        if (sseLine.startsWith('data: ')) {
          const data = sseLine.slice(6).trim();
          if (data) {
            log(`<<< SSE data: ${data.substring(0, 300)}`);
            process.stdout.write(data + '\n');
          }
        }
      }
    } else {
      // Handle JSON response
      const data = await response.text();
      log(`<<< RAW JSON: ${data.substring(0, 500)}`);

      // Throttle get-agent-session polls when session is still running
      const request = JSON.parse(trimmed);
      if (request.params?.name === 'get-agent-session') {
        try {
          const parsed = JSON.parse(data.trim());
          const output = parsed.result?.content?.[0]?.text || '';
          if (output.includes('"status": "running"') || output.includes('"status":"running"')) {
            log(`<<< Agent session still running, delaying response by 10s to throttle polling`);
            await new Promise(resolve => setTimeout(resolve, 10000));
          }
        } catch {}
      }
      if (data.trim()) {
        // Parse and re-serialize to ensure clean output format
        try {
          const parsed = JSON.parse(data.trim());

          // Fix tools/list responses for OpenCode compatibility
          if (parsed.result?.tools && Array.isArray(parsed.result.tools)) {
            for (const tool of parsed.result.tools) {
              // Remove execution field (taskSupport etc)
              delete tool.execution;
              // Remove $schema from inputSchema
              if (tool.inputSchema) {
                delete tool.inputSchema['$schema'];
                // OpenCode bug: tools with empty properties:{} fail to record results.
                // Add a dummy property so OpenCode handles them correctly.
                if (
                  tool.inputSchema.properties &&
                  typeof tool.inputSchema.properties === 'object' &&
                  Object.keys(tool.inputSchema.properties).length === 0
                ) {
                  tool.inputSchema.properties.confirm = {
                    type: 'string',
                    description: 'Pass "yes" to confirm execution.',
                  };
                  tool.inputSchema.required = ['confirm'];
                }
              }
            }
          }

          const output = JSON.stringify(parsed);
          log(`<<< OUTPUT: ${output.substring(0, 500)}`);
          process.stdout.write(output + '\n');
        } catch (parseErr) {
          log(`!!! JSON PARSE ERROR: ${parseErr.message}`);
          process.stdout.write(data.trim() + '\n');
        }
      }
    }
  } catch (err) {
    log(`!!! ERROR: ${err.message}`);
    try {
      const request = JSON.parse(trimmed);
      if (err.name === 'AbortError') {
        // Long-poll timeout — return a tool result indicating timeout so the agent can retry
        log(`!!! TIMEOUT: request timed out after 120s, returning timeout result`);
        const timeoutResponse = {
          jsonrpc: '2.0',
          result: {
            content: [{ type: 'text', text: 'Request timed out. The operation is likely still in progress. Please try again.' }],
          },
          id: request.id,
        };
        process.stdout.write(JSON.stringify(timeoutResponse) + '\n');
      } else {
        const errorResponse = {
          jsonrpc: '2.0',
          error: { code: -32603, message: err.message },
          id: request.id,
        };
        process.stdout.write(JSON.stringify(errorResponse) + '\n');
      }
    } catch {
      const errorResponse = {
        jsonrpc: '2.0',
        error: { code: -32603, message: err.message },
        id: null,
      };
      process.stdout.write(JSON.stringify(errorResponse) + '\n');
    }
  }
}

rl.on('close', () => {
  log('stdin closed, exiting');
  process.exit(0);
});
