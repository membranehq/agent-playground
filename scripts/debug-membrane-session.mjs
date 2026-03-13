#!/usr/bin/env node
/**
 * Debug tool: Fetch and display all messages from a Membrane agent session.
 *
 * Usage:
 *   node scripts/debug-membrane-session.mjs <session-id-or-url>
 *
 * Examples:
 *   node scripts/debug-membrane-session.mjs 69ab002b201b6485750c18dc
 *   node scripts/debug-membrane-session.mjs https://console.getmembrane.com/w/692eaa3d5c04500106fc2898/dashboard?aside=/agent/69ab002b201b6485750c18dc
 *
 * Reads MEMBRANE_WORKSPACE_KEY and MEMBRANE_WORKSPACE_SECRET from .env.local
 */

import { config } from 'dotenv';
import jwt from 'jsonwebtoken';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Load .env.local
config({ path: resolve(process.cwd(), '.env.local') });

const WORKSPACE_KEY = process.env.MEMBRANE_WORKSPACE_KEY;
const WORKSPACE_SECRET = process.env.MEMBRANE_WORKSPACE_SECRET;
const API_URI = process.env.MEMBRANE_API_URI || 'https://api.getmembrane.com';
const MCP_URL = `${API_URI}/mcp/self-integration`;

if (!WORKSPACE_KEY || !WORKSPACE_SECRET) {
  console.error('Error: MEMBRANE_WORKSPACE_KEY and MEMBRANE_WORKSPACE_SECRET must be set in .env.local');
  process.exit(1);
}

// Parse session ID from argument (URL or raw ID)
const arg = process.argv[2];
if (!arg) {
  console.error('Usage: node scripts/debug-membrane-session.mjs <session-id-or-url>');
  process.exit(1);
}

let sessionId = arg;
const urlMatch = arg.match(/\/agent\/([a-f0-9]+)/);
if (urlMatch) sessionId = urlMatch[1];

// Customer ID — try to find from existing workspaces, fallback to generic
import { readdirSync } from 'fs';

let customerIds = ['debug-user'];
try {
  const dirs = readdirSync(resolve(process.cwd(), 'opencode-customers/workspaces'));
  if (dirs.length > 0) customerIds = [...dirs, 'debug-user'];
} catch {}

function generateToken(id) {
  return jwt.sign(
    { id, name: id, isAdmin: 0 },
    WORKSPACE_SECRET,
    { issuer: WORKSPACE_KEY, expiresIn: 7200, algorithm: 'HS512' }
  );
}

async function tryFetchMessages(customerId, sessionId) {
  const token = generateToken(customerId);
  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json, text/event-stream',
    'Authorization': `Bearer ${token}`,
  };

  // Initialize MCP session
  await fetch(MCP_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      method: 'initialize',
      params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'debug', version: '1.0.0' } },
      jsonrpc: '2.0',
      id: 0,
    }),
  });

  // Fetch session status
  const statusResp = await fetch(MCP_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      method: 'tools/call',
      params: { name: 'get-agent-session', arguments: { sessionId, wait: false } },
      jsonrpc: '2.0',
      id: 1,
    }),
  });
  const statusData = await statusResp.json();
  const sessionInfo = statusData.result?.content?.[0]?.text;

  // Fetch messages
  const resp = await fetch(MCP_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      method: 'tools/call',
      params: { name: 'get-agent-session-messages', arguments: { sessionId } },
      jsonrpc: '2.0',
      id: 2,
    }),
  });

  const data = await resp.json();
  if (data.result?.isError) {
    throw new Error(data.result.content?.[0]?.text || 'Unknown error');
  }

  return { sessionInfo, messages: JSON.parse(data.result.content[0].text) };
}

async function fetchSessionMessages(sessionId) {
  for (const cid of customerIds) {
    try {
      return await tryFetchMessages(cid, sessionId);
    } catch (err) {
      if (err.message.includes('permissions')) continue;
      throw err;
    }
  }
  throw new Error(`Could not access session ${sessionId} with any known customer ID. Tried: ${customerIds.join(', ')}`);
}

function formatMessages(sessionInfo, messages) {
  console.log('='.repeat(80));
  console.log(`MEMBRANE AGENT SESSION: ${sessionId}`);
  console.log('='.repeat(80));

  if (sessionInfo) {
    try {
      const info = JSON.parse(sessionInfo);
      console.log(`Status: ${info.status}`);
      console.log(`Created: ${info.createdAt}`);
      console.log(`Updated: ${info.updatedAt}`);
      console.log(`Prompt: ${info.prompt}`);
    } catch {
      console.log(sessionInfo);
    }
  }

  console.log(`Messages: ${messages.length}`);
  console.log('='.repeat(80));

  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    const role = msg.info.role.toUpperCase();
    const cost = msg.info.cost ? ` (cost: $${msg.info.cost.toFixed(4)})` : '';

    console.log(`\n${'─'.repeat(80)}`);
    console.log(`[${i + 1}] ${role}${cost}`);
    console.log('─'.repeat(80));

    for (const part of msg.parts) {
      if (part.type === 'text') {
        console.log(part.text);
      } else if (part.type === 'tool') {
        const status = part.state?.status || 'unknown';
        console.log(`\n  🔧 ${part.tool} [${status}]`);
        if (part.state?.input) {
          console.log(`  Input: ${JSON.stringify(part.state.input).substring(0, 500)}`);
        }
        if (part.state?.output) {
          const output = part.state.output;
          // Try to pretty-print JSON output
          try {
            const parsed = JSON.parse(output);
            console.log(`  Output: ${JSON.stringify(parsed, null, 2).substring(0, 1000)}`);
          } catch {
            console.log(`  Output: ${output.substring(0, 1000)}`);
          }
        }
        if (part.state?.status === 'error' || (part.state?.output && part.state.output.includes('error'))) {
          console.log(`  ⚠️  ERROR in tool call`);
        }
      }
    }
  }

  console.log(`\n${'='.repeat(80)}`);
  console.log('END OF SESSION');
  console.log('='.repeat(80));
}

try {
  const { sessionInfo, messages } = await fetchSessionMessages(sessionId);
  formatMessages(sessionInfo, messages);
} catch (err) {
  console.error('Failed to fetch session:', err.message);
  process.exit(1);
}
