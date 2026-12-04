import { useEffect, useState } from 'react';
import {
  DollarSign, TrendingUp, Banknote, QrCode, CreditCard, Package,
  Coins, Receipt, AlertTriangle, Lock, LockOpen, Loader2,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatCurrency, formatDateTime } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import type { CashSession } from '../lib/types';

interface DashboardData {
  totalSoldToday: number;
  salesCountToday: number;
  openComandas: number;
  closedComandasToday: number;
  cashReceived: number;
  pixReceived: number;
  cardDebitReceived: number;
  cardCreditReceived: number;
  lowStockProducts: { id: string; name: string; current_stock: number; min_stock: number; unit: string }[];
}

function startOfToday(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [session, setSession] = useState<CashSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const today = startOfToday();
      setError(null);

      const [salesRes, comandasRes, lowStockRes, sessionRes] = await Promise.all([
        supabase.from('sales').select('total, payments').gte('created_at', today),
        supabase.from('comandas').select('id, status, closed_at, opened_at')
          .or(`status.in.(open,awaiting_payment),closed_at.gte.${today}`),
        supabase
          .from('products')
          .select('id, name, current_stock, min_stock, unit')
          .eq('active', true)
          .eq('track_stock', true)
          .order('name'),
        supabase.from('cash_sessions').select('*').eq('status', 'open').maybeSingle(),
      ]);

      if (salesRes.error) throw new Error(salesRes.error.message);
      if (comandasRes.error) throw new Error(comandasRes.error.message);
      if (lowStockRes.error) throw new Error(lowStockRes.error.message);

      const sales = salesRes.data ?? [];
      const comandas = comandasRes.data ?? [];

      let cash = 0, pix = 0, debit = 0, credit = 0;
      for (const s of sales) {
        for (const p of s.payments ?? []) {
          if (p.method === 'cash') cash += Number(p.amount);
          else if (p.method === 'pix') pix += Number(p.amount);
          else if (p.method === 'card_debit') debit += Number(p.amount);
          else if (p.method === 'card_credit') credit += Number(p.amount);
        }
      }

      setData({
        totalSoldToday: sales.reduce((acc, s) => acc + Number(s.total), 0),
        salesCountToday: sales.length,
        openComandas: comandas.filter((c) => c.status === 'open' || c.status === 'awaiting_payment').length,
        closedComandasToday: comandas.filter(
          (c) => (c.status === 'closed') && c.closed_at && new Date(c.closed_at) >= new Date(today),
        ).length,
        cashReceived: cash,
        pixReceived: pix,
        cardDebitReceived: debit,
        cardCreditReceived: credit,
        lowStockProducts: (lowStockRes.data ?? []).filter((p) => Number(p.current_stock) <= Number(p.min_stock)),
      });
      setSession((sessionRes.data as CashSession) ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dashboard');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    const sub = supabase
      .channel('dashboard-updates')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(sub); };
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-zinc-500">
        <Loader2 className="animate-spin mr-2" size={20} /> Carregando…
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400 px-4 py-3 text-sm">
        {error ?? 'Erro ao carregar dados'}
      </div>
    );
  }

  const cardReceived = data.cardDebitReceived + data.cardCreditReceived;
  const cards = [
    { label: 'Total vendido hoje', value: formatCurrency(data.totalSoldToday), icon: TrendingUp, color: 'text-emerald-600 bg-emerald-100' },
    { label: 'Comandas abertas', value: String(data.openComandas), icon: Receipt, color: 'text-orange-600 bg-orange-100' },
    { label: 'Comandas fechadas hoje', value: String(data.closedComandasToday), icon: Receipt, color: 'text-blue-600 bg-blue-100' },
    { label: `Vendas hoje: ${data.salesCountToday}`, value: formatCurrency(data.totalSoldToday), icon: DollarSign, color: 'text-teal-600 bg-teal-100' },
  ];

  const paymentCards = [
    { label: 'Recebido em dinheiro', value: data.cashReceived, icon: Banknote, color: 'text-emerald-600' },
    { label: 'Recebido em PIX', value: data.pixReceived, icon: QrCode, color: 'text-sky-600' },
    { label: 'Recebido em cartão', value: cardReceived, icon: CreditCard, color: 'text-violet-600' },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {cards.map((c) => (
          <div key={c.label} className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 shadow-sm">
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 ${c.color.split(' ')[1]}`}>
              <c.icon size={18} className={c.color.split(' ')[0]} />
            </div>
            <p className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-white">{c.value}</p>
            <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        {paymentCards.map((c) => (
          <div key={c.label} className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 shadow-sm flex items-center gap-3">
            <c.icon size={22} className={c.color} />
            <div>
              <p className="text-lg font-bold text-zinc-900 dark:text-white">{formatCurrency(c.value)}</p>
              <p className="text-xs text-zinc-500">{c.label}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-5 shadow-sm">
        <div className="flex items-center gap-3 mb-3">
          {session ? <LockOpen size={20} className="text-emerald-600" /> : <Lock size={20} className="text-red-500" />}
          <h2 className="font-semibold text-zinc-900 dark:text-white">Situação do caixa</h2>
        </div>
        {session ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <div>
              <p className="text-zinc-500">Caixa aberto em</p>
              <p className="font-medium text-zinc-900 dark:text-white">{formatDateTime(session.opened_at)}</p>
            </div>
            <div>
              <p className="text-zinc-500">Fundo inicial</p>
              <p className="font-medium text-zinc-900 dark:text-white">{formatCurrency(session.opening_amount)}</p>
            </div>
            <div>
              <p className="text-zinc-500">Vendas em dinheiro nesta sessão</p>
              <p className="font-medium text-zinc-900 dark:text-white">{formatCurrency(session.total_sales_cash)}</p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Nenhum caixa aberto no momento. Abra o caixa no menu <strong>Caixa</strong> para começar a vender.
          </p>
        )}
      </div>

      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-5 shadow-sm">
        <div className="flex items-center gap-3 mb-3">
          <Coins size={20} className="text-orange-600" />
          <h2 className="font-semibold text-zinc-900 dark:text-white">Produtos com estoque baixo</h2>
          {data.lowStockProducts.length > 0 && (
            <span className="flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-100 rounded-full px-2.5 py-1">
              <AlertTriangle size={12} /> {data.lowStockProducts.length}
            </span>
          )}
        </div>
        {data.lowStockProducts.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Nenhum produto abaixo do estoque mínimo.</p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.lowStockProducts.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-zinc-800 dark:text-zinc-200 font-medium">{p.name}</span>
                <span className="text-amber-700 bg-amber-50 dark:bg-amber-900/30 dark:text-amber-400 rounded-full px-2.5 py-0.5 text-xs font-semibold">
                  {p.current_stock} {p.unit} (mín: {p.min_stock})
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-xs text-zinc-400">
        Dados atualizados automaticamente • {user?.name}
      </p>
    </div>
  );
}
