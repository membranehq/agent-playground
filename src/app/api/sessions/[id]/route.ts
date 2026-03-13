import { NextRequest, NextResponse } from 'next/server';
import { getApiAuthentication } from '@/lib/api-auth';
import { opencodeService } from '@/lib/opencode-service';

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const apiAuth = await getApiAuthentication(request);

    if (!apiAuth) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { id: sessionId } = await params;

    await opencodeService.deleteSession(apiAuth.customerId, sessionId);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Delete Session API] Error deleting session:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to delete session' },
      { status: 500 },
    );
  }
}
