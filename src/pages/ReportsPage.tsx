import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { CashReportView, StockReportView } from '../components/reports/CashAndStockViews';
import { PERIODS, type PeriodKey } from '../components/reports/periods';
import { ReportFilters } from '../components/reports/ReportFilters';
import { RankingView } from '../components/reports/RankingView';
import { SalesReportView } from '../components/reports/SalesReportView';
import { StaffView } from '../components/reports/StaffView';
import { Tabs } from '../components/ui/Tabs';
import { Toast, type ToastState } from '../components/ui/Toast';
import { formatDateTime, todayLocalDate } from '../lib/format';
import type { CashSession } from '../lib/types';
import {
  buildRanking, buildSalesReport, buildStaffReport, customRange, defaultRange, listCashReport, listStockReport,
  type RankingRow, type SalesReport, type StaffRow, type StockReportRow,
} from '../services/reportService';

type ReportTab = 'sales' | 'ranking' | 'staff' | 'cash' | 'stock';
const TAB_TITLES: Record<ReportTab, string> = { sales: 'vendas', ranking: 'itens mais pedidos', staff: 'atendimento por pessoa', cash: 'caixa', stock: 'estoque' };

/** Relatórios de vendas, caixa e estoque. As somas vêm prontas do banco. */
export function ReportsPage() {
  const [tab, setTab] = useState<ReportTab>('sales');
  const [period, setPeriod] = useState<PeriodKey>('day');
  const [dateFrom, setDateFrom] = useState(todayLocalDate());
  const [dateTo, setDateTo] = useState(todayLocalDate());
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [sales, setSales] = useState<SalesReport | null>(null);
  const [ranking, setRanking] = useState<RankingRow[] | null>(null);
  const [staff, setStaff] = useState<StaffRow[] | null>(null);
  const [cash, setCash] = useState<CashSession[] | null>(null);
  const [stock, setStock] = useState<StockReportRow[] | null>(null);

  async function generate() {
    setLoading(true);
    try {
      const { from, to } = period === 'custom' ? customRange(dateFrom, dateTo) : defaultRange(period);
      if (tab === 'sales') setSales(await buildSalesReport(from, to));
      else if (tab === 'ranking') setRanking(await buildRanking(from, to));
      else if (tab === 'staff') setStaff(await buildStaffReport(from, to));
      else if (tab === 'cash') setCash(await listCashReport(from, to));
      else setStock(await listStockReport());
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao gerar relatório' });
    } finally {
      setLoading(false);
    }
  }

  const periodLabel = period === 'custom' ? `${dateFrom} a ${dateTo}` : PERIODS.find(([k]) => k === period)?.[1] ?? '';
  const empty = <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-10">Selecione o período e clique em "Gerar relatório".</p>;

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="no-print space-y-4">
        <Tabs label="Relatórios" value={tab} onChange={setTab} tabs={[{ key: 'sales', label: 'Vendas' }, { key: 'ranking', label: 'Mais pedidos' }, { key: 'staff', label: 'Atendimento' }, { key: 'cash', label: 'Caixa' }, { key: 'stock', label: 'Estoque' }]} />
        <ReportFilters period={period} onPeriod={setPeriod} dateFrom={dateFrom} dateTo={dateTo} onDateFrom={setDateFrom} onDateTo={setDateTo}
          showPeriod={tab !== 'stock'} loading={loading} onGenerate={() => void generate()} />
      </div>

      <section className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm p-5 print-content">
        <header className="mb-4 pb-3 border-b border-zinc-200 dark:border-zinc-700">
          <h2 className="font-bold text-zinc-900 dark:text-white">Relatório de {TAB_TITLES[tab]}</h2>
          {tab !== 'stock' && <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">Período: {periodLabel}</p>}
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">Gerado em {formatDateTime(new Date().toISOString())}</p>
        </header>

        {loading ? (
          <div className="flex items-center justify-center py-16 text-zinc-500 dark:text-zinc-400"><Loader2 className="animate-spin mr-2" size={20} /> Gerando…</div>
        ) : tab === 'sales' ? (sales ? <SalesReportView report={sales} /> : empty)
          : tab === 'ranking' ? (ranking ? <RankingView rows={ranking} /> : empty)
          : tab === 'staff' ? (staff ? <StaffView rows={staff} /> : empty)
          : tab === 'cash' ? (cash ? <CashReportView sessions={cash} /> : empty)
          : (stock ? <StockReportView rows={stock} /> : empty)}
      </section>
    </div>
  );
}
