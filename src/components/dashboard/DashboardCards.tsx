import { AlertTriangle, Banknote, Coins, CreditCard, Lock, LockOpen, QrCode, Receipt, TrendingUp, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { formatCurrency, formatDateTime } from '../../lib/format';
import { isCashMethod, paymentLabel } from '../../lib/payments';
import type { CashSession } from '../../lib/types';
import type { DashboardSummary, LowStockProduct } from '../../services/dashboardService';

const card = 'bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm';

function StatCard({ label, value, icon: Icon, tone }: { label: string; value: string; icon: LucideIcon; tone: string }) {
  return (
    <div className={`${card} p-4`}>
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 ${tone}`}><Icon size={18} /></div>
      <p className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-white">{value}</p>
      <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">{label}</p>
    </div>
  );
}

/** Quatro números principais do dia. */
export function SummaryCards({ summary }: { summary: DashboardSummary }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <StatCard label="Total vendido hoje" value={formatCurrency(summary.sales_total)} icon={TrendingUp} tone="text-emerald-600 bg-emerald-100 dark:bg-emerald-500/15" />
      <StatCard label="Vendas hoje" value={String(summary.sales_count)} icon={Receipt} tone="text-teal-600 bg-teal-100 dark:bg-teal-500/15" />
      <StatCard label="Comandas abertas" value={String(summary.open_comandas)} icon={Receipt} tone="text-orange-600 bg-orange-100 dark:bg-orange-500/15" />
      <StatCard label="Comandas fechadas hoje" value={String(summary.closed_today)} icon={Receipt} tone="text-blue-600 bg-blue-100 dark:bg-blue-500/15" />
    </div>
  );
}

function methodIcon(code: string): LucideIcon {
  if (isCashMethod(code)) return Banknote;
  if (code === 'pix') return QrCode;
  if (code.startsWith('card')) return CreditCard;
  return Wallet;
}

/** Recebido hoje por forma de pagamento (qualquer forma cadastrada). */
export function PaymentBreakdown({ byMethod }: { byMethod: Record<string, number> }) {
  const entries = Object.entries(byMethod);
  if (entries.length === 0) return null;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
      {entries.map(([code, value]) => {
        const Icon = methodIcon(code);
        return (
          <div key={code} className={`${card} p-4 flex items-center gap-3`}>
            <Icon size={22} className="text-orange-600" />
            <div>
              <p className="text-lg font-bold text-zinc-900 dark:text-white">{formatCurrency(value)}</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Recebido em {paymentLabel(code)}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Situação do caixa (aberto ou não). */
export function CashStatusCard({ session }: { session: CashSession | null }) {
  return (
    <section className={`${card} p-5`}>
      <div className="flex items-center gap-3 mb-3">
        {session ? <LockOpen size={20} className="text-emerald-600" /> : <Lock size={20} className="text-red-500" />}
        <h2 className="font-semibold text-zinc-900 dark:text-white">Situação do caixa</h2>
      </div>
      {session ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div><p className="text-zinc-500 dark:text-zinc-400">Caixa aberto em</p><p className="font-medium text-zinc-900 dark:text-white">{formatDateTime(session.opened_at)}</p></div>
          <div><p className="text-zinc-500 dark:text-zinc-400">Fundo inicial</p><p className="font-medium text-zinc-900 dark:text-white">{formatCurrency(session.opening_amount)}</p></div>
        </div>
      ) : (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Nenhum caixa aberto no momento. Abra o caixa no menu <strong>Caixa</strong> para começar a vender.</p>
      )}
    </section>
  );
}

/** Produtos abaixo do estoque mínimo. */
export function LowStockCard({ products }: { products: LowStockProduct[] }) {
  return (
    <section className={`${card} p-5`}>
      <div className="flex items-center gap-3 mb-3">
        <Coins size={20} className="text-orange-600" />
        <h2 className="font-semibold text-zinc-900 dark:text-white">Produtos com estoque baixo</h2>
        {products.length > 0 && (
          <span className="flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-100 dark:bg-amber-500/15 dark:text-amber-400 rounded-full px-2.5 py-1">
            <AlertTriangle size={12} /> {products.length}
          </span>
        )}
      </div>
      {products.length === 0 ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Nenhum produto abaixo do estoque mínimo.</p>
      ) : (
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {products.map((p) => (
            <li key={p.id} className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-zinc-800 dark:text-zinc-200 font-medium">{p.name}</span>
              <span className="text-amber-700 bg-amber-50 dark:bg-amber-900/30 dark:text-amber-400 rounded-full px-2.5 py-0.5 text-xs font-semibold">
                {p.current_stock} {p.unit} (mín: {p.min_stock})
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
