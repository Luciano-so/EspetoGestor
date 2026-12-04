import { formatCurrency, formatDateTime } from '../../lib/format';
import { paymentLabel } from '../../lib/payments';
import type { CashSession } from '../../lib/types';
import type { StockReportRow } from '../../services/reportService';

/** Caixas do período, com o vendido por forma de pagamento e o resultado. */
export function CashReportView({ sessions }: { sessions: CashSession[] }) {
  if (sessions.length === 0) return <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-10">Nenhum caixa no período selecionado.</p>;
  return (
    <ul className="space-y-3">
      {sessions.map((s) => {
        const diff = s.difference != null ? Number(s.difference) : null;
        const sold = Object.values(s.methods ?? {}).reduce((a, v) => a + Number(v), 0);
        const result = sold - Number(s.total_expenses) - Number(s.total_withdrawals);
        return (
          <li key={s.id} className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-3 text-sm space-y-1">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="font-medium text-zinc-900 dark:text-white">{s.status === 'open' ? 'Aberto' : 'Fechado'} — {formatDateTime(s.opened_at)}</span>
              <span className={diff != null && diff !== 0 ? 'text-red-500 font-medium' : 'text-zinc-500 dark:text-zinc-400'}>
                {diff == null ? 'Em aberto' : `Diferença de fechamento: ${formatCurrency(diff)}`}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 text-zinc-600 dark:text-zinc-400">
              {Object.entries(s.methods ?? {}).map(([code, value]) => (
                <span key={code}>{paymentLabel(code)}: <strong className="text-zinc-900 dark:text-white">{formatCurrency(value)}</strong></span>
              ))}
              <span>Entradas: <strong className="text-zinc-900 dark:text-white">{formatCurrency(s.total_entries)}</strong></span>
              <span>Retiradas: <strong className="text-zinc-900 dark:text-white">{formatCurrency(s.total_withdrawals)}</strong></span>
              <span>Despesas: <strong className="text-zinc-900 dark:text-white">{formatCurrency(s.total_expenses)}</strong></span>
              <span>Resultado: <strong className="text-zinc-900 dark:text-white">{formatCurrency(result)}</strong></span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Saldo atual de cada produto e se está abaixo do mínimo. */
export function StockReportView({ rows }: { rows: StockReportRow[] }) {
  return (
    <section>
      <h3 className="font-semibold text-sm text-zinc-900 dark:text-white mb-2">Estoque atual</h3>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-zinc-500 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-700">
            <th scope="col" className="py-2 font-medium">Produto</th>
            <th scope="col" className="py-2 font-medium text-right">Atual</th>
            <th scope="col" className="py-2 font-medium text-right">Mínimo</th>
            <th scope="col" className="py-2 font-medium">Situação</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
          {rows.map((p) => (
            <tr key={p.id}>
              <td className="py-2">{p.name}{!p.active && ' (inativo)'}</td>
              <td className="py-2 text-right">{p.current_stock} {p.unit}</td>
              <td className="py-2 text-right text-zinc-500 dark:text-zinc-400">{p.min_stock}</td>
              <td className="py-2">
                {p.current_stock <= p.min_stock
                  ? <span className="text-amber-600 font-medium">Abaixo do mínimo</span>
                  : <span className="text-emerald-600">OK</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
