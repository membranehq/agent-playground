'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { useSession } from '@/lib/auth-client';
import { getAgentHeaders } from '@/lib/agent-api';
import { Button } from '@/components/ui/button';
import { ArrowRight, MessageSquare } from 'lucide-react';
import { AgentSessionsDropdown } from '@/components/agent-sessions-dropdown';
import { ThinkingIndicator } from '@/components/thinking-indicator';
import { MembraneLogo } from '@/components/membrane-logo';

interface Session {
  id: string;
  title?: string;
  time?: {
    created: number;
    updated: number;
  };
}

export default function AgentPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center h-full">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    }>
      <AgentPageContent />
    </Suspense>
  );
}

function AgentPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const [input, setInput] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);
  const autoTriggeredRef = useRef(false);

  const loadSessions = useCallback(async () => {
    if (!session?.user) return;

    setIsLoadingSessions(true);
    try {
      const response = await fetch('/api/sessions', {
        headers: getAgentHeaders(),
      });

      if (response.ok) {
        const data = await response.json();
        setSessions(data.sessions || []);
      }
    } catch (error) {
      console.error('Error loading sessions:', error);
    } finally {
      setIsLoadingSessions(false);
    }
  }, [session?.user]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffDays === 0) {
      return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    }
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };

  const createSessionAndNavigate = async (initialMessage?: string) => {
    if (isCreating || !session?.user) return;

    setIsCreating(true);
    try {
      const response = await fetch('/api/sessions', {
        method: 'POST',
        headers: getAgentHeaders(),
      });

      if (response.ok) {
        const data = await response.json();
        // Navigate to the new session - keep isCreating true until navigation completes
        if (initialMessage) {
          router.push(`/agent/sessions/${data.sessionId}?message=${encodeURIComponent(initialMessage)}`);
        } else {
          router.push(`/agent/sessions/${data.sessionId}`);
        }
        // Don't reset isCreating here - the page will unmount during navigation
      } else {
        // Only reset on error
        setIsCreating(false);
      }
    } catch (error) {
      console.error('Error creating session:', error);
      setIsCreating(false);
    }
  };

  // Auto-create session from ?message= query param (e.g. from website hero chatbox)
  useEffect(() => {
    const message = searchParams.get('message');
    if (message && session?.user && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      createSessionAndNavigate(message);
    }
  }, [searchParams, session?.user]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (input.trim()) {
      createSessionAndNavigate(input);
    }
  };

  const handleExampleClick = (message: string) => {
    createSessionAndNavigate(message);
  };

  if (!session?.user) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header Bar */}
      <div className="flex items-center justify-between px-2 sm:px-4 py-2 border-b border-border shrink-0">
        <Button variant="outline" size="sm" asChild>
          <a href="https://getmembrane.com/" target="_blank" rel="noopener noreferrer">
            <MembraneLogo className="w-4 h-4" />
            <span className="hidden sm:inline">Add Membrane to your agent</span>
            <span className="sm:hidden">Get Membrane</span>
          </a>
        </Button>
        <AgentSessionsDropdown onNewChat={() => createSessionAndNavigate()} isCreating={isCreating} />
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto -mx-4 px-4">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
          {/* Logo/Icon - Membrane Agent */}
          <div className="flex justify-center mb-6">
            <img src="/membrane-logo.png" alt="Membrane" className="w-16 h-16" />
          </div>

          {/* Welcome Text */}
          <div className="text-center mb-8">
            <h1 className="text-xl sm:text-2xl font-semibold text-foreground mb-2">Welcome to the Self-integrating AI Agent</h1>
            <p className="text-sm sm:text-base text-muted-foreground">
              I build integrations on the fly. Tell me how I can help you automate tasks across your apps and services.
            </p>
          </div>

          {/* Recent Sessions */}
          {sessions.length > 0 && (
            <div className="mb-8">
              <h2 className="text-sm font-medium text-muted-foreground mb-3">Recent Conversations</h2>
              <div className="space-y-2">
                {sessions.slice(0, 5).map((session) => (
                  <button
                    key={session.id}
                    onClick={() => router.push(`/agent/sessions/${session.id}`)}
                    className="w-full flex items-center gap-3 p-3 text-left border border-border rounded-lg hover:bg-accent transition-colors"
                  >
                    <MessageSquare className="w-4 h-4 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">
                        {session.title || `Session ${session.id.slice(0, 8)}...`}
                      </div>
                    </div>
                    {session.time?.updated && (
                      <div className="text-xs text-muted-foreground shrink-0">{formatDate(session.time.updated)}</div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

        </div>
      </div>

      {/* Bottom Input Section */}
      <div className="px-2 sm:px-4 py-4">
        <div className="max-w-3xl mx-auto">
          {isCreating ? (
            <div className="flex justify-center">
              <ThinkingIndicator />
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <div className="flex gap-2 sm:gap-3 items-center">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask me to help with your tasks and integrations..."
                  className="flex-1 min-w-0 px-3 sm:px-4 py-3 bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary text-foreground placeholder:text-muted-foreground text-sm sm:text-base"
                />
                <Button type="submit" disabled={!input.trim()} size="icon" className="h-10 w-10 sm:h-12 sm:w-12 shrink-0 rounded-full">
                  <ArrowRight className="w-5 h-5" />
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
