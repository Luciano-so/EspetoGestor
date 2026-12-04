import { BarChart3, Loader2, Printer } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { PERIODS, type PeriodKey } from './periods';

/** Período do relatório e botões de gerar e imprimir. */
export function ReportFilters({ period, onPeriod, dateFrom, dateTo, onDateFrom, onDateTo, showPeriod, loading, onGenerate }: {
  period: PeriodKey;
  onPeriod: (p: PeriodKey) => void;
  dateFrom: string;
  dateTo: string;
  onDateFrom: (v: string) => void;
  onDateTo: (v: string) => void;
  /** O relatório de estoque não depende de período. */
  showPeriod: boolean;
  loading: boolean;
  onGenerate: () => void;
}) {
  return (
    <div className="no-print flex flex-wrap items-end gap-3">
      {showPeriod && (
        <div className="w-44">
          <Select label="Período" value={period} onChange={(e) => onPeriod(e.target.value as PeriodKey)}>
            {PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </div>
      )}
      {showPeriod && period === 'custom' && (
        <>
          <Input label="De" type="date" value={dateFrom} onChange={(e) => onDateFrom(e.target.value)} />
          <Input label="Até" type="date" value={dateTo} onChange={(e) => onDateTo(e.target.value)} />
        </>
      )}
      <Button onClick={onGenerate} disabled={loading}>
        {loading ? <Loader2 size={16} className="animate-spin" /> : <BarChart3 size={16} />} Gerar relatório
      </Button>
      <Button variant="outline" onClick={() => window.print()}><Printer size={16} /> Imprimir / PDF</Button>
    </div>
  );
}
