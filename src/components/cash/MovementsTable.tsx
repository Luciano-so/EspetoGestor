import { formatCurrency, formatDateTime } from '../../lib/format';
import type { CashMovement } from '../../lib/types';
import { movementLabel } from './movementLabel';

function typeBadge(type: string): string {
  if (type.startsWith('sale_')) return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400';
  if (type === 'entry') return 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400';
  return 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400';
}

/** Lista das movimentações do caixa aberto. */
export function MovementsTable({ movements }: { movements: CashMovement[] }) {
  if (movements.length === 0) return <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-14">Nenhuma movimentação neste caixa.</p>;
  return (
    <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-left text-zinc-500 dark:text-zinc-400">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">Data/Hora</th>
            <th scope="col" className="px-4 py-3 font-medium">Tipo</th>
            <th scope="col" className="px-4 py-3 font-medium">Descrição</th>
            <th scope="col" className="px-4 py-3 font-medium text-right">Valor</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
          {movements.map((m) => (
            <tr key={m.id}>
              <td className="px-4 py-2.5 whitespace-nowrap text-zinc-500 dark:text-zinc-400">{formatDateTime(m.created_at)}</td>
              <td className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${typeBadge(m.type)}`}>{movementLabel(m.type)}</span></td>
              <td className="px-4 py-2.5">{m.description}</td>
              <td className="px-4 py-2.5 text-right font-medium">{formatCurrency(m.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
