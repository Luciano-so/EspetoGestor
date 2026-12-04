import type { PaymentMethod } from './types';

export interface PaymentMethodInfo {
  code: PaymentMethod;
  label: string;
  short_label: string | null;
  /** Conta como dinheiro: dá troco e entra no esperado do caixa. */
  is_cash: boolean;
  active: boolean;
  sort_order: number;
  builtin: boolean;
}

const FALLBACK: PaymentMethodInfo[] = [
  { code: 'cash', label: 'Dinheiro', short_label: 'Dinheiro', is_cash: true, active: true, sort_order: 1, builtin: true },
  { code: 'pix', label: 'PIX', short_label: 'Pix', is_cash: false, active: true, sort_order: 2, builtin: true },
  { code: 'card_debit', label: 'Cartão de Débito', short_label: 'Débito', is_cash: false, active: true, sort_order: 3, builtin: true },
  { code: 'card_credit', label: 'Cartão de Crédito', short_label: 'Crédito', is_cash: false, active: true, sort_order: 4, builtin: true },
];

let registry: PaymentMethodInfo[] = FALLBACK;

/** Chamado quando as formas de pagamento carregam (nomes usados em recibos, relatórios e telas). */
export function setPaymentMethods(list: PaymentMethodInfo[]): void {
  registry = list.length > 0 ? [...list].sort((a, b) => a.sort_order - b.sort_order) : FALLBACK;
}

export const paymentLabel = (code: PaymentMethod): string => registry.find((m) => m.code === code)?.label ?? code;
export const paymentShortLabel = (code: PaymentMethod): string => {
  const m = registry.find((x) => x.code === code);
  return m?.short_label || m?.label || code;
};
export const isCashMethod = (code: PaymentMethod): boolean => !!registry.find((m) => m.code === code)?.is_cash;
export const allPaymentMethods = (): PaymentMethodInfo[] => registry;