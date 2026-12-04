import { useState } from 'react';
import { Bike, Clock, HandPlatter, Loader2, Minus, Plus, ShoppingBag, StickyNote, Store, Utensils, XCircle, type LucideIcon } from 'lucide-react';
import { Button } from '../ui/Button';
import { SidesSummary } from '../comandas/SidesPicker';
import { formatTime } from '../../lib/format';
import type { ProductionItem } from '../../services/prepService';
import { baseName, fmtQty, minutesSince, waitLabel } from '../production/shared';
import { remainingOf, type DeliveryGroup } from './deliveryUtils';

/** Para onde o pedido vai: cada destino tem cor e ícone próprios para o garçom bater o olho. */
export const DESTINATION: Record<string, { icon: LucideIcon; title: string; hint: string; solid: string; soft: string; ring: string; iconColor: string }> = {
  table: { icon: Utensils, title: 'Servir na mesa', hint: 'levar até o cliente', solid: 'bg-zinc-700', soft: 'bg-zinc-200 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100', ring: 'ring-zinc-500/60', iconColor: 'text-zinc-700' },
  takeaway: { icon: ShoppingBag, title: 'Viagem', hint: 'embalar · entregar no balcão', solid: 'bg-violet-600', soft: 'bg-violet-100 text-violet-900 dark:bg-violet-500/20 dark:text-violet-200', ring: 'ring-violet-500', iconColor: 'text-violet-600' },
  delivery: { icon: Bike, title: 'Delivery', hint: 'embalar · entregar ao motoboy', solid: 'bg-sky-600', soft: 'bg-sky-100 text-sky-900 dark:bg-sky-500/20 dark:text-sky-200', ring: 'ring-sky-500', iconColor: 'text-sky-600' },
  counter: { icon: Store, title: 'Balcão', hint: 'chamar o cliente', solid: 'bg-teal-600', soft: 'bg-teal-100 text-teal-900 dark:bg-teal-500/20 dark:text-teal-200', ring: 'ring-teal-500', iconColor: 'text-teal-600' },
};

/** Legenda das cores: o destino define a cor do card; o tempo de espera aparece na etiqueta. */
export function DeliveryLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200">
      <span className="text-zinc-500 dark:text-zinc-400">Cor do card:</span>
      {Object.values(DESTINATION).map((d) => (
        <span key={d.title} className="flex items-center gap-1.5"><span className={`h-3.5 w-3.5 rounded ${d.solid}`} /> <d.icon size={14} /> {d.title.replace('Servir na ', '')}</span>
      ))}
      <span className="hidden sm:inline text-zinc-300 dark:text-zinc-700">|</span>
      <span className="text-zinc-500 dark:text-zinc-400">Etiqueta:</span>
      <span className="rounded bg-emerald-100 text-emerald-700 px-1.5 py-0.5">Recém-pronto &lt; 3 min</span>
      <span className="rounded bg-amber-400 text-zinc-900 px-1.5 py-0.5">Esfriando 3–8 min</span>
      <span className="rounded bg-red-600 text-white px-1.5 py-0.5">Atrasado &gt; 8 min</span>
    </div>
  );
}

function ItemRow({ item, busy, onDeliver, onCancel }: {
  item: ProductionItem;
  busy: boolean;
  onDeliver: (item: ProductionItem, quantity: number) => void;
  onCancel: (item: ProductionItem) => void;
}) {
  const rem = remainingOf(item);
  const [pick, setPick] = useState<number | null>(null);
  const integer = Number.isInteger(rem);
  const q = Math.min(rem, pick ?? rem);

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-start gap-2.5">
        <span className="shrink-0 rounded-lg bg-orange-500/15 px-2 py-0.5 text-xl font-extrabold tabular-nums text-orange-600 dark:text-orange-400">{fmtQty(rem)}×</span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold leading-snug text-zinc-900 dark:text-white break-words">{baseName(item.product_name, item.variant_label)}</p>
          {Number(item.delivered_quantity ?? 0) > 0 && <p className="text-xs text-zinc-500 dark:text-zinc-400">{fmtQty(item.delivered_quantity ?? 0)} de {fmtQty(item.quantity)} já entregue(s)</p>}
          {item.takeaway && (
            <p className="mt-1 flex items-center gap-1.5 rounded-lg bg-violet-600 px-2.5 py-1.5 text-sm font-black uppercase tracking-wide text-white">
              <ShoppingBag size={16} /> Viagem · embalar
            </p>
          )}
          <div className="mt-1 flex flex-wrap gap-1.5">
            {item.variant_label && <span className="rounded-md bg-orange-600 px-2 py-0.5 text-sm font-bold text-white">{item.variant_label}</span>}
            {item.option_label && <span className="rounded-md bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-sm font-semibold text-zinc-700 dark:text-zinc-200">{item.option_label}</span>}
          </div>
          {item.sides && item.sides.length > 0 && <div className="mt-1 text-sm"><SidesSummary sides={item.sides} compact /></div>}
          {item.notes && (
            <p className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-sm font-medium text-amber-800 dark:text-amber-300">
              <StickyNote size={14} className="mt-0.5 shrink-0" /> {item.notes}
            </p>
          )}
        </div>
      </div>
      <div className="mt-2 flex items-stretch gap-2">
        {integer && rem > 1 && (
          <div className="flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700">
            <button type="button" aria-label="Menos" disabled={q <= 1} onClick={() => setPick(q - 1)} className="h-12 w-11 flex items-center justify-center text-zinc-600 dark:text-zinc-300 disabled:opacity-30"><Minus size={18} /></button>
            <span className="w-7 text-center text-lg font-bold tabular-nums text-zinc-900 dark:text-white">{q}</span>
            <button type="button" aria-label="Mais" disabled={q >= rem} onClick={() => setPick(q + 1)} className="h-12 w-11 flex items-center justify-center text-zinc-600 dark:text-zinc-300 disabled:opacity-30"><Plus size={18} /></button>
          </div>
        )}
        <Button size="lg" className="flex-1" disabled={busy} onClick={() => onDeliver(item, q)}>
          {busy ? <Loader2 size={18} className="animate-spin" /> : <HandPlatter size={18} />}
          {q < rem ? `Entregar ${q} de ${fmtQty(rem)}` : 'Entregue'}
        </Button>
        <Button variant="outline" size="lg" className="!px-0 w-12 shrink-0 !border-red-200 dark:!border-red-500/40 text-red-600 dark:text-red-400 hover:!bg-red-50 dark:hover:!bg-red-500/10"
          disabled={busy} title="Cancelar item (todo ou parte)" ariaLabel="Cancelar item (todo ou parte)" onClick={() => onCancel(item)}>
          <XCircle size={20} />
        </Button>
      </div>
    </li>
  );
}

/** Um cartão por mesa: todos os itens prontos, cada um com sua entrega, e "Entregar tudo". */
export function DeliveryTableCard({ group, now, busy, onDeliver, onDeliverAll, onCancel }: {
  group: DeliveryGroup;
  now: number;
  busy: Set<string>;
  onDeliver: (item: ProductionItem, quantity: number) => void;
  onDeliverAll: (items: ProductionItem[]) => void;
  onCancel: (item: ProductionItem) => void;
}) {
  const waiting = minutesSince(group.readySince, now);
  const anyBusy = group.items.some((i) => busy.has(i.id));

  const urgency = waiting >= 8
    ? { chip: 'bg-red-600 text-white animate-pulse', label: 'ATRASADO' }
    : waiting >= 3
      ? { chip: 'bg-amber-400 text-zinc-900', label: 'ESFRIANDO' }
      : { chip: 'bg-white/90 text-emerald-700', label: 'RECÉM-PRONTO' };
  const number = group.label.replace(/^mesa\s*/i, '');
  const kind = DESTINATION[group.orderType] ?? DESTINATION.table;
  const KindIcon = kind.icon;
  const isTable = group.orderType === 'table' || !DESTINATION[group.orderType];

  return (
    <article className={`flex flex-col overflow-hidden rounded-2xl bg-white dark:bg-zinc-900 shadow-md ring-2 ${kind.ring}`}>
      <header className={`flex items-center gap-3 px-4 py-3 text-white ${kind.solid}`}>
        <div className="flex h-14 min-w-14 items-center justify-center rounded-xl bg-white/95 px-2 text-3xl font-black tabular-nums text-zinc-900">
          {isTable ? number : <KindIcon size={30} className={kind.iconColor} />}
        </div>
        <div className="min-w-0 flex-1 leading-tight">
          <p><span className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-black tracking-wider ${urgency.chip}`}>{urgency.label}</span></p>
          <p className="truncate text-lg font-extrabold">{group.label}{group.customer ? ` · ${group.customer}` : ''}</p>
          <p className="text-xs opacity-90">pronto às {formatTime(group.readySince)} · {group.items.length} {group.items.length === 1 ? 'item' : 'itens'}</p>
        </div>
        <p className="flex shrink-0 items-center gap-1.5 text-2xl font-black tabular-nums"><Clock size={20} /> {waitLabel(waiting)}</p>
      </header>
      <div className={`flex items-center gap-2 px-4 py-2.5 text-base font-black uppercase tracking-wide ${kind.soft}`}>
        <KindIcon size={22} /> {kind.title}
        <span className="ml-auto text-xs font-semibold normal-case tracking-normal opacity-90">{kind.hint}</span>
      </div>
      <div className="p-4">

      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {group.items.map((item) => (
          <ItemRow key={item.id} item={item} busy={busy.has(item.id)} onDeliver={onDeliver} onCancel={onCancel} />
        ))}
      </ul>

      {group.items.length > 1 && (
        <div className="mt-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <Button variant="success" size="lg" className="w-full" disabled={anyBusy} onClick={() => onDeliverAll(group.items)}>
            {anyBusy ? <Loader2 size={18} className="animate-spin" /> : <HandPlatter size={18} />} Entregar tudo da mesa ({group.items.length} itens)
          </Button>
        </div>
      )}
      </div>
    </article>
  );
}
