export type PeriodKey = 'day' | 'week' | 'month' | 'year' | 'custom';

export const PERIODS: [PeriodKey, string][] = [
  ['day', 'Diário'], ['week', 'Semanal'], ['month', 'Mensal'], ['year', 'Anual'], ['custom', 'Personalizado'],
];
