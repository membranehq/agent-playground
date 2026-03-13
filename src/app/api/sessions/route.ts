import { NextRequest, NextResponse } from 'next/server';
import { getApiAuthentication } from '@/lib/api-auth';
import { opencodeService } from '@/lib/opencode-service';

export async function GET(request: NextRequest) {
  try {
    const apiAuth = await getApiAuthentication(request);

    if (!apiAuth) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const response = await opencodeService.listSessions(apiAuth.customerId);

    if (response.error) {
      return NextResponse.json({ error: 'Failed to list sessions', details: response.error }, { status: 500 });
    }

    if (!response.data) {
      return NextResponse.json({ sessions: [] });
    }

    const sessions = response.data.sort((a: any, b: any) => b.time.updated - a.time.updated);

    return NextResponse.json({ sessions });
  } catch (error) {
    console.error('[Sessions API] Error listing sessions:', error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Internal server error',
      },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const apiAuth = await getApiAuthentication(request);

    if (!apiAuth) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const sessionId = await opencodeService.createSession(apiAuth.customerId);

    return NextResponse.json({ sessionId });
  } catch (error) {
    console.error('[Sessions API] Error creating session:', error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Failed to create session',
      },
      { status: 500 },
    );
  }
}
