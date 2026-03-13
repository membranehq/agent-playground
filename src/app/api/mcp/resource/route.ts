import { NextRequest, NextResponse } from 'next/server';
import { getApiAuthentication } from '@/lib/api-auth';
import { getMcpToken, mcpInitialize, mcpRequest } from '@/lib/mcp-client';

/**
 * GET /api/mcp/resource?uri=ui://self-integration/agent-session
 * Fetches MCP UI resource HTML from Membrane's MCP endpoint.
 */
export async function GET(request: NextRequest) {
  try {
    const apiAuth = await getApiAuthentication(request);
    if (!apiAuth) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const uri = request.nextUrl.searchParams.get('uri');
    if (!uri) {
      return NextResponse.json({ error: 'Missing uri parameter' }, { status: 400 });
    }

    const token = await getMcpToken(apiAuth.customerId, apiAuth.customerName);
    await mcpInitialize(token);

    const result = await mcpRequest(token, 'resources/read', { uri });

    if (result?.error) {
      return NextResponse.json({ error: result.error.message || 'MCP error' }, { status: 500 });
    }

    const contents = result?.result?.contents;
    if (!contents?.length) {
      return NextResponse.json({ error: 'No resource content returned' }, { status: 404 });
    }

    const html = contents[0].text;
    return NextResponse.json({ html });
  } catch (error) {
    console.error('[MCP Resource] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch MCP resource' },
      { status: 500 },
    );
  }
}
