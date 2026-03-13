import { NextRequest, NextResponse } from 'next/server';
import { getApiAuthentication } from '@/lib/api-auth';
import { generateIntegrationToken } from '@/lib/integration-token';

export async function POST(request: NextRequest) {
  try {
    const apiAuth = await getApiAuthentication(request);

    if (!apiAuth) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const initialMessage = body.message as string | undefined;

    const apiUri = process.env.NEXT_PUBLIC_INTEGRATION_APP_API_URL || 'https://api.integration.app';
    const token = await generateIntegrationToken(apiAuth.customerId, apiAuth.customerName);

    const url = new URL(`${apiUri}/agent/sessions`);

    const requestBody: any = {};
    if (initialMessage) {
      requestBody.prompt = initialMessage;
    }

    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to create Membrane Agent session: ${response.status} ${errorText}`);
    }

    const data = await response.json();
    const sessionId = data.id || data.sessionId;

    return NextResponse.json({ sessionId });
  } catch (error) {
    console.error('[Membrane Sessions API] Error creating session:', error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Failed to create Membrane agent session',
      },
      { status: 500 },
    );
  }
}
