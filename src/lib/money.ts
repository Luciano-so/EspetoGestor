/** Converte "12,50" ou "12.50" em número (NaN se vazio/inválido). */
export function parseMoney(v: string): number {
  return parseFloat(v.replace(',', '.'));
}

/** Número como texto com vírgula, para os campos de valor. */
export function moneyText(n: number | string | null | undefined): string {
  return n == null || n === '' ? '' : String(n).replace('.', ',');
}
