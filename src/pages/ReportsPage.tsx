import { useState, useRef } from 'react';
import { Loader2, Printer, BarChart3 } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Toast, type ToastState } from '../components/ui/Toast';
import { formatCurrency, formatDateTime } from '../lib/format';
import { buildSalesReport, defaultRange, customRange, type SalesReport } from '../services/reportService';
import { PAYMENT_METHOD_LABELS, type PaymentMethod, type CashSession } from '../lib/types';
import { supabase } from '../lib/supabase';

type PeriodKey = 'day' | 'week' | 'month' | 'year' | 'custom';
type ReportTab = 'sales' | 'cash' | 'stock';

const PERIODS: [PeriodKey, string][] = [
  ['day', 'Diário'], ['week', 'Semanal'], ['month', 'Mensal'], ['year', 'Anual'], ['custom', 'Personalizado'],
];

interface StockReportRow {
  id: string;
  name: string;
  current_stock: number;
  min_stock: number;
  unit: string;
  active: boolean;
}

export function ReportsPage() {
  const [tab, setTab] = useState<ReportTab>('sales');
  const [period, setPeriod] = useState<PeriodKey>('day');
  const [dateFrom, setDateFrom] = useState(new Date().toISOString().slice(0, 10));
  const [dateTo, setDateTo] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [salesReport, setSalesReport] = useState<SalesReport | null>(null);
  const [cashSessions, setCashSessions] = useState<CashSession[]>([]);
  const [stockRows, setStockRows] = useState<StockReportRow[]>([]);
  const printRef = useRef<HTMLDivElement>(null);

  function range() {
    if (period === 'custom') return customRange(dateFrom, dateTo);
    return defaultRange(period);
  }

  async function generate() {
    setLoading(true);
    try {
      const { from, to } = range();
      if (tab === 'sales') {
        setSalesReport(await buildSalesReport(from, to));
      } else if (tab === 'cash') {
        const { data, error } = await supabase
          .from('cash_sessions')
          .select('*')
          .gte('opened_at', from)
          .lte('opened_at', to)
          .order('opened_at', { ascending: false });
        if (error) throw new Error('Erro ao carregar caixas: ' + error.message);
        setCashSessions(data ?? []);
      } else {
        const { data, error } = await supabase
          .from('products')
          .select('id, name, current_stock, min_stock, unit, active')
          .order('name');
        if (error) throw new Error('Erro ao carregar estoque: ' + error.message);
        setStockRows(data ?? []);
      }
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao gerar relatório' });
    } finally {
      setLoading(false);
    }
  }

  function printReport() {
    window.print();
  }

  const periodLabel = period === 'custom'
    ? `${dateFrom} a ${dateTo}`
    : PERIODS.find(([k]) => k === period)?.[1] ?? '';

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="no-print space-y-4">
        <div className="flex gap-2 border-b border-zinc-200 dark:border-zinc-800 overflow-x-auto">
          {([
            ['sales', 'Vendas'],
            ['cash', 'Caixa'],
            ['stock', 'Estoque'],
          ] as [ReportTab, string][]).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors
                ${tab === key ? 'border-orange-600 text-orange-600' : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="block text-xs font-medium text-zinc-500 mb-1">Período</span>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as PeriodKey)}
              className="rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 px-3 py-2.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
            >
              {PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          {period === 'custom' && (
            <>
              <label className="block">
                <span className="block text-xs font-medium text-zinc-500 mb-1">De</span>
                <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
                  className="rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-white focus:ring-2 focus:ring-orange-500" />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-zinc-500 mb-1">Até</span>
                <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
                  className="rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-white focus:ring-2 focus:ring-orange-500" />
              </label>
            </>
          )}
          <Button onClick={generate} disabled={loading}>
            {loading ? <Loader2 size={16} className="animate-spin" /> : <BarChart3 size={16} />} Gerar relatório
          </Button>
          <Button variant="secondary" onClick={printReport}><Printer size={16} /> Imprimir / PDF</Button>
        </div>
      </div>

      <div ref={printRef} className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm p-5 print-content">
        <div className="mb-4 pb-3 border-b border-zinc-200 dark:border-zinc-700">
          <h2 className="font-bold text-zinc-900 dark:text-white">
            Relatório de {tab === 'sales' ? 'vendas' : tab === 'cash' ? 'caixa' : 'estoque'}
          </h2>
          {tab !== 'stock' && <p className="text-xs text-zinc-500 mt-0.5">Período: {periodLabel}</p>}
          <p className="text-xs text-zinc-400 mt-0.5">Gerado em {formatDateTime(new Date().toISOString())}</p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16 text-zinc-500">
            <Loader2 className="animate-spin mr-2" size={20} /> Gerando…
          </div>
        ) : tab === 'sales' ? (
          salesReport ? (
            salesReport.count === 0 ? (
              <p className="text-sm text-zinc-500 text-center py-10">Nenhuma venda no período selecionado.</p>
            ) : (
              <div className="space-y-6">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    ['Quantidade de vendas', String(salesReport.count)],
                    ['Valor total vendido', formatCurrency(salesReport.total)],
                    ...(['cash', 'pix', 'card_debit', 'card_credit'] as PaymentMethod[]).map((m) => [
                      PAYMENT_METHOD_LABELS[m], formatCurrency(salesReport.byMethod[m] ?? 0),
                    ]),
                  ].slice(0, 6).map(([label, value]) => (
                    <div key={label} className="rounded-lg bg-zinc-50 dark:bg-zinc-800/60 p-3">
                      <p className="text-xs text-zinc-500">{label}</p>
                      <p className="font-bold text-zinc-900 dark:text-white mt-0.5">{value}</p>
                    </div>
                  ))}
                </div>

                <div>
                  <h3 className="font-semibold text-sm text-zinc-900 dark:text-white mb-2">Produtos mais vendidos</h3>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-zinc-500 border-b border-zinc-200 dark:border-zinc-700">
                        <th className="py-2 font-medium">Produto</th>
                        <th className="py-2 font-medium text-center">Qtd.</th>
                        <th className="py-2 font-medium text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
                      {salesReport.productTotals.slice(0, 10).map((p) => (
                        <tr key={p.name}>
                          <td className="py-2">{p.name}</td>
                          <td className="py-2 text-center">{p.quantity}</td>
                          <td className="py-2 text-right">{formatCurrency(p.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div>
                  <h3 className="font-semibold text-sm text-zinc-900 dark:text-white mb-2">Histórico de vendas</h3>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-zinc-500 border-b border-zinc-200 dark:border-zinc-700">
                        <th className="py-2 font-medium">Data/Hora</th>
                        <th className="py-2 font-medium">Formas de pagamento</th>
                        <th className="py-2 font-medium text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
                      {salesReport.sales.map((s) => (
                        <tr key={s.id}>
                          <td className="py-2 whitespace-nowrap text-zinc-500">{formatDateTime(s.created_at)}</td>
                          <td className="py-2">
                            {(s.payments ?? []).map((p, i) => (
                              <span key={i} className="mr-1 inline-block rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-xs">
                                {PAYMENT_METHOD_LABELS[p.method]}: {formatCurrency(p.amount)}
                              </span>
                            ))}
                          </td>
                          <td className="py-2 text-right font-medium">{formatCurrency(s.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          ) : (
            <p className="text-sm text-zinc-500 text-center py-10">Selecione o período e clique em "Gerar relatório".</p>
          )
        ) : tab === 'cash' ? (
          cashSessions.length === 0 ? (
            <p className="text-sm text-zinc-500 text-center py-10">Nenhum caixa no período selecionado.</p>
          ) : (
            <div className="space-y-3">
              {cashSessions.map((s) => {
                const diff = s.difference != null ? Number(s.difference) : null;
                const result =
                  Number(s.total_sales_cash) + Number(s.total_sales_pix) +
                  Number(s.total_sales_card_debit) + Number(s.total_sales_card_credit) -
                  Number(s.total_expenses) - Number(s.total_withdrawals);
                return (
                  <div key={s.id} className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-3 text-sm space-y-1">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-medium text-zinc-900 dark:text-white">
                        {s.status === 'open' ? 'Aberto' : 'Fechado'} — {formatDateTime(s.opened_at)}
                      </span>
                      <span className={diff != null && diff !== 0 ? 'text-red-500 font-medium' : 'text-zinc-500'}>
                        {diff == null ? 'Em aberto' : `Diferença de fechamento: ${formatCurrency(diff)}`}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 text-zinc-600 dark:text-zinc-400">
                      <span>Dinheiro: <strong className="text-zinc-900 dark:text-white">{formatCurrency(s.total_sales_cash)}</strong></span>
                      <span>PIX: <strong className="text-zinc-900 dark:text-white">{formatCurrency(s.total_sales_pix)}</strong></span>
                      <span>Débito: <strong className="text-zinc-900 dark:text-white">{formatCurrency(s.total_sales_card_debit)}</strong></span>
                      <span>Crédito: <strong className="text-zinc-900 dark:text-white">{formatCurrency(s.total_sales_card_credit)}</strong></span>
                      <span>Entradas: <strong className="text-zinc-900 dark:text-white">{formatCurrency(s.total_entries)}</strong></span>
                      <span>Retiradas: <strong className="text-zinc-900 dark:text-white">{formatCurrency(s.total_withdrawals)}</strong></span>
                      <span>Despesas: <strong className="text-zinc-900 dark:text-white">{formatCurrency(s.total_expenses)}</strong></span>
                      <span>Resultado: <strong className="text-zinc-900 dark:text-white">{formatCurrency(result)}</strong></span>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div className="space-y-6">
            <div>
              <h3 className="font-semibold text-sm text-zinc-900 dark:text-white mb-2">Estoque atual</h3>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-zinc-500 border-b border-zinc-200 dark:border-zinc-700">
                    <th className="py-2 font-medium">Produto</th>
                    <th className="py-2 font-medium text-right">Atual</th>
                    <th className="py-2 font-medium text-right">Mínimo</th>
                    <th className="py-2 font-medium">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
                  {stockRows.map((p) => {
                    const low = p.current_stock <= p.min_stock;
                    return (
                      <tr key={p.id}>
                        <td className="py-2">{p.name}{!p.active && ' (inativo)'}</td>
                        <td className="py-2 text-right">{p.current_stock} {p.unit}</td>
                        <td className="py-2 text-right text-zinc-500">{p.min_stock}</td>
                        <td className="py-2">
                          {low
                            ? <span className="text-amber-600 font-medium">Abaixo do mínimo</span>
                            : <span className="text-emerald-600">OK</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
