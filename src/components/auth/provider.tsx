"use client";

import { type ReactNode, useEffect } from "react";
import { authClient, useSession } from "@/lib/auth-client";

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data: session, isPending } = useSession();

  useEffect(() => {
    if (isPending) return;
    if (session) return;

    authClient.signIn.anonymous();
  }, [session, isPending]);

  return <>{children}</>;
}
