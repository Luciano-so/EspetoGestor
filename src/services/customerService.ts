import { supabase } from '../lib/supabase';
import type { Customer, LoyaltyTransaction } from '../lib/types';

export async function listCustomers(search = ''): Promise<Customer[]> {
  let q = supabase.from('customers').select('*').eq('active', true).order('name').limit(300);
  const s = search.trim();
  if (s) {
    const digits = s.replace(/\D/g, '');
    q = digits.length >= 3 && digits.length === s.replace(/[\s()+-]/g, '').length
      ? q.like('phone', `%${digits}%`)
      : q.ilike('name', `%${s.replace(/[%_]/g, '')}%`);
  }
  const { data, error } = await q;
  if (error) throw new Error('Erro ao carregar clientes: ' + error.message);
  return (data ?? []) as Customer[];
}

export function normalizePhone(phone: string): string | null {
  const d = phone.replace(/\D/g, '');
  return d || null;
}

export async function saveCustomer(input: Partial<Customer> & { name: string }): Promise<Customer> {
  const row = {
    name: input.name.trim(),
    phone: normalizePhone(input.phone ?? ''),
    email: input.email?.trim() || null,
    birthday: input.birthday || null,
    address: input.address?.trim() || null,
    notes: input.notes?.trim() || null,
  };
  if (!row.name) throw new Error('Informe o nome do cliente');
  const res = input.id
    ? await supabase.from('customers').update(row).eq('id', input.id).select().single()
    : await supabase.from('customers').insert(row).select().single();
  if (res.error) {
    if (res.error.code === '23505') throw new Error('Já existe um cliente com este telefone');
    throw new Error('Erro ao salvar cliente: ' + res.error.message);
  }
  return res.data as Customer;
}

export async function deactivateCustomer(id: string): Promise<void> {
  const { error } = await supabase.from('customers').update({ active: false }).eq('id', id);
  if (error) throw new Error('Erro ao remover cliente: ' + error.message);
}

export async function getCustomerHistory(id: string): Promise<{
  loyalty: LoyaltyTransaction[];
  comandas: { id: string; label: string | null; status: string; opened_at: string; sales: { total: number }[] | { total: number } | null }[];
}> {
  const [l, c] = await Promise.all([
    supabase.from('loyalty_transactions').select('*').eq('customer_id', id).order('created_at', { ascending: false }).limit(100),
    supabase.from('comandas').select('id, label, status, opened_at, sales(total)').eq('customer_id', id).order('opened_at', { ascending: false }).limit(100),
  ]);
  if (l.error) throw new Error(l.error.message);
  if (c.error) throw new Error(c.error.message);
  return { loyalty: (l.data ?? []) as LoyaltyTransaction[], comandas: (c.data ?? []) as never };
}


export type CustomerSortKey = 'name' | 'loyalty_stamps' | 'created_at';
export type CustomerListFilter = 'all' | 'reward' | 'birthday';

/** Uma página de clientes (filtro, busca e ordenação feitos no banco) mais o total para paginar. */
export async function queryCustomers(opts: {
  search: string;
  filter: CustomerListFilter;
  stampsNeeded: number;
  sort: CustomerSortKey;
  ascending: boolean;
  page: number;
  pageSize: number;
}): Promise<{ rows: Customer[]; total: number }> {
  let q = supabase.from('customers').select('*', { count: 'exact' }).eq('active', true);
  const s = opts.search.trim().replace(/[%_,()]/g, '');
  if (s) {
    const digits = s.replace(/\D/g, '');
    q = digits.length >= 3 && digits.length === s.replace(/[\s()+-]/g, '').length ? q.like('phone', `%${digits}%`) : q.ilike('name', `%${s}%`);
  }
  if (opts.filter === 'reward') q = q.gte('loyalty_stamps', opts.stampsNeeded);
  if (opts.filter === 'birthday') q = q.eq('birthday_month', new Date().getMonth() + 1);
  const from = (opts.page - 1) * opts.pageSize;
  const { data, error, count } = await q
    .order(opts.sort, { ascending: opts.ascending })
    .order('name', { ascending: true })
    .range(from, from + opts.pageSize - 1);
  if (error) throw new Error('Erro ao carregar clientes: ' + error.message);
  return { rows: (data ?? []) as Customer[], total: count ?? 0 };
}

/** Totais dos cartões de resumo (cada contagem é independente: se uma falhar, vira 0). */
export async function customerCounts(stampsNeeded: number): Promise<{ all: number; reward: number; birthday: number }> {
  const base = () => supabase.from('customers').select('id', { count: 'exact', head: true }).eq('active', true);
  const [all, reward, birthday] = await Promise.all([
    base(),
    base().gte('loyalty_stamps', stampsNeeded),
    base().eq('birthday_month', new Date().getMonth() + 1),
  ]);
  return { all: all.count ?? 0, reward: reward.count ?? 0, birthday: birthday.count ?? 0 };
}