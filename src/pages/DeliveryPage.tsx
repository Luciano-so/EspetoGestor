import { SidesSummary } from '../components/comandas/SidesPicker';
import { hasSideChanges, sidesChanges } from '../lib/sides';
import { useCallback, useEffect, useState } from 'react';
import { Truck, Loader2, HandPlatter, StickyNote, Clock, History, XCircle, Minus, Plus } from 'lucide-react';
import { CancelItemModal, type CancelTarget } from '../components/production/CancelItemModal';
import { formatTime } from '../lib/format';
import { Toast, type ToastState } from '../components/ui/Toast';
import {
  listDeliveryQueue, listDeliveredToday, deliverItem, subscribeProduction, type ProductionItem,
} from '../services/prepService';
import { useNow, minutesSince, waitLabel, waitTone, fmtQty, baseName, LiveBadge } from '../components/production/shared';

/** Fila de entrega: itens com todas as etapas concluídas, aguardando ir para a mesa. */
export function DeliveryPage() {
  const [queue, setQueue] = useState<ProductionItem[]>([]);
  const [delivered, setDelivered] = useState<ProductionItem[]>([]);
  const [showDelivered, setShowDelivered] = useState(false);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<ToastState | null>(null);
  const now = useNow();
  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null);
  // Quantidade escolhida para entrega parcial (por item)
  const [pick, setPick] = useState<Record<string, number>>({});
  const remainingOf = (i: ProductionItem) => +(Number(i.quantity) - Number(i.delivered_quantity ?? 0)).toFixed(3);

  const load = useCallback(async () => {
    try {
      const [q, d] = await Promise.all([listDeliveryQueue(), listDeliveredToday()]);
      setQueue(q);
      setDelivered(d);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao carregar entregas' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return subscribeProduction('delivery', () => { void load(); }, setLive);
  }, [load]);

  async function deliver(item: ProductionItem) {
    if (busy.has(item.id)) return;
    const rem = remainingOf(item);
    const qty = Math.min(rem, pick[item.id] ?? rem);
    setBusy((b) => new Set(b).add(item.id));
    const previous = queue;
    if (qty >= rem) setQueue((list) => list.filter((i) => i.id !== item.id));
    try {
      await deliverItem(item.id, qty);
      setPick((p) => { const n = { ...p }; delete n[item.id]; return n; });
      if (qty < rem) setToast({ type: 'success', message: `Entregue ${qty} de ${rem}: ${item.product_name}` });
      void load();
    } catch (err) {
      setQueue(previous);
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao registrar entrega' });
    } finally {
      setBusy((b) => { const n = new Set(b); n.delete(item.id); return n; });
    }
  }

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-zinc-900 dark:text-white">
          <Truck size={20} className="text-orange-500" /> Aguardando entrega
          <span className="rounded-full bg-zinc-200 dark:bg-zinc-800 px-2.5 py-0.5 text-sm tabular-nums">{queue.length}</span>
        </h2>
        <LiveBadge live={live} />
        <div className="flex-1" />
        <button type="button" onClick={() => setShowDelivered((v) => !v)}
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
            showDelivered
              ? 'border-orange-500 text-orange-600 dark:text-orange-400 bg-orange-500/10'
              : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-orange-400'}`}>
          <History size={16} /> Entregues hoje ({delivered.length})
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24 text-zinc-500">
          <Loader2 className="animate-spin mr-2" size={20} /> Carregando…
        </div>
      ) : showDelivered ? (
        <DeliveredTable items={delivered} />
      ) : queue.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-zinc-500 dark:text-zinc-400">
          <Truck size={36} className="mb-2 opacity-50" /> Nada aguardando entrega
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {queue.map((item) => {
            const waiting = minutesSince(item.ready_at, now);
            const tone = waitTone(waiting, 3, 8); // comida pronta esfria rápido
            return (
              <article key={item.id}
                className={`rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-sm p-4 ${tone.card}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-2xl font-extrabold leading-tight text-zinc-900 dark:text-white">{item.comandas?.label ?? `Mesa ${item.comandas?.dining_tables?.number ?? '?'}`}</p>
                    {item.comandas?.customer_name && <p className="text-xs text-zinc-500 truncate">{item.comandas.customer_name}</p>}
                  </div>
                  <div className={`text-right ${tone.text}`}>
                    <p className="flex items-center justify-end gap-1 text-lg font-bold tabular-nums"><Clock size={16} /> {waitLabel(waiting)}</p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">lançado {formatTime(item.sent_at ?? item.created_at)} · liberado {formatTime(item.ready_at)}</p>
                    {tone.late && <p className="text-[11px] font-bold">Atrasado</p>}
                  </div>
                </div>
                <div className="mt-2.5 flex items-start gap-2.5">
                  <span className="shrink-0 rounded-lg bg-orange-500/15 px-2 py-0.5 text-2xl font-extrabold tabular-nums text-orange-600 dark:text-orange-400">
                    {fmtQty(remainingOf(item))}×
                  </span>
                  <div className="min-w-0">
                    <p className="text-lg font-semibold leading-snug text-zinc-900 dark:text-white break-words">{baseName(item.product_name, item.variant_label)}</p>
                    {Number(item.delivered_quantity ?? 0) > 0 && (
                      <p className="text-xs text-zinc-500">{fmtQty(item.delivered_quantity ?? 0)} de {fmtQty(item.quantity)} já entregue(s)</p>
                    )}
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {item.variant_label && <span className="rounded-md bg-orange-600 px-2 py-0.5 text-sm font-bold text-white">{item.variant_label}</span>}
                      {item.option_label && <span className="rounded-md bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-sm font-semibold text-zinc-700 dark:text-zinc-200">{item.option_label}</span>}
                    </div>
                    {item.sides && item.sides.length > 0 && <div className="mt-1 text-sm"><SidesSummary sides={item.sides} compact /></div>}
                  </div>
                </div>
                {item.notes && (
                  <p className="mt-2.5 flex items-start gap-1.5 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-sm font-medium text-amber-800 dark:text-amber-300">
                    <StickyNote size={14} className="mt-0.5 shrink-0" /> {item.notes}
                  </p>
                )}
                {(() => {
                  const rem = remainingOf(item);
                  const q = Math.min(rem, pick[item.id] ?? rem);
                  const integer = Number.isInteger(rem);
                  return (
                    <div className="mt-3 flex items-stretch gap-2">
                      {integer && rem > 1 && (
                        <div className="flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700">
                          <button type="button" aria-label="Menos" disabled={q <= 1} onClick={() => setPick((p) => ({ ...p, [item.id]: q - 1 }))} className="px-2 text-zinc-600 dark:text-zinc-300 disabled:opacity-30"><Minus size={16} /></button>
                          <span className="w-6 text-center font-bold tabular-nums text-zinc-900 dark:text-white">{q}</span>
                          <button type="button" aria-label="Mais" disabled={q >= rem} onClick={() => setPick((p) => ({ ...p, [item.id]: q + 1 }))} className="px-2 text-zinc-600 dark:text-zinc-300 disabled:opacity-30"><Plus size={16} /></button>
                        </div>
                      )}
                      <button type="button" disabled={busy.has(item.id)} onClick={() => deliver(item)}
                        className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-orange-600 hover:bg-orange-700 py-3 text-base font-bold text-white disabled:opacity-50">
                        {busy.has(item.id) ? <Loader2 size={18} className="animate-spin" /> : <HandPlatter size={18} />}
                        {q < rem ? `Entregar ${q} de ${fmtQty(rem)}` : 'Marcar como entregue'}
                      </button>
                      <button type="button" title="Cancelar item (todo ou parte)" disabled={busy.has(item.id)}
                        aria-label="Cancelar item (todo ou parte)" onClick={() => setCancelTarget({ id: item.id, label: item.comandas?.label ?? `Mesa ${item.comandas?.dining_tables?.number ?? '?'}`, productName: item.product_name, max: rem })}
                        className="rounded-lg border border-red-200 dark:border-red-500/40 px-3 text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 disabled:opacity-40">
                        <XCircle size={18} />
                      </button>
                    </div>
                  );
                })()}
              </article>
            );
          })}
        </div>
      )}

      <CancelItemModal target={cancelTarget} sector="delivery" onClose={() => setCancelTarget(null)}
        onDone={(msg) => { setCancelTarget(null); setToast({ type: 'success', message: msg }); void load(); }} />
    </div>
  );
}

function DeliveredTable({ items }: { items: ProductionItem[] }) {
  if (items.length === 0) return <p className="text-sm text-zinc-500 text-center py-16">Nenhum item entregue hoje.</p>;
  return (
    <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-left text-zinc-500 dark:text-zinc-400">
          <tr>
            <th className="px-4 py-3 font-medium">Mesa</th>
            <th className="px-4 py-3 font-medium">Item</th>
            <th className="px-4 py-3 font-medium">Lançado</th>
            <th className="px-4 py-3 font-medium hidden sm:table-cell">Pronto</th>
            <th className="px-4 py-3 font-medium">Entregue</th>
            <th className="px-4 py-3 font-medium hidden md:table-cell">Por</th>
            <th className="px-4 py-3 font-medium hidden md:table-cell">Tempo total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
          {items.map((i) => {
            const total = i.delivered_at
              ? Math.max(0, Math.round((new Date(i.delivered_at).getTime() - new Date(i.created_at).getTime()) / 60000))
              : null;
            return (
              <tr key={i.id}>
                <td className="px-4 py-2.5 font-semibold">{i.comandas?.label ?? `Mesa ${i.comandas?.dining_tables?.number ?? '?'}`}</td>
                <td className="px-4 py-2.5">{fmtQty(i.quantity)}× {i.product_name}{i.option_label && <span className="text-zinc-500"> — {i.option_label}</span>}{hasSideChanges(i.sides) && <span className="text-zinc-500"> — {sidesChanges(i.sides).join(', ')}</span>}</td>
                <td className="px-4 py-2.5 tabular-nums">{formatTime(i.created_at)}</td>
                <td className="px-4 py-2.5 tabular-nums hidden sm:table-cell">{formatTime(i.ready_at)}</td>
                <td className="px-4 py-2.5 tabular-nums">{formatTime(i.delivered_at)}</td>
                <td className="px-4 py-2.5 hidden md:table-cell">{i.delivered_by_name ?? '—'}</td>
                <td className="px-4 py-2.5 tabular-nums hidden md:table-cell">{total != null ? waitLabel(total) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
