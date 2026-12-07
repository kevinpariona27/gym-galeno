/** People read and type kilos; the API stores whole grams. */
export const kilosFromGrams = (grams: number) => grams / 1000;

/** Shifts the decimal point instead of multiplying, so 1.005 kg is exactly 1005 g. Fractions of a gram are kept for validation to reject. */
export const gramsFromKilos = (typed: string) => typed === '' ? NaN : Number(`${Number(typed)}e3`);
