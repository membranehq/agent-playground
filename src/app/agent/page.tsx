'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useSession } from '@/lib/auth-client';
import { getAgentHeaders } from '@/lib/agent-api';

export default function AgentPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center h-full">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    }>
      <AgentRedirect />
    </Suspense>
  );
}

function AgentRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const triggeredRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session?.user || triggeredRef.current) return;
    triggeredRef.current = true;

    const message = searchParams.get('message');

    const createAndRedirect = async () => {
      try {
        const response = await fetch('/api/sessions', {
          method: 'POST',
          headers: getAgentHeaders(),
        });

        if (response.ok) {
          const data = await response.json();
          if (message) {
            router.replace(`/agent/sessions/${data.sessionId}?message=${encodeURIComponent(message)}`);
          } else {
            router.replace(`/agent/sessions/${data.sessionId}`);
          }
        } else {
          setError('Failed to create session');
        }
      } catch (err) {
        console.error('Error creating session:', err);
        setError('Failed to create session');
      }
    };

    createAndRedirect();
  }, [session?.user, searchParams, router]);

  if (error) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-destructive">{error}</p>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center h-full">
      <p className="text-muted-foreground">Creating new session...</p>
    </div>
  );
}
