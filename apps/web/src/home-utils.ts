export type CatalogPlan = {
  code: 'daily' | 'traveler' | 'monthly' | 'quarterly' | 'annual'; calendarMonths: number; weeklyEntryDays: number | null;
  listPriceCentimos: number; priceCentimos: number; fixedDiscountPercent: number;
};
export const publicNames: Record<CatalogPlan['code'], string> = {
  daily: 'Diario', traveler: 'Viajero', monthly: 'Mensual', quarterly: 'Trimestral', annual: 'Anual'
};

/** Short public price: whole soles drop the decimals. The space never breaks. */
export function shortPrice(centimos: number): string {
  const whole = Math.floor(centimos / 100).toLocaleString('en-US');
  return `S/ ${whole}${centimos % 100 ? `.${String(centimos % 100).padStart(2, '0')}` : ''}`;
}

/** What the price buys, then why a longer plan is worth it. Every figure comes from the catalog. */
export function planFacts(plan: CatalogPlan): string[] {
  const length = plan.calendarMonths === 0 ? 'Un día' : plan.calendarMonths === 1 ? 'Un mes' : `${plan.calendarMonths} meses`;
  const saved = plan.listPriceCentimos - plan.priceCentimos;
  return [
    length,
    ...(plan.weeklyEntryDays ? [`${plan.weeklyEntryDays} días por semana`] : []),
    ...(saved > 0 ? [`Ahorras ${shortPrice(saved)}`] : [])
  ];
}
