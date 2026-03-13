/**
 * Simplified fetch utilities.
 * Auth is handled by Better Auth cookies — no custom auth headers needed.
 */

export const authenticatedFetcher = async <T>(url: string): Promise<T> => {
  const res = await fetch(url);

  if (!res.ok) {
    const error = new Error('An error occurred while fetching the data.') as Error & { status?: number };
    error.status = res.status;
    throw error;
  }

  return res.json();
};
