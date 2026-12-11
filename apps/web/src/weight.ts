/** People read and type kilos; the API stores whole grams. */
export const kilosFromGrams = (grams: number) => grams / 1000;

const kiloLabel = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 });
export const formatWeight = (grams: number) => kiloLabel.format(kilosFromGrams(grams));

/** Shifts the decimal point instead of multiplying, so 1.005 kg is exactly 1005 g. Fractions of a gram are kept for validation to reject. */
export const gramsFromKilos = (typed: string) => typed === '' ? NaN : Number(`${Number(typed)}e3`);
