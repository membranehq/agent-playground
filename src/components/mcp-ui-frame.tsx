'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';

interface McpUiFrameProps {
  /** MCP resource URI, e.g. "ui://self-integration/agent-session" */
  resourceUri: string;
  /** Tool result to send to the iframe after initialization (e.g. { sessionId: "..." }) */
  toolResult?: {
    content?: Array<{ type: string; text: string }>;
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
  };
  /** Called when the iframe app sends a ui/message to the host */
  onMessage?: (content: Array<{ type: string; text?: string }>) => void;
  /** Min height for the iframe */
  minHeight?: number;
  /** Max height before internal scrolling kicks in */
  maxHeight?: number;
}

const PROTOCOL_VERSION = '2026-01-26';

/**
 * Renders an MCP UI resource in a sandboxed iframe and implements the
 * host-side ext-apps protocol (JSON-RPC over postMessage).
 */
export function McpUiFrame({ resourceUri, toolResult, onMessage, minHeight = 80, maxHeight = 500 }: McpUiFrameProps) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [height, setHeight] = useState(minHeight);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const initializedRef = useRef(false);
  const toolResultSentRef = useRef(false);

  // Fetch the MCP resource HTML
  useEffect(() => {
    let cancelled = false;
    async function fetchResource() {
      try {
        const res = await fetch(`/api/mcp/resource?uri=${encodeURIComponent(resourceUri)}`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        const data = await res.json();
        if (!cancelled) setHtml(data.html);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load UI');
      }
    }
    fetchResource();
    return () => { cancelled = true; };
  }, [resourceUri]);

  // Send a JSON-RPC response to the iframe
  const sendResponse = useCallback((id: number | string, result: any) => {
    const iframe = iframeRef.current;
    if (!iframe?.contentWindow) return;
    iframe.contentWindow.postMessage(
      { jsonrpc: '2.0', id, result },
      '*',
    );
  }, []);

  // Send a JSON-RPC notification to the iframe
  const sendNotification = useCallback((method: string, params: any) => {
    const iframe = iframeRef.current;
    if (!iframe?.contentWindow) return;
    iframe.contentWindow.postMessage(
      { jsonrpc: '2.0', method, params },
      '*',
    );
  }, []);

  // Send tool result once initialized
  const maybeSendToolResult = useCallback(() => {
    if (!initializedRef.current || toolResultSentRef.current || !toolResult) return;
    toolResultSentRef.current = true;
    sendNotification('ui/notifications/tool-result', toolResult);
  }, [toolResult, sendNotification]);

  // Proxy a tool call to our MCP API
  const proxyToolCall = useCallback(async (id: number | string, params: any) => {
    try {
      const res = await fetch('/api/mcp/tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: params.name, arguments: params.arguments }),
      });
      const result = await res.json();
      sendResponse(id, result);
    } catch (err) {
      sendResponse(id, {
        content: [{ type: 'text', text: err instanceof Error ? err.message : 'Tool call failed' }],
        isError: true,
      });
    }
  }, [sendResponse]);

  // Handle postMessage from iframe
  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      const data = event.data;
      if (!data || typeof data !== 'object' || data.jsonrpc !== '2.0') return;

      const { method, id, params } = data;

      // JSON-RPC request (has id)
      if (id !== undefined && method) {
        switch (method) {
          case 'ui/initialize':
            sendResponse(id, {
              protocolVersion: PROTOCOL_VERSION,
              hostInfo: { name: 'agent-playground', version: '1.0.0' },
              hostCapabilities: {
                serverTools: {},
                message: { text: {} },
                updateModelContext: { text: {}, structuredContent: {} },
              },
              hostContext: {
                theme: 'light',
                displayMode: 'inline',
                availableDisplayModes: ['inline'],
              },
            });
            break;

          case 'tools/call':
            proxyToolCall(id, params);
            break;

          case 'ui/open-link':
            if (params?.url) {
              window.open(params.url, '_blank', 'noopener,noreferrer');
            }
            sendResponse(id, {});
            break;

          case 'ui/message':
            onMessage?.(params?.content || []);
            sendResponse(id, {});
            break;

          case 'ui/update-model-context':
            sendResponse(id, {});
            break;

          case 'ui/request-display-mode':
            sendResponse(id, { mode: 'inline' });
            break;

          case 'ui/resource-teardown':
            sendResponse(id, {});
            break;

          case 'ping':
            sendResponse(id, {});
            break;

          default:
            sendResponse(id, {});
            break;
        }
        return;
      }

      // JSON-RPC notification (no id)
      if (method) {
        switch (method) {
          case 'ui/notifications/initialized':
            initializedRef.current = true;
            maybeSendToolResult();
            break;

          case 'ui/notifications/size-changed':
            if (params?.height != null) {
              setHeight(Math.max(params.height, minHeight));
            }
            break;

          // Ignore other notifications
          default:
            break;
        }
      }
    }

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [sendResponse, sendNotification, proxyToolCall, maybeSendToolResult, onMessage, minHeight]);

  // If tool result changes after init, send it
  useEffect(() => {
    maybeSendToolResult();
  }, [maybeSendToolResult]);

  // Overlay that sits on top of iframe to capture wheel events (iframes swallow
  // them). On mousedown it hides so clicks reach the iframe, re-shows on mouseup.
  const overlayRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const overlay = overlayRef.current;
    const wrapper = wrapperRef.current;
    if (!overlay || !wrapper) return;
    function onWheel(e: WheelEvent) {
      const maxScroll = wrapper!.scrollHeight - wrapper!.clientHeight;
      if (maxScroll <= 0) return;
      const atTop = wrapper!.scrollTop <= 0 && e.deltaY < 0;
      const atBottom = wrapper!.scrollTop >= maxScroll && e.deltaY > 0;
      if (atTop || atBottom) return;
      e.preventDefault();
      e.stopPropagation();
      wrapper!.scrollTop += e.deltaY;
    }
    function onMouseDown() {
      overlay!.style.pointerEvents = 'none';
    }
    function onMouseUp() {
      setTimeout(() => { overlay!.style.pointerEvents = 'auto'; }, 0);
    }
    overlay.addEventListener('wheel', onWheel, { passive: false });
    overlay.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      overlay.removeEventListener('wheel', onWheel);
      overlay.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [height, maxHeight]);

  if (error) {
    return (
      <div className="border border-destructive/20 bg-destructive/5 rounded-lg p-3">
        <p className="text-sm text-destructive">Failed to load MCP UI: {error}</p>
      </div>
    );
  }

  if (!html) {
    return (
      <div className="border border-border rounded-xl p-4 flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
        <span className="text-sm text-muted-foreground">Loading...</span>
      </div>
    );
  }

  // Remove internal max-height caps so content expands to full height.
  // The wrapper div handles scrolling via native overflow.
  const patchedHtml = html.replace(
    '</head>',
    '<style>html,body{overflow:visible!important;height:auto!important}[class*="max-h-"]{max-height:none!important;overflow:visible!important}</style></head>',
  );

  return (
    <div
      ref={wrapperRef}
      style={{
        position: 'relative',
        maxHeight: `${maxHeight}px`,
        overflowY: height > maxHeight ? 'auto' : 'hidden',
        borderRadius: '12px',
      }}
    >
      <iframe
        ref={iframeRef}
        srcDoc={patchedHtml}
        sandbox="allow-scripts allow-same-origin allow-popups"
        style={{
          width: '100%',
          height: `${height}px`,
          border: 'none',
          display: 'block',
        }}
        title="MCP UI"
      />
      {height > maxHeight && (
        <div
          ref={overlayRef}
          style={{
            position: 'sticky',
            top: 0,
            height: `${maxHeight}px`,
            marginTop: `-${height}px`,
            width: '100%',
          }}
        />
      )}
    </div>
  );
}
