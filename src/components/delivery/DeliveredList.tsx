import { formatTime } from '../../lib/format';
import { hasSideChanges, sidesChanges } from '../../lib/sides';
import type { ProductionItem } from '../../services/prepService';
import { fmtQty } from '../production/shared';
import { tableLabel } from './deliveryUtils';

const minutes = (from: string | null | undefined, to: string | null | undefined) =>
  from && to ? Math.max(0, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60000)) : null;

/** Itens entregues hoje, do mais recente para o mais antigo, com a espera na bancada de cada um. */
export function DeliveredList({ items }: { items: ProductionItem[] }) {
  if (items.length === 0) return <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-16">Nenhum item entregue hoje.</p>;
  return (
    <ul className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm divide-y divide-zinc-100 dark:divide-zinc-800">
      {items.map((i) => {
        const bench = minutes(i.ready_at, i.delivered_at);
        const total = minutes(i.created_at, i.delivered_at);
        return (
          <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-zinc-800 dark:text-zinc-200">
            <span className="w-24 shrink-0 text-base font-bold">{tableLabel(i)}</span>
            <div className="min-w-0 flex-1 basis-56">
              <p className="font-medium">{fmtQty(i.quantity)}× {i.product_name}</p>
              {(i.option_label || hasSideChanges(i.sides)) && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{[i.option_label, ...sidesChanges(i.sides)].filter(Boolean).join(' · ')}</p>
              )}
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums text-right">
              <p>pronto {formatTime(i.ready_at)} → entregue <b className="text-zinc-800 dark:text-zinc-200">{formatTime(i.delivered_at)}</b></p>
              <p>
                {bench !== null && <>{bench} min na bancada</>}{total !== null && <> · {total} min no total</>}
                {i.delivered_by_name && <> · {i.delivered_by_name}</>}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
