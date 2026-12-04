import { supabase } from '../lib/supabase';
import type { CashSession, SalePayment } from '../lib/types';

export interface ReportSale {
  id: string;
  created_at: string;
  total: number;
  payments: SalePayment[];
}

export interface SalesReport {
  count: number;
  total: number;
  /** Recebido por forma de pagamento (código -> valor líquido, sem troco). */
  byMethod: Record<string, number>;
  productTotals: { name: string; quantity: number; total: number }[];
  sales: ReportSale[];
}

export interface StockReportRow {
  id: string;
  name: string;
  current_stock: number;
  min_stock: number;
  unit: string;
  active: boolean;
}

/** As somas são feitas no banco (função report_sales), só para administradores. */
export async function buildSalesReport(from: string, to: string): Promise<SalesReport> {
  const { data, error } = await supabase.rpc('report_sales', { p_from: from, p_to: to });
  if (error) throw new Error('Erro ao gerar o relatório de vendas: ' + error.message);
  const r = (data ?? {}) as {
    count?: number; total?: number; by_method?: Record<string, number>;
    products?: { name: string; quantity: number; total: number }[]; sales?: ReportSale[];
  };
  return {
    count: Number(r.count ?? 0),
    total: Number(r.total ?? 0),
    byMethod: r.by_method ?? {},
    productTotals: (r.products ?? []).map((p) => ({ name: p.name, quantity: Number(p.quantity), total: Number(p.total) })),
    sales: r.sales ?? [],
  };
}

export async function listCashReport(from: string, to: string): Promise<CashSession[]> {
  const { data, error } = await supabase.rpc('cash_sessions_with_methods', { p_from: from, p_to: to, p_limit: 200 });
  if (error) throw new Error('Erro ao carregar caixas: ' + error.message);
  return (data ?? []) as CashSession[];
}

export async function listStockReport(): Promise<StockReportRow[]> {
  const { data, error } = await supabase.from('products').select('id, name, current_stock, min_stock, unit, active').is('deleted_at', null).order('name');
  if (error) throw new Error('Erro ao carregar estoque: ' + error.message);
  return (data ?? []) as StockReportRow[];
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
