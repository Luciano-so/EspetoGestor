import { useState } from 'react';
import { History, Loader2, Truck } from 'lucide-react';
import { DeliveredList } from '../components/delivery/DeliveredList';
import { DeliveryLegend, DeliveryTableCard } from '../components/delivery/DeliveryTableCard';
import { groupByTable } from '../components/delivery/deliveryUtils';
import { useDelivery } from '../components/delivery/useDelivery';
import { CancelItemModal, type CancelTarget } from '../components/production/CancelItemModal';
import { LiveBadge, useNow } from '../components/production/shared';
import { Button } from '../components/ui/Button';
import { SoundToggle } from '../components/ui/SoundToggle';
import { Toast } from '../components/ui/Toast';

/** Fila de entrega: um cartão por mesa com os itens prontos, para o garçom levar tudo de uma vez. */
export function DeliveryPage() {
  const { queue, delivered, loading, live, busy, toast, setToast, load, deliver, deliverAll } = useDelivery();
  const [showDelivered, setShowDelivered] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null);
  const now = useNow();
  const groups = groupByTable(queue);

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-zinc-900 dark:text-white">
          <Truck size={20} className="text-orange-500" /> Aguardando entrega
          <span className="rounded-full bg-zinc-200 dark:bg-zinc-800 px-2.5 py-0.5 text-sm tabular-nums" title="Mesas / itens">{groups.length} {groups.length === 1 ? 'mesa' : 'mesas'} · {queue.length} {queue.length === 1 ? 'item' : 'itens'}</span>
        </h2>
        <LiveBadge live={live} />
        <div className="flex-1" />
        <SoundToggle testKind="ready" />
        <Button variant={showDelivered ? 'primary' : 'outline'} pressed={showDelivered} onClick={() => setShowDelivered((v) => !v)}>
          <History size={16} /> Entregues hoje ({delivered.length})
        </Button>
      </div>

      {!showDelivered && <DeliveryLegend />}

      {loading ? (
        <div className="flex items-center justify-center py-24 text-zinc-500 dark:text-zinc-400"><Loader2 className="animate-spin mr-2" size={20} /> Carregando…</div>
      ) : showDelivered ? (
        <DeliveredList items={delivered} />
      ) : groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-zinc-500 dark:text-zinc-400">
          <Truck size={36} className="mb-2 opacity-50" /> Nada aguardando entrega
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 items-start">
          {groups.map((g) => (
            <DeliveryTableCard key={g.key} group={g} now={now} busy={busy} onDeliver={(i, q) => void deliver(i, q)} onDeliverAll={(items) => void deliverAll(items)}
              onCancel={(i) => setCancelTarget({ id: i.id, label: g.label, productName: i.product_name, max: +(Number(i.quantity) - Number(i.delivered_quantity ?? 0)).toFixed(3) })} />
          ))}
        </div>
      )}

      <CancelItemModal target={cancelTarget} sector="delivery" onClose={() => setCancelTarget(null)}
        onDone={(msg) => { setCancelTarget(null); setToast({ type: 'success', message: msg }); void load(); }} />
    </div>
  );
}
