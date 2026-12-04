import { formatCurrency, formatDateTime } from '../../lib/format';
import { paymentLabel } from '../../lib/payments';
import type { SalesReport } from '../../services/reportService';

const th = 'py-2 font-medium';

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
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-zinc-500 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-700">
              <th scope="col" className={th}>Produto</th>
              <th scope="col" className={`${th} text-center`}>Qtd.</th>
              <th scope="col" className={`${th} text-right`}>Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
            {report.productTotals.slice(0, 10).map((p) => (
              <tr key={p.name}>
                <td className="py-2">{p.name}</td>
                <td className="py-2 text-center">{p.quantity}</td>
                <td className="py-2 text-right">{formatCurrency(p.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h3 className="font-semibold text-sm text-zinc-900 dark:text-white mb-2">Histórico de vendas</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-zinc-500 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-700">
              <th scope="col" className={th}>Data/Hora</th>
              <th scope="col" className={th}>Formas de pagamento</th>
              <th scope="col" className={`${th} text-right`}>Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
            {report.sales.map((s) => (
              <tr key={s.id}>
                <td className="py-2 whitespace-nowrap text-zinc-500 dark:text-zinc-400">{formatDateTime(s.created_at)}</td>
                <td className="py-2">
                  {(s.payments ?? []).map((p, i) => (
                    <span key={i} className="mr-1 inline-block rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-xs">{paymentLabel(p.method)}: {formatCurrency(p.amount)}</span>
                  ))}
                </td>
                <td className="py-2 text-right font-medium">{formatCurrency(s.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {report.count > report.sales.length && (
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Mostrando as {report.sales.length} vendas mais recentes de {report.count}. Os totais acima consideram todas.</p>
        )}
      </section>
    </div>
  );
}
