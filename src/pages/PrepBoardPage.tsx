import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChefHat, CupSoda, Package, Loader2, Play, Check, HandPlatter, Undo2, StickyNote, Clock, History, Wifi, WifiOff,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatTime } from '../lib/format';
import { Toast, type ToastState } from '../components/ui/Toast';
import { listPrepQueue, listDeliveredToday, setPrepStatus, type PrepOrder } from '../services/prepService';
import { PREP_SECTOR_LABELS, type PrepSector, type PrepStatus } from '../lib/types';

const SECTOR_ICON: Record<PrepSector, typeof ChefHat> = { kitchen: ChefHat, buffet: CupSoda, other: Package };

const COLUMNS: { status: Exclude<PrepStatus, 'delivered'>; title: string; accent: string }[] = [
  { status: 'pending', title: 'Aguardando', accent: 'border-t-amber-500' },
  { status: 'preparing', title: 'Em preparação', accent: 'border-t-sky-500' },
  { status: 'ready', title: 'Prontos', accent: 'border-t-emerald-500' },
];

/** Minutos desde um horário (ISO). */
function minutesSince(iso: string | null | undefined, now: number): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
}

function waitLabel(min: number): string {
  if (min < 1) return 'agora';
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
}

/** Cor do tempo de espera: até 10 min normal, até 20 atenção, acima disso urgente. */
function waitTone(min: number): { text: string; card: string } {
  if (min >= 20) return { text: 'text-red-600 dark:text-red-400', card: 'ring-2 ring-red-500/70' };
  if (min >= 10) return { text: 'text-amber-600 dark:text-amber-400', card: 'ring-2 ring-amber-400/60' };
  return { text: 'text-zinc-500 dark:text-zinc-400', card: '' };
}

function fmtQty(q: number): string {
  return Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
}

export function PrepBoardPage({ initialSector = 'kitchen' }: { initialSector?: PrepSector }) {
  const [sector, setSector] = useState<PrepSector>(initialSector);
  const [orders, setOrders] = useState<PrepOrder[]>([]);
  const [delivered, setDelivered] = useState<PrepOrder[]>([]);
  const [showDelivered, setShowDelivered] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<ToastState | null>(null);
  const [live, setLive] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const reloadTimer = useRef<number | null>(null);

  useEffect(() => { setSector(initialSector); }, [initialSector]);

  const load = useCallback(async () => {
    try {
      const [queue, done] = await Promise.all([listPrepQueue(sector), listDeliveredToday(sector)]);
      setOrders(queue);
      setDelivered(done);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao carregar pedidos' });
    } finally {
      setLoading(false);
    }
  }, [sector]);

  // Agrupa várias notificações seguidas numa única recarga.
  const scheduleReload = useCallback(() => {
    if (reloadTimer.current) window.clearTimeout(reloadTimer.current);
    reloadTimer.current = window.setTimeout(() => { void load(); }, 300);
  }, [load]);

  useEffect(() => {
    setLoading(true);
    void load();

    // Atualização automática: tempo real + verificação periódica de segurança.
    const channel = supabase
      .channel(`prep-board-${sector}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'comanda_items' }, scheduleReload)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'comandas' }, scheduleReload)
      .subscribe((status) => setLive(status === 'SUBSCRIBED'));
    const poll = window.setInterval(() => { void load(); }, 20000);
    const onFocus = () => { void load(); };
    window.addEventListener('focus', onFocus);

    return () => {
      supabase.removeChannel(channel);
      window.clearInterval(poll);
      window.removeEventListener('focus', onFocus);
      if (reloadTimer.current) window.clearTimeout(reloadTimer.current);
    };
  }, [sector, load, scheduleReload]);

  // Relógio para o tempo de espera.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(t);
  }, []);

  async function move(order: PrepOrder, status: PrepStatus) {
    if (busy.has(order.id)) return;
    setBusy((b) => new Set(b).add(order.id));
    // Atualização otimista: o card muda de coluna na hora.
    const previous = orders;
    setOrders((list) => status === 'delivered'
      ? list.filter((o) => o.id !== order.id)
      : list.map((o) => (o.id === order.id ? { ...o, prep_status: status } : o)));
    try {
      await setPrepStatus(order.id, status);
      if (status === 'delivered') void load();
    } catch (err) {
      setOrders(previous);
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao atualizar pedido' });
    } finally {
      setBusy((b) => { const n = new Set(b); n.delete(order.id); return n; });
    }
  }

  const byStatus = useMemo(() => {
    const map: Record<string, PrepOrder[]> = { pending: [], preparing: [], ready: [] };
    for (const o of orders) (map[o.prep_status ?? 'pending'] ??= []).push(o);
    return map;
  }, [orders]);

  const SectorIcon = SECTOR_ICON[sector];

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-1 shadow-sm">
          {(Object.keys(PREP_SECTOR_LABELS) as PrepSector[]).map((s) => {
            const Icon = SECTOR_ICON[s];
            const active = s === sector;
            return (
              <button key={s} type="button" onClick={() => setSector(s)}
                className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                  active ? 'bg-orange-600 text-white' : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'}`}>
                <Icon size={16} /> {PREP_SECTOR_LABELS[s]}
              </button>
            );
          })}
        </div>
        <span className={`flex items-center gap-1.5 text-xs font-medium ${live ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-400'}`}
          title={live ? 'Recebendo pedidos em tempo real' : 'Reconectando… a lista também é atualizada a cada 20 segundos'}>
          {live ? <Wifi size={14} /> : <WifiOff size={14} />} {live ? 'Ao vivo' : 'Reconectando'}
        </span>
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
          <Loader2 className="animate-spin mr-2" size={20} /> Carregando pedidos…
        </div>
      ) : showDelivered ? (
        <DeliveredList orders={delivered} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {COLUMNS.map((col) => {
            const list = byStatus[col.status] ?? [];
            return (
              <section key={col.status}
                className={`flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 border-t-4 ${col.accent} bg-zinc-50 dark:bg-zinc-900/60 min-h-[12rem]`}>
                <header className="flex items-center justify-between px-4 py-3">
                  <h2 className="text-base font-bold text-zinc-900 dark:text-white">{col.title}</h2>
                  <span className="rounded-full bg-zinc-200 dark:bg-zinc-800 px-2.5 py-0.5 text-sm font-bold tabular-nums text-zinc-700 dark:text-zinc-200">
                    {list.length}
                  </span>
                </header>
                <div className="flex-1 space-y-3 px-3 pb-3 lg:max-h-[calc(100vh-15rem)] lg:overflow-y-auto thin-scroll">
                  {list.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-10 text-sm text-zinc-400">
                      <SectorIcon size={28} className="mb-2 opacity-50" />
                      Nenhum pedido
                    </div>
                  ) : list.map((o) => (
                    <OrderCard key={o.id} order={o} now={now} busy={busy.has(o.id)} onMove={move} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function OrderCard({ order, now, busy, onMove }: {
  order: PrepOrder;
  now: number;
  busy: boolean;
  onMove: (o: PrepOrder, s: PrepStatus) => void;
}) {
  const status = (order.prep_status ?? 'pending') as PrepStatus;
  // Espera total desde o lançamento; no "Pronto", mostra também há quanto tempo está pronto.
  const waited = minutesSince(order.created_at, now);
  const tone = status === 'ready' ? waitTone(minutesSince(order.ready_at, now) * 2) : waitTone(waited);
  const table = order.comandas?.dining_tables?.number;

  const primary: Record<Exclude<PrepStatus, 'delivered'>, { label: string; next: PrepStatus; icon: typeof Play; cls: string }> = {
    pending: { label: 'Iniciar preparo', next: 'preparing', icon: Play, cls: 'bg-sky-600 hover:bg-sky-700' },
    preparing: { label: 'Pronto', next: 'ready', icon: Check, cls: 'bg-emerald-600 hover:bg-emerald-700' },
    ready: { label: 'Entregue', next: 'delivered', icon: HandPlatter, cls: 'bg-orange-600 hover:bg-orange-700' },
  };
  const back: Partial<Record<PrepStatus, PrepStatus>> = { preparing: 'pending', ready: 'preparing' };
  const action = status !== 'delivered' ? primary[status] : null;
  const ActionIcon = action?.icon ?? Check;

  return (
    <article className={`rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-sm p-3.5 ${tone.card}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xl font-extrabold leading-tight text-zinc-900 dark:text-white">Mesa {table ?? '?'}</p>
          {order.comandas?.customer_name && (
            <p className="text-xs text-zinc-500 truncate">{order.comandas.customer_name}</p>
          )}
        </div>
        <div className={`text-right shrink-0 ${tone.text}`}>
          <p className="flex items-center justify-end gap-1 text-lg font-bold tabular-nums">
            <Clock size={16} /> {waitLabel(waited)}
          </p>
          <p className="text-[11px] text-zinc-400">lançado {formatTime(order.created_at)}</p>
        </div>
      </div>

      <div className="mt-2.5 flex items-start gap-2.5">
        <span className="shrink-0 rounded-lg bg-orange-500/15 px-2 py-0.5 text-2xl font-extrabold tabular-nums text-orange-600 dark:text-orange-400">
          {fmtQty(order.quantity)}×
        </span>
        <div className="min-w-0">
          <p className="text-lg font-semibold leading-snug text-zinc-900 dark:text-white break-words">{order.product_name}</p>
          {order.option_label && (
            <span className="mt-1 inline-block rounded-md bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-sm font-semibold text-zinc-700 dark:text-zinc-200">
              {order.option_label}
            </span>
          )}
        </div>
      </div>

      {order.notes && (
        <p className="mt-2.5 flex items-start gap-1.5 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-sm font-medium text-amber-800 dark:text-amber-300">
          <StickyNote size={14} className="mt-0.5 shrink-0" /> {order.notes}
        </p>
      )}

      {status === 'ready' && order.ready_at && (
        <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">Pronto às {formatTime(order.ready_at)} — aguardando retirada</p>
      )}

      {action && (
        <div className="mt-3 flex gap-2">
          {back[status] && (
            <button type="button" disabled={busy} onClick={() => onMove(order, back[status]!)}
              title="Voltar uma etapa"
              className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 text-zinc-500 hover:text-zinc-800 dark:hover:text-white disabled:opacity-40">
              <Undo2 size={18} />
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => onMove(order, action.next)}
            className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-3 text-base font-bold text-white transition-colors disabled:opacity-50 ${action.cls}`}>
            {busy ? <Loader2 size={18} className="animate-spin" /> : <ActionIcon size={18} />} {action.label}
          </button>
        </div>
      )}
    </article>
  );
}

function DeliveredList({ orders }: { orders: PrepOrder[] }) {
  if (orders.length === 0) {
    return <p className="text-sm text-zinc-500 text-center py-16">Nenhum pedido entregue hoje.</p>;
  }
  return (
    <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-left text-zinc-500 dark:text-zinc-400">
          <tr>
            <th className="px-4 py-3 font-medium">Mesa</th>
            <th className="px-4 py-3 font-medium">Pedido</th>
            <th className="px-4 py-3 font-medium">Lançado</th>
            <th className="px-4 py-3 font-medium hidden sm:table-cell">Pronto</th>
            <th className="px-4 py-3 font-medium">Entregue</th>
            <th className="px-4 py-3 font-medium hidden md:table-cell">Tempo total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
          {orders.map((o) => {
            const total = o.delivered_at
              ? Math.max(0, Math.round((new Date(o.delivered_at).getTime() - new Date(o.created_at).getTime()) / 60000))
              : null;
            return (
              <tr key={o.id}>
                <td className="px-4 py-2.5 font-semibold">Mesa {o.comandas?.dining_tables?.number ?? '?'}</td>
                <td className="px-4 py-2.5">
                  {fmtQty(o.quantity)}× {o.product_name}
                  {o.option_label && <span className="text-zinc-500"> — {o.option_label}</span>}
                </td>
                <td className="px-4 py-2.5 tabular-nums">{formatTime(o.created_at)}</td>
                <td className="px-4 py-2.5 tabular-nums hidden sm:table-cell">{o.ready_at ? formatTime(o.ready_at) : '—'}</td>
                <td className="px-4 py-2.5 tabular-nums">{formatTime(o.delivered_at)}</td>
                <td className="px-4 py-2.5 tabular-nums hidden md:table-cell">{total != null ? waitLabel(total) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
