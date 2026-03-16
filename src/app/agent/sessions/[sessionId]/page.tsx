'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useSession } from '@/lib/auth-client';
import { getAgentHeaders } from '@/lib/agent-api';
import { Loader } from '@/components/ai-elements/loader';
import { Button } from '@/components/ui/button';
import { Square, ArrowRight, Home } from 'lucide-react';
import { AgentSessionsDropdown } from '@/components/agent-sessions-dropdown';
import { MembraneLogo } from '@/components/membrane-logo';
import { ChatMessage } from '@/components/chat-message';
import { ResizablePanelLayout } from '@/components/resizable-panel-layout';
import { MembraneAgentSidebar } from '@/components/membrane-agent-sidebar';
import { Conversation, ConversationContent, ConversationScrollButton } from '@/components/ai-elements/conversation';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  parts?: any[];
}

// Helper to extract error message from various error formats
function getErrorMessage(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const err = error as Record<string, unknown>;
    if (err.error && typeof err.error === 'object') {
      const nestedErr = err.error as Record<string, unknown>;
      if (nestedErr.data && typeof nestedErr.data === 'object') {
        const data = nestedErr.data as Record<string, unknown>;
        if (typeof data.message === 'string') return data.message;
      }
      if (typeof nestedErr.message === 'string') return nestedErr.message;
    }
    if (typeof err.message === 'string') return err.message;
    if (typeof err.error === 'string') return err.error;
  }
  return 'An unknown error occurred';
}

export default function SessionPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = params?.sessionId as string;
  const initialMessage = searchParams?.get('message');

  const { data: authSession } = useSession();

  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [membraneSessionId, setMembraneSessionId] = useState<string | null>(null);

  const eventSourceRef = useRef<EventSource | null>(null);
  const initialMessageSentForRef = useRef<string | null>(null);
  const messagesMapRef = useRef(new Map<string, { info: any; parts: Map<string, any> }>());

  // Reset membrane sidebar when session changes
  useEffect(() => {
    setMembraneSessionId(null);
    messagesMapRef.current.clear();
    setMessages([]);
    setError(null);
  }, [sessionId]);

  // Convert messages map to array
  const updateMessagesFromMap = () => {
    const messagesList: Message[] = [];
    messagesMapRef.current.forEach((msg) => {
      const textParts = Array.from(msg.parts.values()).filter((part: any) => part.type === 'text');
      const content = textParts.map((part: any) => part.text).join('');
      const parts = Array.from(msg.parts.values());

      messagesList.push({
        id: msg.info.id,
        role: msg.info.role,
        content,
        parts,
      });
    });

    messagesList.sort((a, b) => a.id.localeCompare(b.id));
    setMessages(messagesList);
  };

  // Handle SSE events
  const handleEvent = (event: any) => {
    if (!event || !event.type) return;

    if (event.type === 'message.updated') {
      const info = event.properties.info;

      // Remove optimistic user message when the real one arrives
      if (info.role === 'user') {
        messagesMapRef.current.delete('optimistic-user');
      }

      if (!messagesMapRef.current.has(info.id)) {
        messagesMapRef.current.set(info.id, {
          info,
          parts: new Map(),
        });
      } else {
        const existing = messagesMapRef.current.get(info.id)!;
        existing.info = info;
      }

      updateMessagesFromMap();
    }

    if (event.type === 'message.part.updated') {
      const { part } = event.properties;

      if (!messagesMapRef.current.has(part.messageID)) {
        messagesMapRef.current.set(part.messageID, {
          info: { id: part.messageID, role: 'assistant' },
          parts: new Map(),
        });
      }

      const message = messagesMapRef.current.get(part.messageID)!;
      message.parts.set(part.id, part);

      updateMessagesFromMap();
    }

    if (event.type === 'session.idle') {
      setIsLoading(false);
    }
  };

  // Connect to SSE stream
  useEffect(() => {
    if (!authSession?.user) return;

    const streamUrl = `/api/sessions/${sessionId}/stream`;
    const eventSource = new EventSource(streamUrl);
    eventSourceRef.current = eventSource;

    // Fetch messages directly (avoids stale closure issues)
    const fetchMessages = async () => {
      try {
        const response = await fetch(`/api/sessions/${sessionId}/messages`, {
          headers: getAgentHeaders(),
        });
        if (response.ok) {
          const data = await response.json();
          const realMessages = data.messages || [];
          if (realMessages.some((msg: any) => msg.role === 'user')) {
            messagesMapRef.current.delete('optimistic-user');
          }
          for (const key of messagesMapRef.current.keys()) {
            if (key !== 'optimistic-user') messagesMapRef.current.delete(key);
          }
          realMessages.forEach((msg: any) => {
            const partsMap = new Map();
            (msg.parts || []).forEach((part: any) => partsMap.set(part.id, part));
            messagesMapRef.current.set(msg.id, { info: { id: msg.id, role: msg.role }, parts: partsMap });
          });
          updateMessagesFromMap();
        }
      } catch {}
    };

    eventSource.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);

        if (data.type === 'connected') {
          // SSE connected — catch up on missed messages
          fetchMessages();
        } else if (data.type === 'event') {
          handleEvent(data.event);
        } else if (data.type === 'idle') {
          fetchMessages();
          setIsLoading(false);
        } else if (data.type === 'error') {
          setError(getErrorMessage(data.error));
          setIsLoading(false);
        }
      } catch (err) {
        console.error('Error parsing SSE message:', err);
      }
    };

    eventSource.onerror = () => {
      // EventSource auto-reconnects by default; only close if readyState is CLOSED
      if (eventSource.readyState === EventSource.CLOSED) {
        eventSource.close();
        eventSourceRef.current = null;
      }
    };

    return () => {
      eventSource.close();
      eventSourceRef.current = null;
    };
  }, [sessionId, authSession?.user]);

  // Fetch messages from API and update the messages map
  const refreshMessages = async () => {
    try {
      const response = await fetch(`/api/sessions/${sessionId}/messages`, {
        headers: getAgentHeaders(),
      });

      if (response.ok) {
        const data = await response.json();
        const realMessages = data.messages || [];
        const hasRealUserMsg = realMessages.some((msg: any) => msg.role === 'user');

        // Clear non-optimistic entries
        for (const key of messagesMapRef.current.keys()) {
          if (key !== 'optimistic-user') {
            messagesMapRef.current.delete(key);
          }
        }
        // If real user messages loaded, remove the optimistic one
        if (hasRealUserMsg) {
          messagesMapRef.current.delete('optimistic-user');
        }
        realMessages.forEach((msg: any) => {
          const partsMap = new Map();
          (msg.parts || []).forEach((part: any) => {
            partsMap.set(part.id, part);
          });

          messagesMapRef.current.set(msg.id, {
            info: { id: msg.id, role: msg.role },
            parts: partsMap,
          });
        });

        updateMessagesFromMap();
      }
    } catch (err) {
      console.error('Error loading messages:', err);
    }
  };

  // Poll for messages while loading, in case SSE events aren't delivered
  useEffect(() => {
    if (!isLoading) return;

    const interval = setInterval(async () => {
      await refreshMessages();
      // Check if session completed — last message is assistant with text content
      const msgs = Array.from(messagesMapRef.current.values());
      if (msgs.length > 0) {
        const sorted = msgs.sort((a, b) => a.info.id.localeCompare(b.info.id));
        const last = sorted[sorted.length - 1];
        const hasText = Array.from(last.parts.values()).some((p: any) => p.type === 'text' && p.text);
        if (last.info.role === 'assistant' && hasText) {
          setIsLoading(false);
        }
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [isLoading, sessionId]);

  // Load historical messages on mount
  useEffect(() => {
    if (!authSession?.user) return;

    setIsLoadingSession(true);
    refreshMessages().finally(() => setIsLoadingSession(false));
  }, [sessionId, authSession?.user]);

  // Send message
  const sendMessage = async (content: string) => {
    if (!content.trim() || !authSession?.user) return;

    // Optimistically add user message to UI (use single key so it's always replaceable)
    messagesMapRef.current.set('optimistic-user', {
      info: { id: 'optimistic-user', role: 'user' },
      parts: new Map([['text-0', { id: 'text-0', type: 'text', text: content }]]),
    });
    updateMessagesFromMap();

    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: getAgentHeaders(),
        body: JSON.stringify({ message: content, sessionId }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to send message');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message');
      setIsLoading(false);
    }
  };

  // Send initial message if provided — don't wait for session loading
  useEffect(() => {
    if (initialMessage && initialMessageSentForRef.current !== sessionId) {
      initialMessageSentForRef.current = sessionId;
      // Remove the query param to prevent re-sending on re-renders
      const url = new URL(window.location.href);
      url.searchParams.delete('message');
      window.history.replaceState({}, '', url.pathname);
      sendMessage(initialMessage);
    }
  }, [initialMessage, sessionId]);

  // Handle form submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (input.trim()) {
      const message = input;
      setInput('');
      await sendMessage(message);
    }
  };

  // Interrupt session
  const handleInterrupt = async () => {
    if (!authSession?.user) return;

    try {
      await fetch(`/api/sessions/${sessionId}/interrupt`, {
        method: 'POST',
        headers: getAgentHeaders(),
      });
      setIsLoading(false);
    } catch (err) {
      console.error('Error interrupting session:', err);
    }
  };

  // Handle connection completion
  const handleConnectionComplete = async (integrationKey: string, connectionId: string) => {
    const message = `Connection to ${integrationKey} created successfully with ID: ${connectionId}. You can now proceed with testing.`;
    await sendMessage(message);
  };

  // Handle showing Membrane Agent details
  const handleShowMembraneDetails = (membraneAgentSessionId: string) => {
    setMembraneSessionId(membraneAgentSessionId);
  };

  // Create new session
  const createNewSession = async () => {
    if (!authSession?.user) return;
    try {
      const response = await fetch('/api/sessions', {
        method: 'POST',
        headers: getAgentHeaders(),
      });

      if (response.ok) {
        const data = await response.json();
        router.push(`/agent/sessions/${data.sessionId}`);
      }
    } catch (error) {
      console.error('Error creating session:', error);
    }
  };

  if (!authSession?.user) {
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
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => router.push('/agent')}>
            <Home className="w-4 h-4 sm:mr-2" />
            <span className="hidden sm:inline">Home</span>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <a href="https://getmembrane.com/" target="_blank" rel="noopener noreferrer">
              <MembraneLogo className="w-4 h-4" />
              <span className="hidden sm:inline">Add Membrane to your agent</span>
              <span className="sm:hidden">Get Membrane</span>
            </a>
          </Button>
        </div>
        <AgentSessionsDropdown onNewChat={createNewSession} isCreating={false} />
      </div>

      <ResizablePanelLayout
        sidebar={
          membraneSessionId ? (
            <MembraneAgentSidebar sessionId={membraneSessionId} onClose={() => setMembraneSessionId(null)} />
          ) : null
        }
      >
        <div className="flex flex-col h-full">
          {/* Messages Area */}
          {isLoadingSession ? (
            <div className="flex-1 flex items-center justify-center h-full">
              <div className="text-center">
                <Loader size={24} className="text-muted-foreground mx-auto mb-4" />
                <p className="text-muted-foreground">Loading session...</p>
              </div>
            </div>
          ) : messages.length === 0 && !isLoading ? (
            <div className="flex-1 flex items-center justify-center text-center">
              <p className="text-muted-foreground">Send a message to start the conversation</p>
            </div>
          ) : (
            <Conversation className="flex-1">
              <ConversationContent className="max-w-3xl mx-auto px-2 sm:px-4 py-6">
                {messages.map((message) => (
                  <ChatMessage
                    key={message.id}
                    role={message.role}
                    content={message.content}
                    parts={message.parts}
                    onConnectionComplete={handleConnectionComplete}
                    onShowMembraneDetails={handleShowMembraneDetails}
                  />
                ))}
                {isLoading && (
                  <div className="flex justify-start">
                    <div className="bg-muted rounded-lg px-4 py-3">
                      <Loader size={20} className="text-muted-foreground" />
                    </div>
                  </div>
                )}
              </ConversationContent>
              <ConversationScrollButton />
            </Conversation>
          )}

          {/* Error Display */}
          {error && (
            <div className="max-w-3xl mx-auto px-4 py-2">
              <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-3">
                <p className="text-sm text-destructive">Error: {error}</p>
              </div>
            </div>
          )}

          {/* Input Area */}
          <div className="px-2 sm:px-4 py-3 shrink-0">
            <form onSubmit={handleSubmit} className="max-w-3xl mx-auto">
              <div className="flex gap-2 sm:gap-3 items-center">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Type your message..."
                  disabled={isLoading}
                  className="flex-1 min-w-0 px-3 sm:px-4 py-3 bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary text-foreground placeholder:text-muted-foreground disabled:opacity-50"
                />
                {isLoading ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={handleInterrupt}
                    className="h-10 w-10 sm:h-12 sm:w-12 shrink-0 rounded-full border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground"
                  >
                    <Square className="w-4 h-4 fill-current" />
                  </Button>
                ) : (
                  <Button type="submit" disabled={!input.trim()} size="icon" className="h-10 w-10 sm:h-12 sm:w-12 shrink-0 rounded-full">
                    <ArrowRight className="w-5 h-5" />
                  </Button>
                )}
              </div>
            </form>
          </div>
        </div>
      </ResizablePanelLayout>
    </div>
  );
}
