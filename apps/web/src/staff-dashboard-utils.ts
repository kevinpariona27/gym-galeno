export type Role = 'admin' | 'reception' | 'trainer';
export function dashboardPath(role: Role, from: string, to: string): string {
  const base = `/api/v1/dashboards/${role}`;
  return role !== 'reception' && (from || to) ? `${base}?${new URLSearchParams({ from, to })}` : base;
}
export function money(centimos: number): string {
  const absolute = Math.abs(centimos);
  return `${centimos < 0 ? '-' : ''}S/ ${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}
export function errorMessage(status: number, code: string): string {
  if (status === 403 && code === 'password_change_required') return 'Password change required. Change your password through the approved staff process before accessing this dashboard.';
  if (status === 403) return 'Access denied for the selected dashboard. The server determines your role.';
  if (status === 401) return 'Authentication required or credentials not accepted. Sign in again.';
  if (status === 400) return 'Invalid request or date range. Choose an ordered range of up to 31 days, not in the future.';
  if (status === 429) return 'Too many attempts. Try again later.';
  if (status === 503) return 'A consistent snapshot is unavailable. No figures are shown; try again later.';
  return `Request failed (${status}). No figures are shown.`;
}
