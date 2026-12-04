import { supabase } from '../lib/supabase';

export interface DashboardSummary {
  sales_total: number;
  sales_count: number;
  /** Recebido por forma de pagamento (código -> valor líquido, sem troco). */
  by_method: Record<string, number>;
  open_comandas: number;
  closed_today: number;
}

export interface LowStockProduct { id: string; name: string; current_stock: number; min_stock: number; unit: string }

/** Totais do dia calculados no banco (não baixa as vendas para somar no navegador). */
export async function getDashboardSummary(dayStart: Date): Promise<DashboardSummary> {
  const { data, error } = await supabase.rpc('dashboard_summary', { p_day_start: dayStart.toISOString() });
  if (error) return legacySummary(dayStart, error.message);
  const s = (data ?? {}) as Partial<DashboardSummary>;
  return {
    sales_total: Number(s.sales_total ?? 0),
    sales_count: Number(s.sales_count ?? 0),
    by_method: s.by_method ?? {},
    open_comandas: Number(s.open_comandas ?? 0),
    closed_today: Number(s.closed_today ?? 0),
  };
}

/** Plano B enquanto a função dashboard_summary não existe no banco (migration não aplicada). */
async function legacySummary(dayStart: Date, reason: string): Promise<DashboardSummary> {
  const since = dayStart.toISOString();
  const [sales, comandas] = await Promise.all([
    supabase.from('sales').select('total, payments').gte('created_at', since),
    supabase.from('comandas').select('status, closed_at').or(`status.in.(open,awaiting_payment),closed_at.gte.${since}`),
  ]);
  if (sales.error || comandas.error) throw new Error('Erro ao carregar o resumo do dia: ' + (sales.error?.message ?? comandas.error?.message ?? reason));
  const by_method: Record<string, number> = {};
  for (const s of sales.data ?? []) for (const p of s.payments ?? []) by_method[p.method] = (by_method[p.method] ?? 0) + Number(p.amount);
  const rows = comandas.data ?? [];
  return {
    sales_total: (sales.data ?? []).reduce((a, s) => a + Number(s.total), 0),
    sales_count: sales.data?.length ?? 0,
    by_method,
    open_comandas: rows.filter((c) => c.status === 'open' || c.status === 'awaiting_payment').length,
    closed_today: rows.filter((c) => c.status === 'closed').length,
  };
}

export async function listLowStock(): Promise<LowStockProduct[]> {
  const { data, error } = await supabase
    .from('products').select('id, name, current_stock, min_stock, unit')
    .eq('active', true).eq('track_stock', true).order('name');
  if (error) throw new Error('Erro ao carregar o estoque: ' + error.message);
  return (data ?? []).filter((p) => Number(p.current_stock) <= Number(p.min_stock));
}

/** Avisa quando algo que muda os números do painel é alterado (agrupa rajadas de eventos). */
export function subscribeDashboard(onChange: () => void): () => void {
  let timer: number | undefined;
  const fire = () => { window.clearTimeout(timer); timer = window.setTimeout(onChange, 500); };
  const channel = supabase.channel('dashboard-updates');
  for (const table of ['sales', 'comandas', 'cash_sessions', 'cash_movements', 'products']) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, fire);
  }
  channel.subscribe();
  return () => { window.clearTimeout(timer); void supabase.removeChannel(channel); };
}