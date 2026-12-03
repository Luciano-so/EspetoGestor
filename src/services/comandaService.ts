import { supabase } from '../lib/supabase';
import type { Comanda, ComandaItem, Product, SalePayment, TableWithState } from '../lib/types';

export async function listTables(): Promise<TableWithState[]> {
  const { data: tables, error: tError } = await supabase
    .from('dining_tables')
    .select('*')
    .eq('active', true)
    .order('number');
  if (tError) throw new Error('Erro ao carregar mesas: ' + tError.message);

  const { data: openComandas, error: cError } = await supabase
    .from('comandas')
    .select('*, comanda_items(*)')
    .in('status', ['open', 'awaiting_payment'])
    .order('opened_at', { ascending: false });
  if (cError) throw new Error('Erro ao carregar comandas: ' + cError.message);

  const byTable = new Map<string, Comanda>();
  for (const c of (openComandas ?? []) as Comanda[]) {
    if (!byTable.has(c.table_id)) byTable.set(c.table_id, c);
  }

  return (tables ?? []).map((t) => ({
    ...t,
    comanda: byTable.get(t.id) ?? null,
  }));
}

export async function openComanda(input: {
  tableId: string;
  customerName: string;
  notes: string;
  userId: string;
}): Promise<Comanda> {
  const { data: existing, error: exError } = await supabase
    .from('comandas')
    .select('id')
    .eq('table_id', input.tableId)
    .in('status', ['open', 'awaiting_payment'])
    .maybeSingle();
  if (exError) throw new Error('Erro ao verificar mesa: ' + exError.message);
  if (existing) throw new Error('Esta mesa já possui uma comanda aberta');

  const { data, error } = await supabase
    .from('comandas')
    .insert({
      table_id: input.tableId,
      customer_name: input.customerName || null,
      notes: input.notes || null,
      opened_by: input.userId,
      status: 'open',
    })
    .select()
    .single();
  if (error) throw new Error('Erro ao abrir comanda: ' + error.message);
  return data;
}

export async function listComandaItems(comandaId: string): Promise<ComandaItem[]> {
  const { data, error } = await supabase
    .from('comanda_items')
    .select('*')
    .eq('comanda_id', comandaId)
    .order('created_at', { ascending: true });
  if (error) throw new Error('Erro ao carregar itens: ' + error.message);
  return data ?? [];
}

export async function addComandaItem(
  comandaId: string,
  product: Product,
  quantity: number,
  extra: { option_label?: string | null; notes?: string | null; variant?: { name: string; price: number } | null } = {},
): Promise<void> {
  if (quantity <= 0) throw new Error('Quantidade deve ser maior que zero');
  const variant = extra.variant ?? null;
  const unitPrice = variant ? variant.price : product.sale_price;
  const { error } = await supabase.from('comanda_items').insert({
    comanda_id: comandaId,
    product_id: product.id,
    product_name: variant ? `${product.name} (${variant.name})` : product.name,
    unit_price: unitPrice,
    quantity,
    total: quantity * unitPrice,
    variant_label: variant?.name ?? null,
    option_label: extra.option_label || null,
    notes: extra.notes?.trim() || null,
  });
  if (error) throw new Error('Erro ao adicionar item: ' + error.message);
}

export async function updateComandaItemNotes(itemId: string, notes: string, optionLabel?: string | null): Promise<void> {
  const update: { notes: string | null; option_label?: string | null } = { notes: notes.trim() || null };
  if (optionLabel !== undefined) update.option_label = optionLabel || null;
  const { error } = await supabase.from('comanda_items').update(update).eq('id', itemId);
  if (error) throw new Error('Erro ao salvar observação do item: ' + error.message);
}

export async function deleteComandaItem(itemId: string): Promise<void> {
  const { error } = await supabase.from('comanda_items').delete().eq('id', itemId);
  if (error) throw new Error('Erro ao remover item: ' + error.message);
}

export async function updateComandaNotes(comandaId: string, notes: string): Promise<void> {
  const { error } = await supabase.from('comandas').update({ notes: notes || null }).eq('id', comandaId);
  if (error) throw new Error('Erro ao salvar observações: ' + error.message);
}

export async function markAwaitingPayment(comandaId: string): Promise<void> {
  const { error } = await supabase.from('comandas').update({ status: 'awaiting_payment' }).eq('id', comandaId);
  if (error) throw new Error('Erro ao atualizar comanda: ' + error.message);
}

export async function reopenComanda(comandaId: string): Promise<void> {
  const { error } = await supabase.from('comandas').update({ status: 'open' }).eq('id', comandaId);
  if (error) throw new Error('Erro ao reabrir comanda: ' + error.message);
}

export async function cancelComanda(comandaId: string, reason: string): Promise<void> {
  if (!reason.trim()) throw new Error('A justificativa de cancelamento é obrigatória');
  const { error } = await supabase
    .from('comandas')
    .update({ status: 'cancelled', cancel_reason: reason.trim(), closed_at: new Date().toISOString() })
    .eq('id', comandaId);
  if (error) throw new Error('Erro ao cancelar comanda: ' + error.message);
}

export async function closeComanda(input: {
  comandaId: string;
  payments: SalePayment[];
  userId: string;
  userRole: string;
  allowNegativeStock: boolean;
}): Promise<string> {
  const { data, error } = await supabase.rpc('close_comanda', {
    p_comanda_id: input.comandaId,
    p_payments: JSON.stringify(input.payments),
    p_user_id: input.userId,
    p_user_role: input.userRole,
    p_allow_negative_stock: input.allowNegativeStock,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export interface ClosedComanda extends Comanda {
  sales?: { total: number; payments: SalePayment[]; created_at: string } | null;
}

export async function listComandaHistory(limit = 100): Promise<ClosedComanda[]> {
  const { data, error } = await supabase
    .from('comandas')
    .select('*, dining_tables(number), sales(total, payments, created_at)')
    .in('status', ['closed', 'cancelled'])
    .order('closed_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error('Erro ao carregar histórico: ' + error.message);
  return (data ?? []) as ClosedComanda[];
}

export async function addTable(seats = 4): Promise<number> {
  const { data: last, error: lError } = await supabase
    .from('dining_tables')
    .select('number')
    .order('number', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lError) throw new Error('Erro ao consultar mesas: ' + lError.message);
  const number = (last?.number ?? 0) + 1;
  const { error } = await supabase.from('dining_tables').insert({ number, seats });
  if (error) throw new Error('Erro ao adicionar mesa: ' + error.message);
  return number;
}
