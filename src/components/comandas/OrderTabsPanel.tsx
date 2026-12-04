import type { ReactNode } from 'react';
import { Plus, Receipt, Send } from 'lucide-react';
import { formatCurrency } from '../../lib/format';
import type { Bill } from '../../services/comandaService';

export type OrderTab = 'new' | 'sent' | 'bill';

/** Abas Novo pedido / Enviados / Conta, com o total da aba no rodapé. */
export function OrderTabsPanel({ tab, onTab, draftCount, draftTotal, sentCount, bill, children }: {
  tab: OrderTab;
  onTab: (tab: OrderTab) => void;
  draftCount: number;
  draftTotal: number;
  sentCount: number;
  bill: Bill;
  children: ReactNode;
}) {
  const tabs: { key: OrderTab; label: string; icon: ReactNode; count: number | null }[] = [
    { key: 'new', label: 'Novo pedido', icon: <Plus size={15} />, count: draftCount },
    { key: 'sent', label: 'Enviados', icon: <Send size={15} />, count: sentCount },
    { key: 'bill', label: 'Conta', icon: <Receipt size={15} />, count: null },
  ];
  const hasExtras = bill.serviceFeeEnabled || bill.discount > 0 || bill.deliveryFee > 0;

  return (
    <section className="flex flex-col min-w-0 rounded-2xl border border-zinc-200 dark:border-zinc-700 overflow-hidden">
      <div role="tablist" className="flex border-b border-zinc-200 dark:border-zinc-800 text-sm">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => onTab(t.key)}
            className={`flex-1 flex items-center justify-center gap-1 px-1.5 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors ${tab === t.key
              ? 'border-orange-600 text-orange-600 dark:text-orange-400'
              : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'}`}>
            {t.icon}{t.label}
            {t.count !== null && t.count > 0 && (
              <span className={`rounded-full px-1.5 text-[11px] font-bold ${t.key === 'new' ? 'bg-amber-500 text-white' : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200'}`}>{t.count}</span>
            )}
          </button>
        ))}
      </div>
      <div className={`flex-1 overflow-y-auto max-h-[50vh] thin-scroll ${tab === 'new' && draftCount > 0 ? 'bg-amber-50/60 dark:bg-amber-500/5' : ''}`}>{children}</div>
      <div className="flex items-center justify-between px-4 py-3 bg-zinc-50 dark:bg-zinc-800/50 border-t border-zinc-200 dark:border-zinc-800">
        {tab === 'new' ? (
          <>
            <span className="text-sm text-zinc-500 dark:text-zinc-400">Novo pedido</span>
            <span className="text-lg font-bold text-zinc-900 dark:text-white tabular-nums">{formatCurrency(draftTotal)}</span>
          </>
        ) : (
          <>
            <span className="text-sm text-zinc-500 dark:text-zinc-400">Total{hasExtras && <span className="block text-[11px]">com taxas/desconto</span>}</span>
            <span className="text-2xl font-bold text-zinc-900 dark:text-white tabular-nums">{formatCurrency(bill.total)}</span>
          </>
        )}
      </div>
    </section>
  );
}
