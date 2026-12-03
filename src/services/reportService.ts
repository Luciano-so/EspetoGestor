import { supabase } from '../lib/supabase';
import type { Sale } from '../lib/types';

export async function listSales(from: string, to: string): Promise<Sale[]> {
  const { data, error } = await supabase
    .from('sales')
    .select('*')
    .gte('created_at', from)
    .lte('created_at', to)
    .order('created_at', { ascending: false });
  if (error) throw new Error('Erro ao carregar vendas: ' + error.message);
  return data ?? [];
}

export interface SalesReport {
  count: number;
  total: number;
  byMethod: Record<string, number>;
  productTotals: { name: string; quantity: number; total: number }[];
  sales: Sale[];
}

export async function buildSalesReport(from: string, to: string): Promise<SalesReport> {
  const sales = await listSales(from, to);
  const byMethod: Record<string, number> = { cash: 0, pix: 0, card_debit: 0, card_credit: 0 };
  let total = 0;

  for (const s of sales) {
    total += Number(s.total);
    for (const p of s.payments ?? []) {
      byMethod[p.method] = (byMethod[p.method] ?? 0) + Number(p.amount);
    }
  }

  // Most-sold products in the period come from comanda items of sold comandas
  const comandaIds = sales.map((s) => s.comanda_id).filter(Boolean) as string[];
  const productTotals: { name: string; quantity: number; total: number }[] = [];
  if (comandaIds.length > 0) {
    const { data: items, error } = await supabase
      .from('comanda_items')
      .select('product_name, quantity, total, comanda_id')
      .in('comanda_id', comandaIds);
    if (error) throw new Error('Erro ao carregar itens vendidos: ' + error.message);
    const map = new Map<string, { name: string; quantity: number; total: number }>();
    const list: { name: string; quantity: number; total: number }[] = [];
    for (const it of items ?? []) {
      const cur = map.get(it.product_name) ?? { name: it.product_name, quantity: 0, total: 0 };
      cur.quantity += Number(it.quantity);
      cur.total += Number(it.total);
      map.set(it.product_name, cur);
    }
    for (const entry of map.values()) list.push(entry);
    list.sort((a, b) => b.quantity - a.quantity);
    productTotals.push(...list);
  }

  return { count: sales.length, total, byMethod, productTotals, sales };
}

export function defaultRange(period: 'day' | 'week' | 'month' | 'year'): { from: string; to: string } {
  const now = new Date();
  const to = now.toISOString();
  const from = new Date(now);
  switch (period) {
    case 'day': from.setDate(now.getDate() - 1); break;
    case 'week': from.setDate(now.getDate() - 7); break;
    case 'month': from.setMonth(now.getMonth() - 1); break;
    case 'year': from.setFullYear(now.getFullYear() - 1); break;
  }
  return { from: from.toISOString(), to };
}

export function customRange(dateFrom: string, dateTo: string): { from: string; to: string } {
  return {
    from: new Date(dateFrom + 'T00:00:00').toISOString(),
    to: new Date(dateTo + 'T23:59:59').toISOString(),
  };
}
