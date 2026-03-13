'use client';

import { useRouter } from 'next/navigation';
import { useState, useEffect, useCallback } from 'react';
import { useSession } from '@/lib/auth-client';
import { getAgentHeaders } from '@/lib/agent-api';
import { Button } from '@/components/ui/button';
import { ArrowRight, MessageSquare } from 'lucide-react';
import { AgentSessionsDropdown } from '@/components/agent-sessions-dropdown';
import { PageHeaderActions } from '@/components/page-header-context';
import { ThinkingIndicator } from '@/components/thinking-indicator';

interface Session {
  id: string;
  title?: string;
  time?: {
    created: number;
    updated: number;
  };
}

export default function AgentPage() {
  const router = useRouter();
  const { data: session } = useSession();
  const [input, setInput] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);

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
      <PageHeaderActions>
        <AgentSessionsDropdown onNewChat={() => createSessionAndNavigate()} isCreating={isCreating} />
      </PageHeaderActions>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto -mx-4 px-4">
        <div className="max-w-3xl mx-auto px-6 py-12">
          {/* Logo/Icon - Membrane Agent */}
          <div className="flex justify-center mb-6">
            <img src="/membrane-logo.png" alt="Membrane" className="w-16 h-16" />
          </div>

          {/* Welcome Text */}
          <div className="text-center mb-8">
            <h1 className="text-2xl font-semibold text-foreground mb-2">Welcome to the Self-integrating AI Agent</h1>
            <p className="text-muted-foreground">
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

          {/* Example Cards - Hints */}
          <div className="mb-8">
            <h2 className="text-sm font-medium text-muted-foreground mb-3">Try asking</h2>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => handleExampleClick('List my Linear tasks that are in progress')}
                disabled={isCreating}
                className="p-4 text-left border border-border rounded-lg hover:bg-accent transition-colors disabled:opacity-50 cursor-pointer"
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-blue-500">●</span>
                  <span className="font-medium text-foreground">List my Linear tasks</span>
                </div>
                <div className="text-sm text-muted-foreground">See your in-progress work</div>
              </button>

              <div
                className="p-4 text-left border border-border rounded-lg opacity-50 cursor-default"
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-purple-500">■</span>
                  <span className="font-medium text-foreground">Summarize Calendar</span>
                </div>
                <div className="text-sm text-muted-foreground">Get your schedule overview</div>
              </div>

              <div
                className="p-4 text-left border border-border rounded-lg opacity-50 cursor-default"
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-orange-500">■</span>
                  <span className="font-medium text-foreground">Search HubSpot</span>
                </div>
                <div className="text-sm text-muted-foreground">Find contacts and companies</div>
              </div>

              <div
                className="p-4 text-left border border-border rounded-lg opacity-50 cursor-default"
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-green-500">■</span>
                  <span className="text-pink-500">■</span>
                  <span className="font-medium text-foreground">Sync Slack to Notion</span>
                </div>
                <div className="text-sm text-muted-foreground">Connect your apps together</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Input Section */}
      <div className="p-4">
        <div className="max-w-3xl mx-auto">
          {isCreating ? (
            <div className="flex justify-center">
              <ThinkingIndicator />
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <div className="flex gap-3 items-center">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask me to help with your tasks and integrations..."
                  className="flex-1 px-4 py-3 bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary text-foreground placeholder:text-muted-foreground"
                />
                <Button type="submit" disabled={!input.trim()} size="icon" className="h-12 w-12 rounded-full">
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
