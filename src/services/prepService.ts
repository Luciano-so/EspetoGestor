import { supabase } from '../lib/supabase';
import type { ComandaItem, PrepSector, PrepStatus } from '../lib/types';

export interface PrepOrder extends ComandaItem {
  comandas: {
    id: string;
    status: string;
    customer_name: string | null;
    dining_tables: { number: number } | null;
  };
}

const SELECT = '*, comandas!inner(id, status, customer_name, dining_tables(number))';

/** Pedidos ativos (não entregues) do setor, mais antigos primeiro. Comandas canceladas ficam de fora. */
export async function listPrepQueue(sector: PrepSector): Promise<PrepOrder[]> {
  const { data, error } = await supabase
    .from('comanda_items')
    .select(SELECT)
    .eq('prep_sector', sector)
    .neq('prep_status', 'delivered')
    .neq('comandas.status', 'cancelled')
    .order('created_at', { ascending: true })
    .limit(300);
  if (error) throw new Error('Erro ao carregar pedidos: ' + error.message);
  return (data ?? []) as PrepOrder[];
}

/** Pedidos entregues hoje (histórico do dia), mais recentes primeiro. */
export async function listDeliveredToday(sector: PrepSector): Promise<PrepOrder[]> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const { data, error } = await supabase
    .from('comanda_items')
    .select(SELECT)
    .eq('prep_sector', sector)
    .eq('prep_status', 'delivered')
    .gte('delivered_at', start.toISOString())
    .order('delivered_at', { ascending: false })
    .limit(100);
  if (error) throw new Error('Erro ao carregar entregues: ' + error.message);
  return (data ?? []) as PrepOrder[];
}

export async function setPrepStatus(itemId: string, status: PrepStatus): Promise<void> {
  const { error } = await supabase.rpc('set_prep_status', { p_item_id: itemId, p_status: status });
  if (error) throw new Error(error.message);
}
