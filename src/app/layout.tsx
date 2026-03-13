import type { Metadata } from "next";
import "./globals.css";
import type { ReactNode } from "react";
import { AuthProvider } from "@/components/auth/provider";
import { IntegrationProvider } from "@/components/providers/integration-provider";
import { PageHeaderProvider } from "@/components/page-header-context";

export const metadata: Metadata = {
  title: "Self-Integrating AI Agent",
  description: "AI agent that builds integrations on the fly",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased h-dvh overflow-hidden">
        <AuthProvider>
          <IntegrationProvider>
            <PageHeaderProvider>
              {children}
            </PageHeaderProvider>
          </IntegrationProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
