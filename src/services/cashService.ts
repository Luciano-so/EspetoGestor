import { supabase } from '../lib/supabase';
import type { CashMovement, CashMovementType, CashSession } from '../lib/types';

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
  const { data, error } = await supabase
    .from('cash_sessions')
    .select('*')
    .order('opened_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error('Erro ao carregar caixas: ' + error.message);
  return data ?? [];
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
  type: Exclude<CashMovementType, 'sale_cash' | 'sale_pix' | 'sale_card_debit' | 'sale_card_credit'>;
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

export function computeSessionTotals(session: CashSession, movements: CashMovement[]) {
  const totals = {
    sales_cash: 0,
    sales_pix: 0,
    sales_card_debit: 0,
    sales_card_credit: 0,
    entries: 0,
    withdrawals: 0,
    expenses: 0,
  };
  for (const m of movements) {
    switch (m.type) {
      case 'sale_cash': totals.sales_cash += Number(m.amount); break;
      case 'sale_pix': totals.sales_pix += Number(m.amount); break;
      case 'sale_card_debit': totals.sales_card_debit += Number(m.amount); break;
      case 'sale_card_credit': totals.sales_card_credit += Number(m.amount); break;
      case 'entry': totals.entries += Number(m.amount); break;
      case 'withdrawal': totals.withdrawals += Number(m.amount); break;
      case 'expense': totals.expenses += Number(m.amount); break;
    }
  }
  const expectedCash =
    Number(session.opening_amount) + totals.sales_cash + totals.entries - totals.withdrawals - totals.expenses;
  return { ...totals, expectedCash };
}

export async function closeCashSession(input: {
  sessionId: string;
  countedAmount: number;
  expectedAmount: number;
  userId: string;
}): Promise<{ difference: number }> {
  const difference = Number((input.countedAmount - input.expectedAmount).toFixed(2));
  const { error } = await supabase
    .from('cash_sessions')
    .update({
      status: 'closed',
      closing_amount: input.countedAmount,
      expected_amount: input.expectedAmount,
      difference,
      closed_by: input.userId,
      closed_at: new Date().toISOString(),
    })
    .eq('id', input.sessionId);
  if (error) throw new Error('Erro ao fechar caixa: ' + error.message);
  return { difference };
}
