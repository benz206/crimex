export function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function dollarsToCents(s: string): number {
  const t = s.trim();
  const n = Number(t);
  if (!t || !Number.isFinite(n) || n <= 0) return NaN;
  return Math.round(n * 100);
}
