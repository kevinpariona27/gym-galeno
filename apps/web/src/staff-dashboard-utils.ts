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
  if (status === 403 && code === 'password_change_required') return 'Antes de ver los paneles, cambia tu contraseña en Recepción.';
  if (status === 403) return 'Tu cuenta no tiene acceso a este panel. Elige el de tu cargo.';
  if (status === 401) return 'Correo o contraseña incorrectos, o tu sesión terminó. Inicia sesión otra vez.';
  if (status === 400) return 'Fechas no válidas. Elige hasta 31 días seguidos, sin fechas futuras.';
  if (status === 429) return 'Demasiados intentos. Espera unos minutos.';
  if (status === 503) return 'Las cifras no están disponibles en este momento. Inténtalo más tarde.';
  return `No se pudieron cargar las cifras (error ${status}).`;
}
