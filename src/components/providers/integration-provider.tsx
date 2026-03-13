'use client';

import { IntegrationAppProvider } from '@membranehq/react';

export function IntegrationProvider({ children }: { children: React.ReactNode }) {
  const fetchToken = async () => {
    const response = await fetch('/api/integration-token');
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Failed to fetch integration token');
    }
    return data.token;
  };

  return (
    <IntegrationAppProvider
      fetchToken={fetchToken}
      apiUri={process.env.NEXT_PUBLIC_INTEGRATION_APP_API_URL}
      uiUri={process.env.NEXT_PUBLIC_INTEGRATION_APP_UI_URL}
    >
      {children}
    </IntegrationAppProvider>
  );
}
