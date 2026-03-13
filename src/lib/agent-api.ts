'use client';

/**
 * Get headers for agent API calls.
 * Auth is handled by Better Auth cookies automatically.
 */
export function getAgentHeaders(): HeadersInit {
  return {
    'Content-Type': 'application/json',
  };
}
