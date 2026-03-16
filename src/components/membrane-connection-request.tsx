'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { ExternalLink, CheckCircle2, Loader2 } from 'lucide-react';

interface MembraneConnectionRequestProps {
  appName: string;
  connectUrl: string;
  requestId: string;
  status: string;
  onConnectionComplete?: (connectionId: string) => void;
}

export function MembraneConnectionRequest({
  appName,
  connectUrl,
  requestId,
  status,
  onConnectionComplete,
}: MembraneConnectionRequestProps) {
  const [connectionStatus, setConnectionStatus] = useState(status);
  const [popupOpen, setPopupOpen] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const completedRef = useRef(false);

  const handleComplete = useCallback((connectionId: string) => {
    if (completedRef.current) return;
    completedRef.current = true;
    setConnectionStatus('success');
    setPopupOpen(false);

    // Close popup if still open
    if (popupRef.current && !popupRef.current.closed) {
      popupRef.current.close();
    }
    popupRef.current = null;

    // Stop polling
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }

    onConnectionComplete?.(connectionId);
  }, [onConnectionComplete]);

  // Listen for postMessage from the popup (OAuth flow)
  useEffect(() => {
    if (!popupOpen) return;

    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data?.source === 'integration.app' && data?.type === 'newConnectionCreated') {
        handleComplete(data.connection?.id || requestId);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [popupOpen, requestId, handleComplete]);

  // Poll connection status as fallback (API key flow, or if postMessage doesn't fire)
  useEffect(() => {
    if (!popupOpen || completedRef.current) return;

    const checkConnection = async () => {
      try {
        const response = await fetch(`/api/connections/${requestId}/status`);
        if (response.ok) {
          const data = await response.json();
          if (data.state === 'READY' || data.state === 'active') {
            handleComplete(requestId);
          }
        }
      } catch {}
    };

    // Also detect when popup closes without completing
    const checkPopup = () => {
      if (popupRef.current?.closed && !completedRef.current) {
        // Popup was closed — do one final check
        checkConnection();
      }
    };

    pollIntervalRef.current = setInterval(() => {
      checkPopup();
      checkConnection();
    }, 2000);

    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    };
  }, [popupOpen, requestId, handleComplete]);

  const handleConnect = () => {
    const width = 600;
    const height = 700;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;

    const popup = window.open(
      connectUrl,
      'membrane-connect',
      `width=${width},height=${height},left=${left},top=${top},toolbar=no,menubar=no,scrollbars=yes,resizable=yes`
    );

    if (popup) {
      popupRef.current = popup;
      setPopupOpen(true);
    } else {
      // Popup blocked — fall back to new tab
      window.open(connectUrl, '_blank');
    }
  };

  if (connectionStatus === 'success' || connectionStatus === 'connected') {
    return (
      <div className="border border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-900/20 rounded-lg p-4">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-500 shrink-0" />
          <div className="text-sm font-medium text-green-700 dark:text-green-100">Connected to {appName}</div>
        </div>
      </div>
    );
  }

  if (popupOpen) {
    return (
      <div className="border border-border bg-card rounded-lg p-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-foreground">Connecting to {appName}...</div>
            <div className="text-sm text-muted-foreground mt-1">
              Complete the authentication in the popup window.
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="border border-border bg-card rounded-lg p-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-sm font-medium text-foreground">Connect to {appName}</div>
          <div className="text-sm text-muted-foreground mt-1">
            Authenticate with your {appName} account to continue.
          </div>
        </div>
        <button
          onClick={handleConnect}
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground hover:bg-primary/90 text-sm font-medium rounded-md transition-colors shrink-0 cursor-pointer"
        >
          <ExternalLink className="w-4 h-4" />
          Connect
        </button>
      </div>
    </div>
  );
}
