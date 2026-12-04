import { formatCurrency, formatDateTime } from '../../lib/format';
import { paymentLabel } from '../../lib/payments';
import type { CashSession } from '../../lib/types';
import { usePagination } from '../../lib/usePagination';
import { Pagination } from '../ui/Pagination';

function diffClass(diff: number | null): string {
  if (diff == null) return 'text-zinc-500 dark:text-zinc-400';
  return Math.abs(diff) < 0.01 ? 'text-emerald-600' : 'text-red-500';
}

/** Histórico de caixas, com o vendido por forma de pagamento em cada um. */
export function SessionHistoryList({ sessions }: { sessions: CashSession[] }) {
  const pg = usePagination(sessions, { initialSize: 10, storageKey: 'espeto.cash.history.pageSize' });
  if (sessions.length === 0) return <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-14">Nenhum caixa registrado ainda.</p>;
  return (
    <div className="space-y-3">
    <ul className="space-y-3">
      {pg.pageItems.map((s) => {
        const diff = s.difference != null ? Number(s.difference) : null;
        return (
          <li key={s.id} className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-3">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.status === 'open'
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300'}`}>
                {s.status === 'open' ? 'Aberto' : 'Fechado'}
              </span>
              <span className="text-sm text-zinc-600 dark:text-zinc-400">{formatDateTime(s.opened_at)} {s.closed_at ? `→ ${formatDateTime(s.closed_at)}` : ''}</span>
              <div className="ml-auto text-right">
                <p className="text-sm font-bold text-zinc-900 dark:text-white">Esperado: {formatCurrency(s.expected_amount ?? 0)}</p>
                <p className={`text-xs font-medium ${diffClass(diff)}`}>{diff == null ? 'Em aberto' : `Diferença: ${formatCurrency(diff)}`}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-xs">
              {Object.entries(s.methods ?? {}).map(([code, value]) => (
                <span key={code} className="rounded bg-zinc-50 dark:bg-zinc-800/60 px-2 py-1.5 text-zinc-600 dark:text-zinc-400">
                  {paymentLabel(code)}: <strong className="text-zinc-900 dark:text-white">{formatCurrency(value)}</strong>
                </span>
              ))}
            </div>
            <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap gap-x-4">
              <span>Entradas: {formatCurrency(s.total_entries)}</span>
              <span>Retiradas: {formatCurrency(s.total_withdrawals)}</span>
              <span>Despesas: {formatCurrency(s.total_expenses)}</span>
              <span>Contado: {s.closing_amount != null ? formatCurrency(s.closing_amount) : '—'}</span>
            </div>
          </li>
        );
      })}
    </ul>
    <Pagination page={pg.page} pageSize={pg.pageSize} total={pg.total} onPage={pg.setPage} onPageSize={pg.setPageSize} sizes={[10, 25, 50]} itemLabel="caixas" />
    </div>
  );
}
