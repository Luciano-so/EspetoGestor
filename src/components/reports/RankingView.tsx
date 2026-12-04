import { useMemo, useState } from 'react';
import { Medal } from 'lucide-react';
import { formatCurrency } from '../../lib/format';
import { usePagination } from '../../lib/usePagination';
import { Pagination } from '../ui/Pagination';
import type { RankingRow } from '../../services/reportService';

type SortBy = 'quantity' | 'total';
const MEDAL = ['text-amber-500', 'text-zinc-400', 'text-orange-700'];

/** Ranking dos itens mais pedidos no período, com barra proporcional. Ordena por quantidade ou por valor. */
export function RankingView({ rows }: { rows: RankingRow[] }) {
  const [sortBy, setSortBy] = useState<SortBy>('quantity');
  const sorted = useMemo(() => [...rows].sort((a, b) => b[sortBy] - a[sortBy]), [rows, sortBy]);
  const pg = usePagination(sorted, { initialSize: 10, resetKey: sortBy, storageKey: 'espeto.report.ranking.pageSize' });
  const start = (pg.page - 1) * pg.pageSize;
  if (rows.length === 0) return <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-10">Nenhum item vendido no período selecionado.</p>;
  const max = sorted[0][sortBy] || 1;
  const btn = (active: boolean) => `rounded-lg px-3 py-2 text-sm font-semibold ${active ? 'bg-orange-600 text-white' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200'}`;

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-center gap-2">
        <span className="text-xs text-zinc-500 dark:text-zinc-400">Ordenar por</span>
        <button type="button" className={btn(sortBy === 'quantity')} aria-pressed={sortBy === 'quantity'} onClick={() => setSortBy('quantity')}>Mais pedidos</button>
        <button type="button" className={btn(sortBy === 'total')} aria-pressed={sortBy === 'total'} onClick={() => setSortBy('total')}>Maior faturamento</button>
        <span className="ml-auto text-xs text-zinc-500 dark:text-zinc-400">{rows.length} itens diferentes</span>
      </div>
      <ol className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {sorted.map((r, i) => (
          <li key={r.name} className={`py-2.5 ${i >= start && i < start + pg.pageSize ? '' : 'hidden print:block'}`}>
            <div className="flex items-center gap-3">
              <span className="w-8 shrink-0 text-center text-sm font-black tabular-nums text-zinc-500 dark:text-zinc-400">
                {i < 3 ? <Medal size={20} className={`mx-auto ${MEDAL[i]}`} aria-label={`${i + 1}º lugar`} /> : `${i + 1}º`}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-zinc-900 dark:text-white" title={r.name}>{r.name}</p>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                  <div className="h-full rounded-full bg-orange-500" style={{ width: `${Math.max(2, (r[sortBy] / max) * 100)}%` }} />
                </div>
              </div>
              <div className="shrink-0 text-right leading-tight">
                <p className="text-base font-extrabold tabular-nums text-orange-600 dark:text-orange-400">{r.quantity}×</p>
                <p className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">{formatCurrency(r.total)}</p>
              </div>
            </div>
          </li>
        ))}
      </ol>
      <div className="print:hidden"><Pagination page={pg.page} pageSize={pg.pageSize} total={pg.total} onPage={pg.setPage} onPageSize={pg.setPageSize} sizes={[10, 25, 50]} itemLabel="itens" /></div>
    </div>
  );
}
