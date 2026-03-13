/**
 * Membrane Agent API Helper
 *
 * Provides functions to fetch Membrane Agent session data.
 * Uses long polling on session status endpoint to detect state changes.
 */

export interface MembraneAgentMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  parts?: any[];
}

export interface MembraneAgentSessionStatus {
  status: 'idle' | 'busy';
}

export interface MembraneAgentMessagesResponse {
  messages: MembraneAgentMessage[];
}

interface LongPollOptions {
  wait?: number;
  timeout?: number;
}

// Cache the token to avoid fetching it on every poll
let cachedToken: { token: string; apiUri: string; expiresAt: number } | null = null;

async function getMembraneConfig(): Promise<{ token: string; apiUri: string }> {
  // Return cached token if still valid (with 5 minute buffer)
  if (cachedToken && cachedToken.expiresAt > Date.now() + 5 * 60 * 1000) {
    return { token: cachedToken.token, apiUri: cachedToken.apiUri };
  }

  const response = await fetch('/api/membrane-config', {
    headers: {
      'Content-Type': 'application/json',
    },
  });
  if (!response.ok) {
    throw new Error(`Failed to get Membrane config: ${response.status}`);
  }

  const config = await response.json();

  // Cache for 23 hours (token is valid for 24 hours)
  cachedToken = {
    token: config.token,
    apiUri: config.apiUri,
    expiresAt: Date.now() + 23 * 60 * 60 * 1000,
  };

  return { token: config.token, apiUri: config.apiUri };
}

export async function fetchMembraneAgentStatus(
  sessionId: string,
  options?: LongPollOptions,
): Promise<MembraneAgentSessionStatus> {
  const { token, apiUri } = await getMembraneConfig();

  const url = new URL(`${apiUri}/agent/sessions/${sessionId}`);
  if (options?.wait !== undefined) {
    url.searchParams.set('wait', String(options.wait));
  }
  if (options?.timeout !== undefined) {
    url.searchParams.set('timeout', String(options.timeout));
  }

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch Membrane Agent status: ${response.status}`);
  }

  const data = await response.json();

  return {
    status: data.state === 'idle' ? 'idle' : 'busy',
  };
}

export async function fetchMembraneAgentMessages(sessionId: string): Promise<MembraneAgentMessagesResponse> {
  const { token, apiUri } = await getMembraneConfig();

  const url = new URL(`${apiUri}/agent/sessions/${sessionId}/messages`);

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to fetch Membrane Agent messages: ${response.status} - ${errorText}`);
  }

  const data = await response.json();

  const items = Array.isArray(data) ? data : data.items || [];

  const messages: MembraneAgentMessage[] = items.map((msg: any) => {
    const textParts = msg.parts?.filter((p: any) => p.type === 'text') || [];
    const content = textParts.map((p: any) => p.text).join('');

    return {
      id: msg.info?.id || msg.id,
      role: msg.info?.role || msg.role,
      content,
      parts: msg.parts,
    };
  });

  return { messages };
}

export async function createMembraneAgentSession(initialMessage?: string): Promise<string> {
  const { token, apiUri } = await getMembraneConfig();

  const url = new URL(`${apiUri}/agent/sessions`);

  const body: any = {};
  if (initialMessage) {
    body.prompt = initialMessage;
  }

  const response = await fetch(url.toString(), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(`Failed to create Membrane Agent session: ${response.status}`);
  }

  const data = await response.json();

  return data.id || data.sessionId;
}

export function clearMembraneTokenCache(): void {
  cachedToken = null;
}
