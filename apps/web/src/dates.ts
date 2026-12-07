/** Shows a calendar date such as 2026-12-06 without shifting it to the device's time zone. */
export const day = (date: string) => new Date(`${date}T12:00:00Z`)
  .toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const moment = (instant: string) => new Date(instant)
  .toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'medium', timeStyle: 'short' });
