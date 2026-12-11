export type AccountKind = 'staff' | 'member';

export const accountMismatch = { code: 'account_mismatch', message: 'Signed-in account changed.' };

// The caller's assertion can only narrow an already authenticated session.
export function matchesExpectedAccount(expected: string | undefined, kind: AccountKind, id: string): boolean {
  return expected === undefined || expected === `${kind}:${id}`;
}
