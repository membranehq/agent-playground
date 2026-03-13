import { NextRequest, NextResponse } from 'next/server';
import { getApiAuthentication } from '@/lib/api-auth';
import { generateIntegrationToken, IntegrationTokenError } from '@/lib/integration-token';

export async function GET(request: NextRequest) {
  try {
    const apiAuth = await getApiAuthentication(request);
    if (!apiAuth) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const token = await generateIntegrationToken(apiAuth.customerId, apiAuth.customerName);
    return NextResponse.json({ token });
  } catch (error) {
    console.error('Error generating token:', error);
    if (error instanceof IntegrationTokenError) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ error: 'Failed to generate token' }, { status: 500 });
  }
}
