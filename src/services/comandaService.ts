import { supabase } from '../lib/supabase';
import type { Comanda, ComandaEvent, ComandaItem, ItemSide, OrderType, Product, SalePayment, TableWithState } from '../lib/types';
import { sidesExtraPrice } from '../lib/sides';

const BOARD_SELECT = '*, comanda_items(*), comanda_orders(*), customers(id, name, phone, loyalty_stamps)';

/** Mesas (com a comanda aberta de cada uma) e as vendas sem mesa (balcão, viagem, delivery). */
export async function listBoard(): Promise<{ tables: TableWithState[]; others: Comanda[] }> {
  const [tRes, cRes] = await Promise.all([
    supabase.from('dining_tables').select('*').eq('active', true).order('number'),
    supabase.from('comandas').select(BOARD_SELECT).in('status', ['open', 'awaiting_payment']).order('opened_at', { ascending: true }),
  ]);
  if (tRes.error) throw new Error('Erro ao carregar mesas: ' + tRes.error.message);
  if (cRes.error) throw new Error('Erro ao carregar comandas: ' + cRes.error.message);
  const all = (cRes.data ?? []) as Comanda[];
  const byTable = new Map<string, Comanda>();
  for (const c of all) if (c.table_id && !byTable.has(c.table_id)) byTable.set(c.table_id, c);
  return {
    tables: (tRes.data ?? []).map((t) => ({ ...t, comanda: byTable.get(t.id) ?? null })),
    others: all.filter((c) => !c.table_id),
  };
}

export async function listTables(): Promise<TableWithState[]> {
  const { data: tables, error: tError } = await supabase
    .from('dining_tables')
    .select('*')
    .eq('active', true)
    .order('number');
  if (tError) throw new Error('Erro ao carregar mesas: ' + tError.message);

  const { data: openComandas, error: cError } = await supabase
    .from('comandas')
    .select('*, comanda_items(*), comanda_orders(*)')
    .in('status', ['open', 'awaiting_payment'])
    .order('opened_at', { ascending: false });
  if (cError) throw new Error('Erro ao carregar comandas: ' + cError.message);

  const byTable = new Map<string, Comanda>();
  for (const c of (openComandas ?? []) as Comanda[]) {
    if (c.table_id && !byTable.has(c.table_id)) byTable.set(c.table_id, c);
  }

  return (tables ?? []).map((t) => ({
    ...t,
    comanda: byTable.get(t.id) ?? null,
  }));
}

export async function openComanda(input: {
  tableId?: string | null;
  orderType?: OrderType;
  customerName: string;
  customerId?: string | null;
  customerPhone?: string | null;
  deliveryAddress?: string | null;
  notes: string;
  userId: string;
}): Promise<Comanda> {
  const orderType = input.orderType ?? 'table';
  if (orderType === 'table') {
    const { data: existing, error: exError } = await supabase
      .from('comandas')
      .select('id')
      .eq('table_id', input.tableId!)
      .in('status', ['open', 'awaiting_payment'])
      .maybeSingle();
    if (exError) throw new Error('Erro ao verificar mesa: ' + exError.message);
    if (existing) throw new Error('Esta mesa já possui uma comanda aberta');
  }

  const { data, error } = await supabase
    .from('comandas')
    .insert({
      table_id: orderType === 'table' ? input.tableId : null,
      order_type: orderType,
      customer_id: input.customerId || null,
      customer_phone: input.customerPhone?.trim() || null,
      delivery_address: input.deliveryAddress?.trim() || null,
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
  extra: { option_label?: string | null; notes?: string | null; variant?: { name: string; price: number } | null; sides?: ItemSide[] | null; takeaway?: boolean } = {},
): Promise<void> {
  if (quantity <= 0) throw new Error('Quantidade deve ser maior que zero');
  const variant = extra.variant ?? null;
  const sides = extra.sides && extra.sides.length > 0 ? extra.sides : null;
  const unitPrice = +((variant ? variant.price : product.sale_price) + sidesExtraPrice(sides)).toFixed(2);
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
    takeaway: extra.takeaway === true,
    sides,
  });
  if (error) throw new Error('Erro ao adicionar item: ' + error.message);
}

export async function updateComandaItemNotes(itemId: string, notes: string, optionLabel?: string | null, takeaway?: boolean): Promise<void> {
  const update: { notes: string | null; option_label?: string | null; takeaway?: boolean } = { notes: notes.trim() || null };
  if (takeaway !== undefined) update.takeaway = takeaway;
  if (optionLabel !== undefined) update.option_label = optionLabel || null;
  const { error } = await supabase.from('comanda_items').update(update).eq('id', itemId);
  if (error) throw new Error('Erro ao salvar observação do item: ' + error.message);
}

/** Envia os itens não enviados da comanda para a produção, criando o próximo pedido (#1, #2, ...). */
export async function sendComandaOrder(comandaId: string): Promise<{ number: number; items: number }> {
  const { data, error } = await supabase.rpc('send_comanda_order', { p_comanda_id: comandaId });
  if (error) throw new Error(error.message);
  return data as { number: number; items: number };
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

/** Estorna a venda de uma comanda fechada (administrador): devolve o caixa, repõe o estoque e reabre a comanda para fechar de novo. */
export async function reverseSale(comandaId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('reverse_sale', { p_comanda_id: comandaId, p_reason: reason });
  if (error) throw new Error(error.message);
}

export async function reopenComanda(comandaId: string): Promise<void> {
  const { error } = await supabase.from('comandas').update({ status: 'open' }).eq('id', comandaId);
  if (error) throw new Error('Erro ao reabrir comanda: ' + error.message);
}

/** Itens que impedem o cancelamento da comanda: já foram para a produção (esteiras) ou já foram entregues. */
const PRODUCTION_STATUSES = ['waiting_production', 'in_production', 'waiting_kitchen', 'waiting_grill', 'ready', 'delivered'];
export function cancelBlockers(items: ComandaItem[]): ComandaItem[] {
  return items.filter((i) => PRODUCTION_STATUSES.includes(i.prep_status ?? '') || Number(i.delivered_quantity ?? 0) > 0);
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
    p_payments: input.payments,
    p_user_id: input.userId,
    p_user_role: input.userRole,
    p_allow_negative_stock: input.allowNegativeStock,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export interface ComandaHistoryRow extends Comanda {
  sales?: { total: number; payments: SalePayment[]; created_at: string } | null;
  comanda_items?: ComandaItem[];
}

export type HistoryStatus = 'all' | 'closed' | 'cancelled' | 'active';

/** Comandas do período (pela data de abertura), da mais recente para a mais antiga. */
export async function listComandaHistory(input: {
  from: string; // YYYY-MM-DD (local)
  to: string;   // YYYY-MM-DD (local, inclusive)
  status: HistoryStatus;
}): Promise<ComandaHistoryRow[]> {
  const start = new Date(`${input.from}T00:00:00`);
  const end = new Date(`${input.to}T00:00:00`);
  end.setDate(end.getDate() + 1);
  let query = supabase
    .from('comandas')
    .select('*, dining_tables(number), customers(id, name, phone, loyalty_stamps), sales(total, payments, created_at, subtotal, service_fee, discount, delivery_fee), comanda_items(quantity, total, prep_status), app_users!comandas_opened_by_fkey(name)')
    .gte('opened_at', start.toISOString())
    .lt('opened_at', end.toISOString())
    .order('opened_at', { ascending: false })
    .limit(500);
  if (input.status === 'closed') query = query.eq('status', 'closed');
  else if (input.status === 'cancelled') query = query.eq('status', 'cancelled');
  else if (input.status === 'active') query = query.in('status', ['open', 'awaiting_payment']);
  const { data, error } = await query;
  if (error) throw new Error('Erro ao carregar histórico: ' + error.message);
  return (data ?? []) as ComandaHistoryRow[];
}

export async function getComandaLog(comandaId: string): Promise<{ items: ComandaItem[]; events: ComandaEvent[] }> {
  const [itemsRes, eventsRes] = await Promise.all([
    // Itens não enviados (rascunho) não entram no histórico
    supabase.from('comanda_items').select('*').eq('comanda_id', comandaId).neq('prep_status', 'draft').order('created_at'),
    supabase.from('comanda_events').select('*').eq('comanda_id', comandaId).order('created_at', { ascending: false }),
  ]);
  if (itemsRes.error) throw new Error('Erro ao carregar itens: ' + itemsRes.error.message);
  if (eventsRes.error) throw new Error('Erro ao carregar o log: ' + eventsRes.error.message);
  return { items: (itemsRes.data ?? []) as ComandaItem[], events: (eventsRes.data ?? []) as ComandaEvent[] };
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

export interface Bill {
  subtotal: number;
  serviceFee: number;
  serviceFeePercent: number;
  serviceFeeEnabled: boolean;
  deliveryFee: number;
  discount: number;
  total: number;
}

/** Mesmo cálculo de comanda_bill() no banco: itens enviados + taxa de serviço + entrega − desconto. */
export function computeBill(c: Comanda | null, items: Pick<ComandaItem, 'total' | 'prep_status'>[]): Bill {
  const subtotal = round2(items.filter((i) => i.prep_status !== 'draft').reduce((a, i) => a + Number(i.total), 0));
  const enabled = !!c?.service_fee_enabled;
  const pct = Number(c?.service_fee_percent ?? 0);
  const serviceFee = enabled ? round2((subtotal * pct) / 100) : 0;
  const deliveryFee = Number(c?.delivery_fee ?? 0);
  const discount = Math.min(Number(c?.discount_amount ?? 0), subtotal + serviceFee + deliveryFee);
  return {
    subtotal, serviceFee, serviceFeePercent: pct, serviceFeeEnabled: enabled, deliveryFee, discount,
    total: round2(Math.max(0, subtotal + serviceFee + deliveryFee - discount)),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function setComandaCharges(input: {
  comandaId: string; serviceFeeEnabled: boolean; discount: number; discountReason: string; deliveryFee: number;
}): Promise<void> {
  const { error } = await supabase.rpc('set_comanda_charges', {
    p_comanda_id: input.comandaId,
    p_service_fee_enabled: input.serviceFeeEnabled,
    p_discount_amount: input.discount,
    p_discount_reason: input.discountReason,
    p_delivery_fee: input.deliveryFee,
  });
  if (error) throw new Error(error.message);
}

export async function setItemCourtesy(itemId: string, on: boolean, reason: string): Promise<void> {
  const { error } = await supabase.rpc('set_item_courtesy', { p_item_id: itemId, p_on: on, p_reason: reason });
  if (error) throw new Error(error.message);
}

export async function moveComanda(comandaId: string, tableId: string): Promise<void> {
  const { error } = await supabase.rpc('move_comanda', { p_comanda_id: comandaId, p_table_id: tableId });
  if (error) throw new Error(error.message);
}

export async function mergeComandas(sourceId: string, targetId: string): Promise<void> {
  const { error } = await supabase.rpc('merge_comandas', { p_source_id: sourceId, p_target_id: targetId });
  if (error) throw new Error(error.message);
}

export async function redeemLoyaltyReward(comandaId: string, productId: string): Promise<void> {
  const { error } = await supabase.rpc('redeem_loyalty_reward', { p_comanda_id: comandaId, p_product_id: productId });
  if (error) throw new Error(error.message);
}

export async function linkComandaCustomer(comandaId: string, customer: { id: string; name: string; phone: string | null } | null): Promise<void> {
  const { error } = await supabase.from('comandas').update(customer
    ? { customer_id: customer.id, customer_name: customer.name, customer_phone: customer.phone }
    : { customer_id: null }).eq('id', comandaId);
  if (error) throw new Error('Erro ao vincular cliente: ' + error.message);
}

/** Nome para exibir: "Mesa 3", "Balcão #12", "Delivery #5". */
export function comandaLabel(c: { label?: string | null; dining_tables?: { number: number } | null } | null | undefined): string {
  return c?.label || (c?.dining_tables ? `Mesa ${c.dining_tables.number}` : 'Comanda');
}
