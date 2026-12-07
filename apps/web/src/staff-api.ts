import { useState } from 'react';
import { explain, type Failure, type Task } from './reception-utils.js';

export class ApiError extends Error {
  constructor(public failure: Failure) { super(`Request failed (${failure.status})`); }
}
export async function api<T = void>(method: string, path: string, body?: object): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    method, cache: 'no-store', credentials: 'same-origin',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
  });
  if (!response.ok) {
    const error: unknown = await response.json().catch(() => null);
    const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : '';
    throw new ApiError({ status: response.status, code });
  }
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
  return { busy, error, run };
}
