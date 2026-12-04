import { paymentLabel } from '../../lib/payments';

const MANUAL_LABEL: Record<string, string> = { entry: 'Entrada', withdrawal: 'Retirada/Sangria', expense: 'Despesa' };

/** Nome da movimentação de caixa: vendas mostram a forma de pagamento. */
export const movementLabel = (type: string): string =>
  type.startsWith('sale_') ? `Venda (${paymentLabel(type.slice(5))})` : MANUAL_LABEL[type] ?? type;
