import { formatCurrency, formatDateTime } from '../../lib/format';
import { paymentLabel } from '../../lib/payments';
import { DataTable, type Column } from '../ui/DataTable';
import type { ReportSale, SalesReport } from '../../services/reportService';


const productColumns: Column<SalesReport['productTotals'][number]>[] = [
  { key: 'name', header: 'Produto', cell: (p) => p.name },
  { key: 'qty', header: 'Qtd.', align: 'center', cell: (p) => p.quantity },
  { key: 'total', header: 'Total', align: 'right', cell: (p) => formatCurrency(p.total), className: 'tabular-nums' },
];
const saleColumns: Column<ReportSale>[] = [
  { key: 'when', header: 'Data/Hora', cell: (s) => formatDateTime(s.created_at), className: 'whitespace-nowrap text-zinc-500 dark:text-zinc-400' },
  { key: 'pay', header: 'Formas de pagamento', cell: (s) => (s.payments ?? []).map((p, i) => <span key={i} className="mr-1 inline-block rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-xs">{paymentLabel(p.method)}: {formatCurrency(p.amount)}</span>) },
  { key: 'total', header: 'Total', align: 'right', cell: (s) => formatCurrency(s.total), className: 'font-medium tabular-nums' },
];
function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-zinc-50 dark:bg-zinc-800/60 p-3">
      <p className="text-xs text-zinc-500 dark:text-zinc-400">{label}</p>
      <p className="font-bold text-zinc-900 dark:text-white mt-0.5">{value}</p>
    </div>
  );
}

/** Vendas do período: totais, por forma de pagamento, produtos mais vendidos e histórico. */
export function SalesReportView({ report }: { report: SalesReport }) {
  if (report.count === 0) return <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-10">Nenhuma venda no período selecionado.</p>;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Metric label="Quantidade de vendas" value={String(report.count)} />
        <Metric label="Valor total vendido" value={formatCurrency(report.total)} />
        {Object.entries(report.byMethod).map(([code, value]) => <Metric key={code} label={paymentLabel(code)} value={formatCurrency(value)} />)}
      </div>

      <section>
        <h3 className="font-semibold text-sm text-zinc-900 dark:text-white mb-2">Produtos mais vendidos</h3>
        <DataTable bare printAll columns={productColumns} rows={report.productTotals} rowKey={(p) => p.name} paginate={{ itemLabel: 'produtos', initialSize: 10, sizes: [10, 25, 50] }} />
      </section>
      <section>
        <h3 className="font-semibold text-sm text-zinc-900 dark:text-white mb-2">Histórico de vendas</h3>
        <DataTable bare printAll columns={saleColumns} rows={report.sales} rowKey={(s) => s.id} paginate={{ itemLabel: 'vendas', storageKey: 'espeto.report.sales.pageSize' }} />
        {report.count > report.sales.length && (
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Mostrando as {report.sales.length} vendas mais recentes de {report.count}. Os totais acima consideram todas.</p>
        )}
      </section>    </div>
  );
}
