/** Divide o total em `people` partes iguais em centavos (as primeiras partes levam o centavo que sobra). */
export function splitShares(total: number, people: number): number[] {
  const n = Math.max(1, Math.floor(people));
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / n);
  const extra = cents - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i < extra ? 1 : 0)) / 100);
}
