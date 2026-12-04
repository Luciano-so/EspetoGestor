import { DataTable, type Column } from '../ui/DataTable';
import { formatCurrency, formatDateTime } from '../../lib/format';
import type { CashMovement } from '../../lib/types';
import { movementLabel } from './movementLabel';

function typeBadge(type: string): string {
  if (type.startsWith('sale_')) return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400';
  if (type === 'entry') return 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400';
  return 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400';
}

const columns: Column<CashMovement>[] = [
  { key: 'when', header: 'Data/Hora', cell: (m) => formatDateTime(m.created_at), className: 'whitespace-nowrap text-zinc-500 dark:text-zinc-400' },
  { key: 'type', header: 'Tipo', cell: (m) => <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${typeBadge(m.type)}`}>{movementLabel(m.type)}</span> },
  { key: 'desc', header: 'Descrição', cell: (m) => m.description, hideBelow: 'sm' },
  { key: 'amount', header: 'Valor', cell: (m) => formatCurrency(m.amount), align: 'right', className: 'font-semibold tabular-nums whitespace-nowrap' },
];

/** Movimentações do caixa aberto. */
export function MovementsTable({ movements }: { movements: CashMovement[] }) {
  return <DataTable columns={columns} rows={movements} rowKey={(m) => m.id} empty="Nenhuma movimentação neste caixa." paginate={{ itemLabel: 'movimentações', storageKey: 'espeto.cash.pageSize' }} />;
}