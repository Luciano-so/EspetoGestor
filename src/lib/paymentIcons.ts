import { Banknote, CreditCard, QrCode, Wallet, type LucideIcon } from 'lucide-react';
import { isCashMethod } from './payments';

/** Ícone da forma de pagamento (formas novas usam a carteira). */
export function paymentIcon(code: string): LucideIcon {
  if (isCashMethod(code)) return Banknote;
  if (code === 'pix') return QrCode;
  if (code.startsWith('card')) return CreditCard;
  return Wallet;
}
