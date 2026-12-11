import { useState } from 'react';
import { explain, type Failure, type Task } from './reception-utils.js';

export class ApiError extends Error {
  constructor(public failure: Failure) { super(`Request failed (${failure.status})`); }
}
export async function request(method: string, path: string, body?: object, headers?: Record<string, string>): Promise<Response> {
  const file = body instanceof Blob;
  const response = await fetch(`/api/v1${path}`, {
    method, cache: 'no-store', credentials: 'same-origin',
    headers: { ...(body ? { 'Content-Type': file ? body.type : 'application/json' } : {}), ...headers },
    ...(body ? { body: file ? body : JSON.stringify(body) } : {})
  });
  if (!response.ok) {
    // Entry operations name their reason `error`; every other operation uses `code`.
    const answer = await response.json().catch(() => null) as { code?: unknown; error?: unknown } | null;
    const code = [answer?.code, answer?.error].find(value => typeof value === 'string') as string | undefined ?? '';
    throw new ApiError({ status: response.status, code });
  }
  return response;
}
export async function api<T = void>(method: string, path: string, body?: object, headers?: Record<string, string>): Promise<T> {
  const response = await request(method, path, body, headers);
  return response.status === 204 ? undefined as T : await response.json() as T;
}
export const failureOf = (error: unknown) => error instanceof ApiError ? error.failure : null;
/** The server may have applied the change even though this page never saw a clear answer. */
export const uncertain = (error: unknown) => (failureOf(error)?.status ?? 500) >= 500;

/** One form's progress and error. `onSignedOut` runs when the session is gone. */
export function useTask(task: Task, onSignedOut?: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (caught) {
      const failure = failureOf(caught);
      if (failure?.status === 401 && failure.code === 'unauthorized' && onSignedOut) onSignedOut();
      else setError(explain(task, failure));
    } finally { setBusy(false); }
  }
  return { busy, error, run, clearError: () => setError('') };
}
