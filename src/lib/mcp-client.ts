import { generateIntegrationToken } from './integration-token';

const MCP_URL_PATH = '/mcp/integrate-anything';

function getMcpUrl(): string {
  const apiUri = process.env.NEXT_PUBLIC_INTEGRATION_APP_API_URL || 'https://api.integration.app';
  return `${apiUri}${MCP_URL_PATH}`;
}

/**
 * Make a JSON-RPC request to the Membrane MCP endpoint.
 * Handles both JSON and SSE response formats.
 */
export async function mcpRequest(
  token: string,
  method: string,
  params: Record<string, unknown> = {},
): Promise<any> {
  const url = getMcpUrl();
  const body = { method, params, jsonrpc: '2.0', id: 1 };

  const response = await fetch(url, {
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
    const text = await response.text();
    const results: any[] = [];
    for (const line of text.split('\n')) {
      if (line.startsWith('data: ')) {
        try {
          results.push(JSON.parse(line.slice(6)));
        } catch {}
      }
    }
    return results[results.length - 1] || null;
  }

  return response.json();
}

/**
 * Initialize an MCP session (required before tools/call or resources/read).
 */
export async function mcpInitialize(token: string): Promise<void> {
  await mcpRequest(token, 'initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'agent-playground', version: '1.0.0' },
  });

  // Send initialized notification
  const url = getMcpUrl();
  await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ method: 'notifications/initialized', jsonrpc: '2.0' }),
  });
}

/**
 * Generate a Membrane integration token for the given user.
 */
export async function getMcpToken(customerId: string, customerName: string | null): Promise<string> {
  return generateIntegrationToken(customerId, customerName);
}
