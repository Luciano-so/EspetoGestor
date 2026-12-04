import { supabase } from '../lib/supabase';
import type { PaymentMethodInfo } from '../lib/payments';

export async function listPaymentMethods(): Promise<PaymentMethodInfo[]> {
  const { data, error } = await supabase.from('payment_methods').select('*').order('sort_order');
  if (error) throw new Error('Erro ao carregar formas de pagamento: ' + error.message);
  return (data ?? []) as PaymentMethodInfo[];
}

export async function savePaymentMethod(m: Pick<PaymentMethodInfo, 'code' | 'label' | 'short_label' | 'is_cash' | 'active' | 'sort_order'>): Promise<void> {
  const { error } = await supabase.rpc('save_payment_method', {
    p_code: m.code, p_label: m.label, p_short_label: m.short_label, p_is_cash: m.is_cash, p_active: m.active, p_sort: m.sort_order,
  });
  if (error) throw new Error(error.message);
}