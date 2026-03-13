import { NextRequest, NextResponse } from 'next/server';
import { getApiAuthentication } from '@/lib/api-auth';
import { getMcpToken, mcpInitialize, mcpRequest } from '@/lib/mcp-client';

/**
 * POST /api/mcp/tool
 * Proxies MCP tool calls from the MCP UI iframe to Membrane's MCP endpoint.
 * Body: { name: string, arguments: Record<string, unknown> }
 */
export async function POST(request: NextRequest) {
  try {
    const apiAuth = await getApiAuthentication(request);
    if (!apiAuth) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const body = await request.json();
    const { name, arguments: args } = body;

    if (!name) {
      return NextResponse.json({ error: 'Missing tool name' }, { status: 400 });
    }

    const token = await getMcpToken(apiAuth.customerId, apiAuth.customerName);
    await mcpInitialize(token);

    const result = await mcpRequest(token, 'tools/call', { name, arguments: args || {} });

    if (result?.error) {
      return NextResponse.json({
        content: [{ type: 'text', text: result.error.message || 'Tool call failed' }],
        isError: true,
      });
    }

    return NextResponse.json(result?.result || { content: [] });
  } catch (error) {
    console.error('[MCP Tool] Error:', error);
    return NextResponse.json(
      {
        content: [{ type: 'text', text: error instanceof Error ? error.message : 'Tool call failed' }],
        isError: true,
      },
      { status: 500 },
    );
  }
}
