import { formatCurrency, formatDateTime } from '../../lib/format';
import { paymentLabel } from '../../lib/payments';
import type { CashSession } from '../../lib/types';
import { DataTable, type Column } from '../ui/DataTable';
import { Pagination } from '../ui/Pagination';
import { usePagination } from '../../lib/usePagination';
import type { StockReportRow } from '../../services/reportService';

/** Caixas do período, com o vendido por forma de pagamento e o resultado. */
export function CashReportView({ sessions }: { sessions: CashSession[] }) {
  const pg = usePagination(sessions, { initialSize: 10, storageKey: 'espeto.report.cash.pageSize' });
  const start = (pg.page - 1) * pg.pageSize;
  if (sessions.length === 0) return <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-10">Nenhum caixa no período selecionado.</p>;
  return (
    <div className="space-y-3">
    <ul className="space-y-3">
      {sessions.map((s, idx) => {
        const diff = s.difference != null ? Number(s.difference) : null;
        const sold = Object.values(s.methods ?? {}).reduce((a, v) => a + Number(v), 0);
        const result = sold - Number(s.total_expenses) - Number(s.total_withdrawals);
        return (
          <li key={s.id} className={`rounded-lg border border-zinc-200 dark:border-zinc-700 p-3 text-sm space-y-1 ${idx >= start && idx < start + pg.pageSize ? '' : 'hidden print:block'}`}>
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
    <div className="print:hidden"><Pagination page={pg.page} pageSize={pg.pageSize} total={pg.total} onPage={pg.setPage} onPageSize={pg.setPageSize} sizes={[10, 25, 50]} itemLabel="caixas" /></div>
    </div>
  );
}

const stockColumns: Column<StockReportRow>[] = [
  { key: 'name', header: 'Produto', cell: (p) => <>{p.name}{!p.active && ' (inativo)'}</> },
  { key: 'now', header: 'Atual', align: 'right', cell: (p) => `${p.current_stock} ${p.unit}` },
  { key: 'min', header: 'Mínimo', align: 'right', cell: (p) => p.min_stock, className: 'text-zinc-500 dark:text-zinc-400' },
  { key: 'status', header: 'Situação', cell: (p) => (p.current_stock <= p.min_stock ? <span className="font-medium text-amber-600">Abaixo do mínimo</span> : <span className="text-emerald-600">OK</span>) },
];

/** Saldo atual de cada produto e se está abaixo do mínimo. */
export function StockReportView({ rows }: { rows: StockReportRow[] }) {
  return (
    <section>
      <h3 className="font-semibold text-sm text-zinc-900 dark:text-white mb-2">Estoque atual</h3>
      <DataTable bare printAll columns={stockColumns} rows={rows} rowKey={(p) => p.id} paginate={{ itemLabel: 'produtos', storageKey: 'espeto.report.stock.pageSize' }} />
    </section>
  );
}