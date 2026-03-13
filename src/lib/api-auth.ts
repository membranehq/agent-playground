import { NextRequest } from 'next/server';
import { auth } from './auth';

export interface ApiAuthentication {
  customerId: string;
  customerName: string | null;
}

/**
 * Extract authentication from Better Auth session.
 * Returns null if session is missing.
 */
export async function getApiAuthentication(request: NextRequest): Promise<ApiAuthentication | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return null;
  }

  return {
    customerId: session.user.id,
    customerName: session.user.name || session.user.email,
  };
}
