import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDateTime } from '../../lib/format';
import type { CashSession } from '../../lib/types';

/** Aviso fixo quando o caixa ficou aberto de um dia para o outro (ou há muitas horas). */
export function StaleCashBanner({ session }: { session: CashSession }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-amber-100 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 px-4 py-2 text-sm print:hidden">
      <AlertTriangle size={16} className="shrink-0" />
      <span className="flex-1 min-w-0">
        O caixa aberto em <b>{formatDateTime(session.opened_at)}</b> ainda não foi fechado. Feche-o para conferir o dinheiro e abra um novo caixa.
      </span>
      <Link to="/caixa" className="shrink-0 rounded-lg bg-amber-600 hover:bg-amber-700 px-3 py-2 font-semibold text-white">Ir para o Caixa</Link>
    </div>
  );
}
