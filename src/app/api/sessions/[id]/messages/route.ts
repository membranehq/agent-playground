import { NextRequest, NextResponse } from 'next/server';
import { getApiAuthentication } from '@/lib/api-auth';
import { opencodeService } from '@/lib/opencode-service';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: sessionId } = await params;

  try {
    const apiAuth = await getApiAuthentication(request);

    if (!apiAuth) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const response = await opencodeService.getMessages(apiAuth.customerId, sessionId);

    if (response.error) {
      return NextResponse.json({ error: 'Failed to fetch messages', details: response.error }, { status: 500 });
    }

    if (!response.data) {
      return NextResponse.json({ messages: [] });
    }

    const messages = response.data.map((msg: any) => {
      const textParts = msg.parts.filter((part: any) => part.type === 'text');
      const content = textParts.map((part: any) => part.text).join('');

      return {
        id: msg.info.id,
        role: msg.info.role,
        content,
        parts: msg.parts,
      };
    });

    return NextResponse.json({ messages });
  } catch (error) {
    console.error('[Messages API] Error fetching messages:', error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Internal server error',
      },
      { status: 500 },
    );
  }
}
