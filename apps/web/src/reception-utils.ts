export type Period = {
  id: string; startDate: string; endDateExclusive: string; balanceCentimos: number;
  status: 'active' | 'scheduled' | 'expired' | 'cancelled';
};
export type Failure = { status: number; code: string };
export type Task = 'signIn' | 'changePassword' | 'find' | 'register' | 'activate' | 'load' | 'sell' | 'charge' | 'openCash' | 'closeCash'
  | 'scan' | 'enter' | 'photo' | 'entryQr' | 'useCode';

/** Reads soles typed by staff. Works on digits, never on floating-point amounts. */
export function parseSoles(text: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const centimos = Number(match[1] + (match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(centimos) ? centimos : null;
}
export function solesInput(centimos: number): string {
  return `${Math.floor(centimos / 100)}.${String(centimos % 100).padStart(2, '0')}`;
}

export function oldestUnpaid<T extends Period>(periods: T[]): T | undefined {
  return periods.filter(period => period.balanceCentimos > 0).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
}
/** End of the last unfinished period: a new sale starts there. Null when the member has none. */
export function currentPeriodEnd(periods: Period[]): string | null {
  return periods.filter(period => period.status === 'active' || period.status === 'scheduled')
    .map(period => period.endDateExclusive).sort().at(-1) ?? null;
}

const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' });
export const limaDate = (now = Date.now()) => calendar.format(now);

const conflicts: Partial<Record<Task, string>> = {
  register: 'This DNI is already registered. Find the member instead.',
  activate: 'No code was issued. The member may already have a password.',
  sell: 'Not sold. The price or the member\'s periods changed. Find the member again.',
  charge: 'Not recorded. Check that today\'s cash is open and not yet counted, the amount is within the balance, and the operation number is new.',
  openCash: 'Cash was not opened. Today\'s cash already exists, or an earlier day still needs closing.',
  closeCash: 'Cash was not closed. That day is already closed, or its count is waiting for a justification.',
  scan: 'This QR was not accepted. It may be used or expired: ask for a new QR. If it fails again, find the member by DNI to check their plan and balance.',
  enter: 'Not allowed in. The member has no current plan, has overdue debt, already entered today or used their 3 Traveler days this week.',
  photo: 'Photo not saved. The member\'s data changed. Find the member again.'
};
/** Null failure means the server never answered. */
export function explain(task: Task, failure: Failure | null): string {
  if (!failure) {
    if (task === 'charge') return 'No answer from the server. The payment may have been recorded: check the balance before charging again.';
    return task === 'enter'
      ? 'No answer from the server. The entry may have been recorded. Trying again is safe: only one entry a day counts.'
      : 'No answer from the server. Check the connection and the current data before trying again.';
  }
  const { status, code } = failure;
  if (code === 'use_original_dni') return 'There is no photo to compare. Find the member by DNI and check the original DNI.';
  if (code === 'qr_unavailable') return task === 'entryQr' ? 'QR entry is not available. Show your original DNI at reception.' : 'QR entry is not available. Find the member by DNI and check the original DNI.';
  if (code === 'photo_storage_unavailable') return 'Saving photos is not available. The member can enter with the original DNI.';
  if (task === 'useCode' && status === 401) return 'DNI or code not accepted. Check capital letters, or ask reception for a new code.';
  if (task === 'useCode' && status === 429) return 'Too many failed attempts. Ask reception for a new code.';
  if (status === 401 && task === 'signIn') return 'Email or password not accepted.';
  if (status === 401 && code === 'invalid_credentials') return 'The current password is not correct.';
  if (status === 401) return 'Your session ended. Sign in again.';
  if (status === 429) return 'Too many failed attempts. Try again in 15 minutes.';
  if (status === 403) return 'Your account is not allowed to do this.';
  if (status === 404 && (task === 'scan' || task === 'enter')) return 'This entry check ended. Start it again.';
  if (status === 404) return task === 'closeCash' ? 'No cash was opened on that date.' : 'Not found. Find the member again.';
  if (status === 409) return conflicts[task] ?? 'The data changed. Load it again.';
  if (status === 400) return 'Some details are not valid. Review them and try again.';
  return `The server could not complete this (error ${status}).`;
}
