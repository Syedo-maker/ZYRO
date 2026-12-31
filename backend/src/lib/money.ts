/** Money is added up in whole cents (paisa, pence) and only turned back into a number to show or store it. */
export const toCents = (d: { toString(): string } | number | string | null | undefined): number => Math.round(Number(d?.toString() ?? 0) * 100);
export const fromCents = (cents: number): string => (cents / 100).toFixed(2);
