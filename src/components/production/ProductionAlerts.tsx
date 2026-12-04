import { Ban, Check, Loader2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { formatTime } from '../../lib/format';
import { STAGE_STATUS_LABELS } from '../../lib/types';
import type { ProductionAlert } from '../../services/prepService';
import { baseName, fmtQty } from './shared';

const KIND_LABEL: Record<ProductionAlert['kind'], string> = {
  item_removed: 'Item cancelado', qty_reduced: 'Quantidade reduzida', comanda_cancelled: 'Comanda cancelada',
};

/** "Pare o preparo": itens cancelados que já estavam em andamento. Ficam até alguém confirmar. */
export function ProductionAlerts({ alerts, busy, onAck }: { alerts: ProductionAlert[]; busy: Set<string>; onAck: (alert: ProductionAlert) => void }) {
  if (alerts.length === 0) return null;
  return (
    <section role="alert" className="rounded-2xl border-2 border-red-500 bg-red-50 dark:bg-red-500/10 p-3 space-y-2 animate-pulse">
      <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-red-700 dark:text-red-400"><Ban size={16} /> Pare o preparo destes itens</h3>
      {alerts.map((a) => (
        <div key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-white dark:bg-zinc-900 border border-red-200 dark:border-red-500/30 px-3 py-2">
          <span className="rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-bold uppercase text-white">{KIND_LABEL[a.kind]}</span>
          <span className="font-extrabold text-zinc-900 dark:text-white">{a.comanda_label ?? `Mesa ${a.table_number ?? '?'}`}</span>
          <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            {a.kind === 'qty_reduced' ? '−' : ''}{fmtQty(a.quantity)}× {baseName(a.product_name, a.variant_label)}
            {a.variant_label && <span className="ml-1 text-orange-600 dark:text-orange-400">({a.variant_label})</span>}
            {a.option_label && <span className="ml-1 text-zinc-500 dark:text-zinc-400">· {a.option_label}</span>}
          </span>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            estava {STAGE_STATUS_LABELS[a.stage_status].toLowerCase()} · {formatTime(a.created_at)}
            {a.created_by_name && <> · por {a.created_by_name}</>}
            {a.reason && <> · motivo: <span className="font-medium text-zinc-700 dark:text-zinc-300">{a.reason}</span></>}
          </span>
          <Button variant="danger" size="lg" className="ml-auto" disabled={busy.has(a.id)} onClick={() => onAck(a)}>
            {busy.has(a.id) ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Entendi, parei
          </Button>
        </div>
      ))}
    </section>
  );
}
