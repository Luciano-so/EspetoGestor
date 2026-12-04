import { Loader2 } from 'lucide-react';
import { CashStatusCard, LowStockCard, PaymentBreakdown, SummaryCards } from '../components/dashboard/DashboardCards';
import { useDashboard } from '../components/dashboard/useDashboard';
import { useAuth } from '../context/AuthContext';

/** Painel inicial: números do dia, formas de pagamento, caixa e estoque baixo. */
export function DashboardPage() {
  const { user } = useAuth();
  const { summary, lowStock, session, loading, error } = useDashboard();

  if (loading) {
    return <div className="flex items-center justify-center py-24 text-zinc-500 dark:text-zinc-400"><Loader2 className="animate-spin mr-2" size={20} /> Carregando…</div>;
  }
  if (error || !summary) {
    return (
      <div role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400 px-4 py-3 text-sm">
        {error ?? 'Erro ao carregar dados'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SummaryCards summary={summary} />
      <PaymentBreakdown byMethod={summary.by_method} />
      <CashStatusCard session={session} />
      <LowStockCard products={lowStock} />
      <p className="text-xs text-zinc-500 dark:text-zinc-400">Dados atualizados automaticamente • {user?.name}</p>
    </div>
  );
}
