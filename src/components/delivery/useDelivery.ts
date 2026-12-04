import { useCallback, useEffect, useState } from 'react';
import type { ToastState } from '../ui/Toast';
import { useNewItemAlert } from '../../lib/useAlerts';
import {
  deliverItem, listDeliveredToday, listDeliveryQueue, subscribeProduction, undoDelivery, type ProductionItem,
} from '../../services/prepService';
import { baseName, fmtQty } from '../production/shared';
import { remainingOf, tableLabel } from './deliveryUtils';

/** Fila de entrega: carrega, atualiza em tempo real, entrega (parcial, total ou a mesa toda) e desfaz. */
export function useDelivery() {
  const [queue, setQueue] = useState<ProductionItem[]>([]);
  const [delivered, setDelivered] = useState<ProductionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<ToastState | null>(null);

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

  // Som quando chega item novo na fila (a primeira carga não toca)
  useNewItemAlert(queue.map((i) => i.id), !loading, 'ready');

  const mark = (ids: string[], on: boolean) =>
    setBusy((b) => { const n = new Set(b); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });

  async function undo(itemIds: string[]) {
    try {
      for (const id of itemIds) await undoDelivery(id);
      setToast({ type: 'info', message: itemIds.length > 1 ? 'Entrega desfeita. Os itens voltaram para a fila.' : 'Entrega desfeita. O item voltou para a fila.' });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Não foi possível desfazer' });
    }
    void load();
  }

  /** Entrega parte (ou tudo) de um item. */
  async function deliver(item: ProductionItem, quantity: number) {
    if (busy.has(item.id)) return;
    const rem = remainingOf(item);
    const qty = Math.min(rem, quantity);
    mark([item.id], true);
    const previous = queue;
    if (qty >= rem) setQueue((list) => list.filter((i) => i.id !== item.id));
    try {
      await deliverItem(item.id, qty);
      const where = tableLabel(item);
      setToast({
        type: 'success',
        message: qty < rem ? `Entregue ${fmtQty(qty)} de ${fmtQty(rem)}: ${item.product_name} (${where})` : `Entregue: ${fmtQty(qty)}× ${baseName(item.product_name, item.variant_label)} (${where})`,
        action: { label: 'Desfazer', onClick: () => void undo([item.id]) },
      });
      void load();
    } catch (err) {
      setQueue(previous);
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao registrar entrega' });
    } finally {
      mark([item.id], false);
    }
  }

  /** Entrega todos os itens prontos de uma mesa de uma vez. */
  async function deliverAll(items: ProductionItem[]) {
    const ids = items.map((i) => i.id);
    if (ids.some((id) => busy.has(id))) return;
    mark(ids, true);
    const done: string[] = [];
    let failure: string | null = null;
    for (const item of items) {
      try { await deliverItem(item.id, remainingOf(item)); done.push(item.id); }
      catch (err) { failure = err instanceof Error ? err.message : 'Erro ao registrar entrega'; break; }
    }
    mark(ids, false);
    await load();
    if (failure) setToast({ type: 'error', message: `${done.length} de ${items.length} entregues. ${failure}` });
    else setToast({ type: 'success', message: `${tableLabel(items[0])}: ${done.length} ${done.length === 1 ? 'item entregue' : 'itens entregues'}`, action: { label: 'Desfazer', onClick: () => void undo(done) } });
  }

  return { queue, delivered, loading, live, busy, toast, setToast, load, deliver, deliverAll };
}
