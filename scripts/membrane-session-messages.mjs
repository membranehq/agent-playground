#!/usr/bin/env node
/**
 * Fetch messages from a Membrane Agent session via the MCP endpoint.
 *
 * Usage:
 *   node scripts/membrane-session-messages.mjs <sessionId> [customerId]
 *
 * Example:
 *   node scripts/membrane-session-messages.mjs 69aad4b592dcff481db56203
 *
 * The customerId defaults to "debug" — it just needs to be a valid tenant
 * in the workspace so the MCP endpoint accepts the request.
 *
 * Reads MEMBRANE_WORKSPACE_KEY and MEMBRANE_WORKSPACE_SECRET from .env.local
 */

import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createSign, createHmac } from 'crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));

// --- Load .env.local ---
const envPath = resolve(__dirname, '../.env.local');
const envContent = readFileSync(envPath, 'utf-8');
const env = {};
for (const line of envContent.split('\n')) {
  const match = line.match(/^([A-Z_]+)=(.*)$/);
  if (match) env[match[1]] = match[2].trim();
}

const WORKSPACE_KEY = env.MEMBRANE_WORKSPACE_KEY;
const WORKSPACE_SECRET = env.MEMBRANE_WORKSPACE_SECRET;

if (!WORKSPACE_KEY || !WORKSPACE_SECRET) {
  console.error('MEMBRANE_WORKSPACE_KEY and MEMBRANE_WORKSPACE_SECRET must be set in .env.local');
  process.exit(1);
}

const sessionId = process.argv[2];
if (!sessionId) {
  console.error('Usage: node scripts/membrane-session-messages.mjs <sessionId> [customerId]');
  process.exit(1);
}

const customerId = process.argv[3] || 'debug';
const MEMBRANE_API_URI = env.MEMBRANE_API_URI || 'https://api.getmembrane.com';
const MCP_URL = `${MEMBRANE_API_URI}/mcp/integrate-anything`;

// --- Generate JWT (HS512) ---
function base64url(buf) {
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function generateToken(customerId) {
  const header = { alg: 'HS512', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    id: customerId,
    name: customerId,
    isAdmin: 0,
    iss: WORKSPACE_KEY,
    iat: now,
    exp: now + 7200,
  };

  const segments = [
    base64url(Buffer.from(JSON.stringify(header))),
    base64url(Buffer.from(JSON.stringify(payload))),
  ];

  const signingInput = segments.join('.');
  const signature = createHmac('sha512', WORKSPACE_SECRET).update(signingInput).digest();

  return `${signingInput}.${base64url(signature)}`;
}

const token = generateToken(customerId);

// --- MCP JSON-RPC helpers ---
let requestId = 0;

async function mcpRequest(method, params = {}) {
  const id = ++requestId;
  const body = { method, params, jsonrpc: '2.0', id };

  const response = await fetch(MCP_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const contentType = response.headers.get('content-type') || '';

  if (contentType.includes('text/event-stream')) {
    // Parse SSE response — collect all data lines
    const text = await response.text();
    const results = [];
    for (const line of text.split('\n')) {
      if (line.startsWith('data: ')) {
        try {
          results.push(JSON.parse(line.slice(6)));
        } catch {}
      }
    }
    // Return the last result (usually the actual response)
    return results[results.length - 1] || null;
  }

  return response.json();
}

// --- Main ---
async function main() {
  // 1. Initialize MCP session
  console.log('Initializing MCP session...');
  const initResult = await mcpRequest('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'debug-script', version: '1.0.0' },
  });

  if (initResult?.error) {
    console.error('Init error:', JSON.stringify(initResult.error, null, 2));
    process.exit(1);
  }

  // 2. Send initialized notification
  await fetch(MCP_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ method: 'notifications/initialized', jsonrpc: '2.0' }),
  });

  // 3. Call get-agent-session-messages tool
  console.log(`\nFetching messages for session: ${sessionId}\n`);
  const result = await mcpRequest('tools/call', {
    name: 'get-agent-session-messages',
    arguments: { sessionId },
  });

  if (result?.error) {
    console.error('Error:', JSON.stringify(result.error, null, 2));
    process.exit(1);
  }

  const content = result?.result?.content;
  if (!content) {
    console.error('No content in response:', JSON.stringify(result, null, 2));
    process.exit(1);
  }

  // Parse and pretty-print messages
  for (const item of content) {
    if (item.type === 'text') {
      try {
        const messages = JSON.parse(item.text);
        console.log(JSON.stringify(messages, null, 2));
      } catch {
        console.log(item.text);
      }
    }
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
