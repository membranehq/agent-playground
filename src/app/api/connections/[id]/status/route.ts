import { NextRequest, NextResponse } from 'next/server';
import { getApiAuthentication } from '@/lib/api-auth';
import { getMcpToken, mcpInitialize, mcpRequest } from '@/lib/mcp-client';

/**
 * GET /api/connections/:id/status
 * Checks the status of a Membrane connection by calling get-connection via MCP.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const apiAuth = await getApiAuthentication(request);
    if (!apiAuth) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { id: connectionId } = await params;

    const token = await getMcpToken(apiAuth.customerId, apiAuth.customerName);
    await mcpInitialize(token);

    const result = await mcpRequest(token, 'tools/call', {
      name: 'get-connection',
      arguments: { id: connectionId },
    });

    if (result?.error) {
      return NextResponse.json({ state: 'unknown', error: result.error.message }, { status: 500 });
    }

    // Extract connection state from the MCP result
    const content = result?.result?.content;
    if (content && Array.isArray(content)) {
      const textContent = content.find((c: any) => c.type === 'text');
      if (textContent?.text) {
        try {
          const connection = JSON.parse(textContent.text);
          return NextResponse.json({ state: connection.state || 'unknown', id: connection.id });
        } catch {}
      }
    }

    return NextResponse.json({ state: 'unknown' });
  } catch (error) {
    console.error('[Connection Status] Error:', error);
    return NextResponse.json(
      { state: 'unknown', error: error instanceof Error ? error.message : 'Failed to check connection' },
      { status: 500 },
    );
  }
}
