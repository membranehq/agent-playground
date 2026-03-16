'use client';

import { ToolExecution } from './tool-execution';
import { ConnectionRequest } from './connection-request';
import { MembraneConnectionRequest } from './membrane-connection-request';
import { McpUiFrame } from './mcp-ui-frame';
import { Reasoning, ReasoningTrigger, ReasoningContent } from './ai-elements/reasoning';

interface MessagePartProps {
  part: any;
  onConnectionComplete?: (integrationKey: string, connectionId: string) => void;
  onShowMembraneDetails?: (sessionId: string) => void;
}

/**
 * Extract the Membrane Agent session ID from the tool part.
 */
function extractSessionId(part: any): string | null {
  // Try input.params.id (used by membrane_sendAgentSessionMessage)
  if (part.state?.input?.params?.id) {
    return part.state.input.params.id;
  }

  // Try output (used by membrane_create-agent-session after completion)
  if (part.state?.output) {
    try {
      const output = typeof part.state.output === 'string' ? JSON.parse(part.state.output) : part.state.output;
      if (output.sessionId) return output.sessionId;
      if (output.id) return output.id;
    } catch {
      if (typeof part.state.output === 'string') {
        const match = part.state.output.match(/ID:\s*([a-f0-9]{24})/i) ||
                      part.state.output.match(/(ses_[a-zA-Z0-9]+)/);
        if (match) return match[1];
      }
    }
  }

  return null;
}

export function MessagePart({ part, onConnectionComplete, onShowMembraneDetails }: MessagePartProps) {
  // Handle different part types
  switch (part.type) {
    case 'text':
      // Text is rendered separately in ChatMessage
      return null;

    case 'step-start':
    case 'step-finish':
      // Ignore step markers
      return null;

    case 'tool':
      // Special handling for Membrane Agent sessions (create or send message)
      if (
        part.tool === 'membrane_create-agent-session' || part.tool === 'membrane_createAgentSession' ||
        part.tool === 'membrane_send-agent-message' || part.tool === 'membrane_sendAgentSessionMessage'
      ) {
        const sessionId = extractSessionId(part);
        if (sessionId) {
          return (
            <McpUiFrame
              resourceUri="ui://self-integration/agent-session"
              toolResult={{
                content: [{ type: 'text', text: JSON.stringify({ sessionId }) }],
                structuredContent: { sessionId },
              }}
            />
          );
        }
        // Still waiting for session ID
        return (
          <div className="border border-border rounded-xl p-4 flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Starting Membrane Agent...</span>
          </div>
        );
      }

      // Hide membrane get-agent-session polling calls - they spam the chat while session is running
      if (part.tool === 'membrane_get-agent-session' || part.tool === 'membrane_getAgentSession') {
        return null;
      }

      // Special handling for Membrane connection requests
      if (part.tool === 'membrane_request-connection' && part.state?.output) {
        try {
          const output = JSON.parse(part.state.output);
          if (output.requestId) {
            return (
              <McpUiFrame
                resourceUri="ui://self-integration/connect"
                toolResult={{
                  content: [{ type: 'text', text: JSON.stringify(output) }],
                  structuredContent: output,
                }}
              />
            );
          }
        } catch {}
      }

      // Render connect button when ensure-connection or get-connection returns CLIENT_ACTION_REQUIRED
      if (
        (part.tool === 'membrane_ensure-connection' || part.tool === 'membrane_get-connection' || part.tool === 'membrane_create-connection') &&
        part.state?.output
      ) {
        try {
          const output = typeof part.state.output === 'string' ? JSON.parse(part.state.output) : part.state.output;
          if (output.state === 'CLIENT_ACTION_REQUIRED' && output.clientAction?.uiUrl && !output.archived) {
            return (
              <MembraneConnectionRequest
                appName={output.name || 'External App'}
                connectUrl={output.clientAction.uiUrl}
                requestId={output.id}
                status="pending"
                onConnectionComplete={(connectionId) => {
                  onConnectionComplete?.(output.name || 'External App', connectionId);
                }}
              />
            );
          }
        } catch {}
      }

      // Hide check-connection-result polling calls — they spam the chat
      if (part.tool === 'membrane_check-connection-result') {
        return null;
      }

      // Legacy: Integration.app connection requests
      if (part.tool === 'request-test-connection' && part.state?.input) {
        return (
          <ConnectionRequest
            integrationKey={part.state.input.integrationSelector}
            onConnect={(connectionId) => {
              onConnectionComplete?.(part.state.input.integrationSelector, connectionId);
            }}
          />
        );
      }
      // Regular tool execution
      return <ToolExecution part={part} />;

    case 'reasoning':
      return (
        <Reasoning defaultOpen={false}>
          <ReasoningTrigger />
          <ReasoningContent>{part.text || ''}</ReasoningContent>
        </Reasoning>
      );

    case 'file':
      return (
        <div className="border border-border rounded-lg p-3 bg-muted/50">
          <div className="text-sm font-medium mb-1">📎 {part.filename || 'File'}</div>
          {part.url && (
            <a
              href={part.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-primary hover:underline"
            >
              View file
            </a>
          )}
        </div>
      );

    case 'agent':
      return (
        <div className="border border-border rounded-lg p-3 bg-muted/50">
          <div className="text-sm font-medium">🤖 Agent: {part.name}</div>
        </div>
      );

    // Unknown part types - show debug info
    default:
      return (
        <details className="border border-border rounded-lg p-3 bg-muted/50">
          <summary className="text-xs font-medium cursor-pointer">Unknown part type: {part.type}</summary>
          <pre className="text-xs mt-2 overflow-auto">{JSON.stringify(part, null, 2)}</pre>
        </details>
      );
  }
}
