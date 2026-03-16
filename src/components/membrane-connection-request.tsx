'use client';

import { ExternalLink, CheckCircle2 } from 'lucide-react';

interface MembraneConnectionRequestProps {
  appName: string;
  connectUrl: string;
  requestId: string;
  status: string;
}

export function MembraneConnectionRequest({ appName, connectUrl, requestId, status }: MembraneConnectionRequestProps) {
  if (status === 'success' || status === 'connected') {
    return (
      <div className="border border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-900/20 rounded-lg p-4">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-500 shrink-0" />
          <div className="text-sm font-medium text-green-700 dark:text-green-100">Connected to {appName}</div>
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
        <a
          href={connectUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground hover:bg-primary/90 text-sm font-medium rounded-md transition-colors shrink-0"
        >
          <ExternalLink className="w-4 h-4" />
          Connect
        </a>
      </div>
    </div>
  );
}
