import type { LoyaltyConfig, OrderType, PaymentMethod } from './types';

export const BRAND_NAME = 'EspetoGestor';

export interface AppSettings {
  establishment_name: string;
  service_fee_percent: number;
  /** Tipos de pedido em que a taxa de serviço já vem marcada. */
  service_fee_types: OrderType[];
  delivery_fee_default: number;
  discount: { presets: number[]; require_reason: boolean };
  payment: { enabled: PaymentMethod[]; default: PaymentMethod };
  receipt: { header: string; document: string; address: string; phone: string; footer: string; paper_width_mm: 58 | 80 };
  qr_ordering: { enabled: boolean; max_items: number; max_qty: number; cooldown_seconds: number };
  loyalty: LoyaltyConfig;
}

export const ALL_PAYMENT_METHODS: PaymentMethod[] = ['cash', 'pix', 'card_debit', 'card_credit'];

export const DEFAULT_LOYALTY: LoyaltyConfig = { enabled: true, category: 'Espetinho', stamps_needed: 10, reward_variant: 'Avulso' };

export const DEFAULT_SETTINGS: AppSettings = {
  establishment_name: BRAND_NAME,
  service_fee_percent: 10,
  service_fee_types: ['table'],
  delivery_fee_default: 0,
  discount: { presets: [5, 10, 15], require_reason: true },
  payment: { enabled: ALL_PAYMENT_METHODS, default: 'cash' },
  receipt: { header: '', document: '', address: '', phone: '', footer: 'Obrigado pela preferência!', paper_width_mm: 80 },
  qr_ordering: { enabled: true, max_items: 30, max_qty: 20, cooldown_seconds: 15 },
  loyalty: DEFAULT_LOYALTY,
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Junta o que veio do banco com os padrões, ignorando valores de tipo errado. */
export function mergeSettings(raw: Record<string, unknown>): AppSettings {
  const d = DEFAULT_SETTINGS;
  const num = (v: unknown, fb: number) => (typeof v === 'number' && isFinite(v) ? v : fb);
  const obj = <T extends object>(v: unknown, fb: T): T => (isObj(v) ? { ...fb, ...(v as Partial<T>) } : fb);

  const payment = obj(raw.payment, d.payment);
  const enabled = (Array.isArray(payment.enabled) ? payment.enabled : d.payment.enabled).filter((m): m is PaymentMethod => ALL_PAYMENT_METHODS.includes(m));
  const finalEnabled = enabled.length ? enabled : ALL_PAYMENT_METHODS;

  return {
    establishment_name: typeof raw.establishment_name === 'string' && raw.establishment_name.trim() ? raw.establishment_name : d.establishment_name,
    service_fee_percent: num(raw.service_fee_percent, d.service_fee_percent),
    service_fee_types: Array.isArray(raw.service_fee_types) ? (raw.service_fee_types as OrderType[]) : d.service_fee_types,
    delivery_fee_default: num(raw.delivery_fee_default, d.delivery_fee_default),
    discount: obj(raw.discount, d.discount),
    payment: { enabled: finalEnabled, default: finalEnabled.includes(payment.default) ? payment.default : finalEnabled[0] },
    receipt: obj(raw.receipt, d.receipt),
    qr_ordering: obj(raw.qr_ordering, d.qr_ordering),
    loyalty: obj(raw.loyalty, d.loyalty),
  };
}
