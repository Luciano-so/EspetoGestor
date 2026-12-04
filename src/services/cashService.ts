import { supabase } from '../lib/supabase';
import { isCashMethod } from '../lib/payments';
import type { CashMovement, CashSession, ManualMovementType } from '../lib/types';

export async function getOpenSession(): Promise<CashSession | null> {
  const { data, error } = await supabase
    .from('cash_sessions')
    .select('*')
    .eq('status', 'open')
    .order('opened_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error('Erro ao verificar caixa: ' + error.message);
  return data;
}

export async function openCashSession(input: {
  openingAmount: number;
  userId: string;
}): Promise<CashSession> {
  const open = await getOpenSession();
  if (open) throw new Error('Já existe um caixa aberto. Feche-o antes de abrir outro.');

  const { data, error } = await supabase
    .from('cash_sessions')
    .insert({
      opening_amount: input.openingAmount,
      opened_by: input.userId,
      status: 'open',
    })
    .select()
    .single();
  if (error) throw new Error('Erro ao abrir caixa: ' + error.message);
  return data;
}

export async function listSessions(limit = 50): Promise<CashSession[]> {
  const { data, error } = await supabase.rpc('cash_sessions_with_methods', {
    p_from: '1970-01-01T00:00:00Z', p_to: new Date(Date.now() + 86_400_000).toISOString(), p_limit: limit,
  });
  if (!error) return (data ?? []) as CashSession[];

  // Banco ainda sem a função nova (migration não aplicada): usa os totais antigos da sessão
  const legacy = await supabase.from('cash_sessions').select('*').order('opened_at', { ascending: false }).limit(limit);
  if (legacy.error) throw new Error('Erro ao carregar caixas: ' + legacy.error.message);
  return (legacy.data ?? []).map((s) => ({
    ...s,
    methods: {
      cash: Number(s.total_sales_cash), pix: Number(s.total_sales_pix),
      card_debit: Number(s.total_sales_card_debit), card_credit: Number(s.total_sales_card_credit),
    },
  })) as CashSession[];
}
export async function listMovements(sessionId: string): Promise<CashMovement[]> {
  const { data, error } = await supabase
    .from('cash_movements')
    .select('*')
    .eq('session_id', sessionId)
    .order('created_at', { ascending: true });
  if (error) throw new Error('Erro ao carregar movimentações: ' + error.message);
  return data ?? [];
}

export async function listAllMovements(limit = 200): Promise<CashMovement[]> {
  const { data, error } = await supabase
    .from('cash_movements')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error('Erro ao carregar movimentações: ' + error.message);
  return data ?? [];
}

export async function registerManualMovement(input: {
  sessionId: string;
  type: ManualMovementType;
  description: string;
  amount: number;
  userId: string;
}): Promise<void> {
  if (!input.description.trim()) throw new Error('A descrição é obrigatória');
  if (input.amount <= 0) throw new Error('O valor deve ser maior que zero');

  const session = await supabase
    .from('cash_sessions')
    .select('status')
    .eq('id', input.sessionId)
    .maybeSingle()
    .then((r) => r.data);
  if (!session || session.status !== 'open') {
    throw new Error('Não é possível movimentar um caixa fechado');
  }

  const { error } = await supabase.from('cash_movements').insert({
    session_id: input.sessionId,
    type: input.type,
    description: input.description.trim(),
    amount: input.amount,
    user_id: input.userId,
  });
  if (error) throw new Error('Erro ao registrar movimentação: ' + error.message);
}

export interface SessionTotals {
  /** Vendido por forma de pagamento (código -> valor líquido, sem troco). */
  salesByMethod: Record<string, number>;
  /** Vendas recebidas em formas que contam como dinheiro. */
  cashSales: number;
  totalSales: number;
  entries: number;
  withdrawals: number;
  expenses: number;
  expectedCash: number;
}

export function computeSessionTotals(session: CashSession, movements: CashMovement[]): SessionTotals {
  const salesByMethod: Record<string, number> = {};
  let entries = 0, withdrawals = 0, expenses = 0;
  for (const m of movements) {
    const amount = Number(m.amount);
    if (m.type.startsWith('sale_')) {
      const code = m.type.slice(5);
      salesByMethod[code] = (salesByMethod[code] ?? 0) + amount;
    } else if (m.type === 'entry') entries += amount;
    else if (m.type === 'withdrawal') withdrawals += amount;
    else if (m.type === 'expense') expenses += amount;
  }
  const cashSales = Object.entries(salesByMethod).reduce((a, [code, v]) => a + (isCashMethod(code) ? v : 0), 0);
  const totalSales = Object.values(salesByMethod).reduce((a, v) => a + v, 0);
  const expectedCash = Number(session.opening_amount) + cashSales + entries - withdrawals - expenses;
  return { salesByMethod, cashSales, totalSales, entries, withdrawals, expenses, expectedCash };
}
/** O esperado em dinheiro é calculado pelo banco no fechamento. */
export async function closeCashSession(input: { sessionId: string; countedAmount: number; closedAt?: string | null }): Promise<{ difference: number }> {
  const { data, error } = await supabase.rpc('close_cash_session', { p_session_id: input.sessionId, p_counted: input.countedAmount, p_closed_at: input.closedAt ?? null });
  if (error) throw new Error('Erro ao fechar caixa: ' + error.message);
  return { difference: Number((data as { difference: number }).difference) };
}