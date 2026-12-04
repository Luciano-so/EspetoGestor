import { Clock, Loader2, Play, StickyNote } from 'lucide-react';
import { Button } from '../ui/Button';
import { hasSideChanges } from '../../lib/sides';
import type { StageStatus } from '../../lib/types';
import type { StageOrder } from '../../services/prepService';
import { baseName, fmtQty, minutesSince, shortName, waitLabel, waitTone } from './shared';

export interface StageGroup {
  key: string;
  title: string;
  variant: string | null;
  option: string | null;
  stages: StageOrder[];
  total: number;
}

const tableOf = (s: StageOrder) => s.comanda_items.comandas?.label ?? `Mesa ${s.comanda_items.comandas?.dining_tables?.number ?? '?'}`;

/** Itens iguais (mesmo produto, faixa e ponto) viram um grupo; os que têm observação ou troca ficam fora, para não se perderem. */
export function groupStages(stages: StageOrder[]): { groups: StageGroup[]; singles: StageOrder[] } {
  const map = new Map<string, StageGroup>();
  const singles: StageOrder[] = [];
  for (const s of stages) {
    const it = s.comanda_items;
    if (it.notes || it.takeaway || hasSideChanges(it.sides)) { singles.push(s); continue; }
    const key = [baseName(it.product_name, it.variant_label), it.variant_label ?? '', it.option_label ?? ''].join('|');
    const g = map.get(key) ?? { key, title: shortName(it.product_name, it.variant_label), variant: it.variant_label ?? null, option: it.option_label ?? null, stages: [], total: 0 };
    g.stages.push(s);
    g.total += Number(it.quantity);
    map.set(key, g);
  }
  const groups = [...map.values()].filter((g) => g.stages.length > 0);
  // Quem espera há mais tempo primeiro
  groups.sort((a, b) => (a.stages[0].comanda_items.created_at).localeCompare(b.stages[0].comanda_items.created_at));
  return { groups, singles };
}

/** Grupo de itens iguais: total para grelhar de uma vez, mesas que pediram e "Iniciar todos". */
export function StageGroupCard({ group, now, busy, onMove }: {
  group: StageGroup;
  now: number;
  busy: Set<string>;
  onMove: (stages: StageOrder[], status: StageStatus) => void;
}) {
  const anyBusy = group.stages.some((s) => busy.has(s.id));
  const oldest = minutesSince(group.stages[0].comanda_items.created_at, now);
  const tone = waitTone(oldest);

  return (
    <article className={`rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 px-3 py-3 ${tone.card}`}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-2xl font-extrabold tabular-nums text-orange-600 dark:text-orange-400">{fmtQty(group.total)}×</span>
        <span className="text-base font-bold text-zinc-900 dark:text-white">{group.title}</span>
        {group.variant && <span className="rounded bg-orange-600 px-1.5 text-xs font-bold text-white">{group.variant}</span>}
        {group.option && <span className="rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200">{group.option}</span>}
        <span className={`ml-auto flex items-center gap-1 text-xs font-bold tabular-nums ${tone.text}`}><Clock size={12} /> {waitLabel(oldest)}</span>
      </div>
      <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
        {group.stages.map((s) => (
          <li key={s.id} className="flex items-center gap-2 py-1.5">
            <span className="font-bold text-zinc-900 dark:text-white">{tableOf(s)}</span>
            <span className="tabular-nums text-zinc-600 dark:text-zinc-300">{fmtQty(s.comanda_items.quantity)}×</span>
            <span className="ml-auto text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">{waitLabel(minutesSince(s.comanda_items.created_at, now))}</span>
            <Button size="sm" variant="outline" disabled={busy.has(s.id)} onClick={() => onMove([s], 'in_progress')} ariaLabel={`Iniciar ${tableOf(s)}`}><Play size={14} /> Iniciar</Button>
          </li>
        ))}
      </ul>
      {group.stages.length > 1 && (
        <Button size="lg" className="mt-2 w-full" disabled={anyBusy} onClick={() => onMove(group.stages, 'in_progress')}>
          {anyBusy ? <Loader2 size={18} className="animate-spin" /> : <Play size={18} />} Iniciar todos ({fmtQty(group.total)})
        </Button>
      )}
    </article>
  );
}

/** Aviso discreto de que existem itens com observação ou troca logo abaixo dos grupos. */
export function SpecialItemsLabel({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <p className="flex items-center gap-1.5 px-1 pt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
      <StickyNote size={12} /> {count} {count === 1 ? 'item com observação, troca ou viagem' : 'itens com observação, troca ou viagem'} (fora dos grupos)
    </p>
  );
}
