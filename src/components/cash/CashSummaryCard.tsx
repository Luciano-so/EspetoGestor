import { ArrowDownCircle, ArrowUpCircle, Lock, LockOpen, ShoppingBag } from 'lucide-react';
import { Button } from '../ui/Button';
import { formatCurrency, formatDateTime } from '../../lib/format';
import { paymentLabel } from '../../lib/payments';
import type { CashSession, ManualMovementType } from '../../lib/types';
import type { SessionTotals } from '../../services/cashService';

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-zinc-50 dark:bg-zinc-800/60 p-3">
      <p className="text-xs text-zinc-500 dark:text-zinc-400">{label}</p>
      <p className="font-bold text-zinc-900 dark:text-white mt-0.5">{value}</p>
    </div>
  );
}

/** Resumo do caixa aberto: vendas por forma de pagamento, entradas, saídas e valor esperado em dinheiro. */
export function CashSummaryCard({ session, totals, onMovement, onClose }: {
  session: CashSession;
  totals: SessionTotals;
  onMovement: (type: ManualMovementType) => void;
  onClose: () => void;
}) {
  const methods = Object.entries(totals.salesByMethod);
  return (
    <section className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-4">
        <LockOpen size={18} className="text-emerald-600" />
        <h2 className="font-semibold text-zinc-900 dark:text-white">Caixa aberto</h2>
        <span className="ml-auto text-xs text-zinc-500 dark:text-zinc-400">Aberto em {formatDateTime(session.opened_at)}</span>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Fundo inicial" value={formatCurrency(session.opening_amount)} />
        {methods.map(([code, value]) => <Stat key={code} label={`Vendas em ${paymentLabel(code)}`} value={formatCurrency(value)} />)}
        <Stat label="Entradas" value={formatCurrency(totals.entries)} />
        <Stat label="Retiradas/Sangrias" value={formatCurrency(totals.withdrawals + totals.expenses)} />
        <Stat label="Esperado em dinheiro" value={formatCurrency(totals.expectedCash)} />
        <Stat label="Vendas totais na sessão" value={formatCurrency(totals.totalSales)} />
      </div>
      <div className="flex flex-wrap justify-end gap-2 mt-4">
        <Button variant="outline" size="sm" onClick={() => onMovement('entry')}><ArrowDownCircle size={15} /> Entrada</Button>
        <Button variant="outline" size="sm" onClick={() => onMovement('withdrawal')}><ArrowUpCircle size={15} /> Sangria / Retirada</Button>
        <Button variant="outline" size="sm" onClick={() => onMovement('expense')}><ShoppingBag size={15} /> Despesa</Button>
        <Button variant="danger" size="sm" onClick={onClose}><Lock size={15} /> Fechar caixa</Button>
      </div>
    </section>
  );
}
