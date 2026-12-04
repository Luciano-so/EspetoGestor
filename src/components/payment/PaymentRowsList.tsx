import { Plus, X } from 'lucide-react';
import type { PaymentMethodInfo } from '../../lib/payments';
import { paymentIcon } from '../../lib/paymentIcons';
import { paymentShortLabel } from '../../lib/payments';
import type { SalePayment } from '../../lib/types';
import { AmountInput } from '../comandas/AmountInput';

/** Lista de pagamentos: forma (ícones), valor e remover; atalho para trocar todos de uma vez. */
export function PaymentRowsList({ payments, methods, onChange, onRemove, onAdd, onSetAll }: {
  payments: SalePayment[];
  methods: PaymentMethodInfo[];
  onChange: (index: number, patch: Partial<SalePayment>) => void;
  onRemove: (index: number) => void;
  onAdd: () => void;
  onSetAll: (code: string) => void;
}) {
  return (
    <section className="flex flex-col min-h-0">
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">Pagamentos <span className="text-zinc-500 dark:text-zinc-400 font-normal">({payments.length})</span></p>
        {payments.length > 1 && (
          <div className="flex items-center gap-1">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 mr-1">Todos em:</span>
            {methods.map((m) => {
              const Icon = paymentIcon(m.code);
              return (
                <button key={m.code} type="button" onClick={() => onSetAll(m.code)} title={m.label} aria-label={`Todos em ${m.label}`}
                  className="p-1.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-orange-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"><Icon size={15} /></button>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-1.5 overflow-y-auto max-h-[44vh] pr-1 thin-scroll">
        {payments.map((p, i) => (
          <div key={i} className="flex items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/30 p-1.5 pl-2.5">
            <span className="w-5 shrink-0 text-xs font-bold text-zinc-500 dark:text-zinc-400 tabular-nums">{i + 1}</span>
            <div className="flex rounded-lg bg-zinc-200/70 dark:bg-zinc-900 p-0.5">
              {methods.map((m) => {
                const Icon = paymentIcon(m.code);
                const active = p.method === m.code;
                return (
                  <button key={m.code} type="button" onClick={() => onChange(i, { method: m.code })} title={m.label} aria-label={m.label} aria-pressed={active}
                    className={`p-2 rounded-md transition-colors ${active ? 'bg-white dark:bg-zinc-700 text-orange-600 dark:text-orange-400 shadow-sm' : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'}`}>
                    <Icon size={16} />
                  </button>
                );
              })}
            </div>
            <span className="flex-1 min-w-0 truncate text-xs text-zinc-500 dark:text-zinc-400">{paymentShortLabel(p.method)}</span>
            <AmountInput value={Number(p.amount) || 0} onChange={(v) => onChange(i, { amount: v })} label={`Valor do pagamento ${i + 1}`} />
            <button type="button" onClick={() => onRemove(i)} disabled={payments.length === 1} title="Remover pagamento" aria-label={`Remover pagamento ${i + 1}`}
              className="p-1.5 text-zinc-500 dark:text-zinc-400 hover:text-red-500 rounded-lg disabled:invisible"><X size={16} /></button>
          </div>
        ))}
      </div>

      <button type="button" onClick={onAdd}
        className="mt-2 w-full rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 py-2.5 text-sm font-medium text-zinc-500 dark:text-zinc-400 hover:text-orange-600 hover:border-orange-400 transition-colors flex items-center justify-center gap-2">
        <Plus size={15} /> Adicionar pagamento
      </button>
    </section>
  );
}
