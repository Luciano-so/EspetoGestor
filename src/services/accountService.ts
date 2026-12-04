import { supabase } from '../lib/supabase';
import type { ItemSide } from '../lib/types';
import type { RequestKind, RequestStatus } from '../lib/serviceRequests';

export interface AccountItem {
  id: string;
  name: string;
  quantity: number;
  unit_price: number;
  total: number;
  option: string | null;
  notes: string | null;
  description: string | null;
  sides: ItemSide[] | null;
  takeaway: boolean;
  courtesy: boolean;
  status: string;
}
export interface AccountRequest {
  id: string;
  kind: RequestKind;
  status: RequestStatus;
  created_at: string;
  started_at: string | null;
  done_at: string | null;
  cancelled_at: string | null;
  cancelled_by_role: 'customer' | 'staff' | 'system' | null;
}
export interface Account {
  comanda: {
    label: string;
    table_number: number | null;
    status: 'open' | 'awaiting_payment';
    opened_at: string;
    service_fee_enabled: boolean;
    service_fee_percent: number;
    delivery_fee: number;
    discount_amount: number;
  };
  items: AccountItem[];
  requests: AccountRequest[];
  /** O que o estabelecimento liberou para o cliente fazer pelo celular. */
  features?: { call_waiter: boolean; request_bill: boolean };
}

/** O código tem 6 dígitos: ignora qualquer outro caractere digitado. */
export const normalizeCode = (code: string): string => code.replace(/\D/g, '').slice(0, 6);
export const CODE_LENGTH = 6;
export const formatCode = (code: string): string => code;

/** Conta do cliente. Devolve null quando o código não existe ou a conta já foi encerrada. */
export async function fetchAccount(code: string): Promise<Account | null> {
  const { data, error } = await supabase.rpc('public_account', { p_code: code });
  if (error) throw new Error(/não está disponível|Muitas tentativas/.test(error.message) ? error.message : 'Não foi possível carregar a conta. Tente novamente.');
  return (data as Account | null) ?? null;
}

export async function requestService(code: string, kind: RequestKind): Promise<void> {
  const { data, error } = await supabase.rpc('public_account_request', { p_code: code, p_kind: kind });
  if (error) throw new Error(error.message);
  const r = data as { invalid?: boolean; throttled?: boolean } | null;
  if (r?.invalid) throw new Error('Código inválido ou conta encerrada');
  if (r?.throttled) throw new Error('Você acabou de fazer essa solicitação. Aguarde alguns segundos.');
}

export async function cancelRequest(code: string, requestId: string): Promise<void> {
  const { data, error } = await supabase.rpc('public_account_cancel_request', { p_code: code, p_request_id: requestId });
  if (error) throw new Error(error.message);
  if ((data as { invalid?: boolean } | null)?.invalid) throw new Error('Código inválido ou conta encerrada');
}

/** A conta do cliente está liberada nas configurações? Em caso de falha, considera indisponível. */
export async function isAccountEnabled(): Promise<boolean> {
  const { data, error } = await supabase.rpc('public_account_enabled');
  return !error && data === true;
}
