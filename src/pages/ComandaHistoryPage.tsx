import { sidesText } from '../lib/sides';
import { useEffect, useMemo, useState } from 'react';
import {
  Loader2, Search, ScrollText, DoorOpen, Plus, Minus, Pencil, StickyNote, Clock, RotateCcw,
  CheckCircle2, Ban, Wallet, User as UserIcon, ArrowRightLeft, Receipt, ChefHat,
} from 'lucide-react';
import { Modal } from '../components/ui/Modal';
import { formatCurrency, formatDateTime, formatTime } from '../lib/format';
import { listComandaHistory, getComandaLog, comandaLabel, type ComandaHistoryRow, type HistoryStatus } from '../services/comandaService';
import { paymentLabel } from '../lib/payments';
import { ReverseSaleModal } from '../components/comandas/ReverseSaleModal';
import { PREP_SECTOR_LABELS, PREP_STATUS_LABELS, type ComandaEvent, type ComandaItem } from '../lib/types';

function localDate(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  open: { label: 'Aberta', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400' },
  awaiting_payment: { label: 'Aguardando pagamento', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400' },
  closed: { label: 'Fechada', cls: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200' },
  cancelled: { label: 'Cancelada', cls: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400' },
};

const EVENT_STYLE: Record<string, { icon: typeof Plus; cls: string }> = {
  opened: { icon: DoorOpen, cls: 'text-emerald-600 bg-emerald-500/15' },
  item_added: { icon: Plus, cls: 'text-orange-600 bg-orange-500/15' },
  item_removed: { icon: Minus, cls: 'text-red-600 bg-red-500/15' },
  item_changed: { icon: Pencil, cls: 'text-sky-600 bg-sky-500/15' },
  notes: { icon: StickyNote, cls: 'text-amber-600 bg-amber-500/15' },
  customer: { icon: UserIcon, cls: 'text-sky-600 bg-sky-500/15' },
  table_changed: { icon: ArrowRightLeft, cls: 'text-sky-600 bg-sky-500/15' },
  awaiting_payment: { icon: Clock, cls: 'text-amber-600 bg-amber-500/15' },
  reopened: { icon: RotateCcw, cls: 'text-sky-600 bg-sky-500/15' },
  payment: { icon: Wallet, cls: 'text-emerald-600 bg-emerald-500/15' },
  closed: { icon: CheckCircle2, cls: 'text-emerald-600 bg-emerald-500/15' },
  cancelled: { icon: Ban, cls: 'text-red-600 bg-red-500/15' },
  prep_status: { icon: ChefHat, cls: 'text-violet-600 bg-violet-500/15' },
};

function rowTotal(c: ComandaHistoryRow): number {
  if (c.sales) return Number(c.sales.total);
  return (c.comanda_items ?? []).filter((i) => i.prep_status !== 'draft').reduce((s, i) => s + Number(i.total), 0);
}

export function ComandaHistoryPage() {
  const [from, setFrom] = useState(localDate());
  const [to, setTo] = useState(localDate());
  const [status, setStatus] = useState<HistoryStatus>('all');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<ComandaHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selected, setSelected] = useState<ComandaHistoryRow | null>(null);
  const [detail, setDetail] = useState<{ items: ComandaItem[]; events: ComandaEvent[] } | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [reversing, setReversing] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    listComandaHistory({ from, to: to < from ? from : to, status })
      .then((r) => { if (alive) setRows(r); })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : 'Erro ao carregar'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [from, to, status, refresh]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((c) =>
      String(c.dining_tables?.number ?? '').includes(q) || (c.label ?? '').toLowerCase().includes(q) ||
      (c.customer_name ?? '').toLowerCase().includes(q) ||
      (c.notes ?? '').toLowerCase().includes(q));
  }, [rows, search]);

  const summary = useMemo(() => {
    const closed = visible.filter((c) => c.status === 'closed');
    return {
      count: visible.length,
      closed: closed.length,
      cancelled: visible.filter((c) => c.status === 'cancelled').length,
      total: closed.reduce((s, c) => s + rowTotal(c), 0),
    };
  }, [visible]);

  function openDetail(c: ComandaHistoryRow) {
    setSelected(c);
    setDetail(null);
    setDetailError(null);
    getComandaLog(c.id).then(setDetail).catch((e) => setDetailError(e instanceof Error ? e.message : 'Erro ao carregar'));
  }

  const inputCls = 'rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500';

  return (
    <div className="space-y-4">
      {/* Filtros */}
      <div className="flex flex-wrap items-end gap-3 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 shadow-sm">
        <label className="text-xs font-medium text-zinc-500">
          De
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} block mt-1`} />
        </label>
        <label className="text-xs font-medium text-zinc-500">
          Até
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} block mt-1`} />
        </label>
        <label className="text-xs font-medium text-zinc-500">
          Situação
          <select value={status} onChange={(e) => setStatus(e.target.value as HistoryStatus)} className={`${inputCls} block mt-1`}>
            <option value="all">Todas</option>
            <option value="closed">Fechadas</option>
            <option value="cancelled">Canceladas</option>
            <option value="active">Em andamento</option>
          </select>
        </label>
        <div className="relative flex-1 min-w-[12rem]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Mesa, cliente ou observação…"
            className={`${inputCls} w-full pl-9`} />
        </div>
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          ['Comandas', String(summary.count)],
          ['Fechadas', String(summary.closed)],
          ['Canceladas', String(summary.cancelled)],
          ['Total fechado', formatCurrency(summary.total)],
        ].map(([label, value]) => (
          <div key={label} className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 shadow-sm">
            <p className="text-xs text-zinc-500">{label}</p>
            <p className="text-lg font-bold text-zinc-900 dark:text-white tabular-nums">{value}</p>
          </div>
        ))}
      </div>

      {/* Lista */}
      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-zinc-500">
            <Loader2 className="animate-spin mr-2" size={18} /> Carregando…
          </div>
        ) : error ? (
          <p className="text-sm text-red-600 dark:text-red-400 text-center py-16">{error}</p>
        ) : visible.length === 0 ? (
          <p className="text-sm text-zinc-500 text-center py-16">Nenhuma comanda neste período.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-left text-zinc-500 dark:text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Mesa</th>
                  <th className="px-4 py-3 font-medium">Abertura</th>
                  <th className="px-4 py-3 font-medium hidden md:table-cell">Encerramento</th>
                  <th className="px-4 py-3 font-medium hidden sm:table-cell">Itens</th>
                  <th className="px-4 py-3 font-medium">Total</th>
                  <th className="px-4 py-3 font-medium">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
                {visible.map((c) => {
                  const st = STATUS_LABEL[c.status] ?? STATUS_LABEL.closed;
                  const qty = (c.comanda_items ?? []).filter((i) => i.prep_status !== 'draft').reduce((s, i) => s + Number(i.quantity), 0);
                  return (
                    <tr key={c.id} onClick={() => openDetail(c)}
                      className="cursor-pointer hover:bg-orange-50 dark:hover:bg-orange-500/5">
                      <td className="px-4 py-3 font-semibold whitespace-nowrap">
                        {comandaLabel(c)}
                        {c.customer_name && <span className="block text-xs font-normal text-zinc-500">{c.customer_name}</span>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(c.opened_at)}</td>
                      <td className="px-4 py-3 whitespace-nowrap hidden md:table-cell">{c.closed_at ? formatTime(c.closed_at) : '—'}</td>
                      <td className="px-4 py-3 hidden sm:table-cell tabular-nums">{qty}</td>
                      <td className="px-4 py-3 font-semibold tabular-nums">{formatCurrency(rowTotal(c))}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${st.cls}`}>{st.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detalhe */}
      <Modal open={!!selected} onClose={() => setSelected(null)} wide
        title={selected ? `${comandaLabel(selected)} — ${formatDateTime(selected.opened_at)}` : ''}>
        {selected && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2 text-xs">
              <span className={`rounded-full px-2.5 py-1 font-semibold ${(STATUS_LABEL[selected.status] ?? STATUS_LABEL.closed).cls}`}>
                {(STATUS_LABEL[selected.status] ?? STATUS_LABEL.closed).label}
              </span>
              {selected.app_users?.name && (
                <span className="rounded-full bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 text-zinc-600 dark:text-zinc-400">
                  Aberta por {selected.app_users.name}
                </span>
              )}
              {selected.customer_name && (
                <span className="rounded-full bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 text-zinc-600 dark:text-zinc-400">
                  Cliente: {selected.customer_name}
                </span>
              )}
              {selected.cancel_reason && (
                <span className="rounded-full bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400 px-2.5 py-1">
                  Motivo: {selected.cancel_reason}
                </span>
              )}
            </div>

            {detailError ? (
              <p className="text-sm text-red-600 dark:text-red-400">{detailError}</p>
            ) : !detail ? (
              <div className="flex items-center justify-center py-10 text-zinc-500">
                <Loader2 className="animate-spin mr-2" size={18} /> Carregando…
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {/* Itens finais */}
                <section className="space-y-3">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                    <Receipt size={16} className="text-orange-500" /> Itens da comanda
                  </h3>
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 divide-y divide-zinc-100 dark:divide-zinc-800">
                    {detail.items.length === 0 ? (
                      <p className="px-4 py-6 text-center text-sm text-zinc-500">Nenhum item.</p>
                    ) : detail.items.map((i) => (
                      <div key={i.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                        <span className="shrink-0 rounded-md bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-xs font-bold tabular-nums text-zinc-700 dark:text-zinc-300">
                          {Number(i.quantity)}×
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-zinc-900 dark:text-white">
                            {i.product_name}
                            {i.option_label && <span className="ml-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400">{i.option_label}</span>}
                          </p>
                          {i.sides && i.sides.length > 0 && <p className="text-xs text-zinc-600 dark:text-zinc-300">Acompanhamentos: {sidesText(i.sides)}</p>}
                          <p className="text-xs text-zinc-500">
                            {formatCurrency(i.unit_price)} un. · {formatTime(i.created_at)}
                            {i.notes && <> · obs.: {i.notes}</>}
                            {i.prep_sector && i.prep_status && (
                              <> · {PREP_SECTOR_LABELS[i.prep_sector]}{i.prep_status !== 'none' && <>: {PREP_STATUS_LABELS[i.prep_status]}</>}
                                {i.delivered_at && i.prep_status === 'delivered' && <> às {formatTime(i.delivered_at)}</>}</>
                            )}
                          </p>
                        </div>
                        <span className="font-semibold tabular-nums text-zinc-900 dark:text-white">{formatCurrency(i.total)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between px-4 py-3 text-sm font-bold text-zinc-900 dark:text-white">
                      <span>Total</span>
                      <span className="tabular-nums">{formatCurrency(detail.items.reduce((s, i) => s + Number(i.total), 0))}</span>
                    </div>
                  </div>

                  {selected.sales && (
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 px-4 py-3 text-sm space-y-1">
                      <p className="font-semibold text-zinc-800 dark:text-zinc-200">Pagamento</p>
                      {(selected.sales.payments ?? []).map((p, idx) => (
                        <div key={idx} className="flex justify-between text-zinc-600 dark:text-zinc-400">
                          <span>{paymentLabel(p.method)}</span>
                          <span className="tabular-nums">{formatCurrency(p.amount)}</span>
                        </div>
                      ))}
                      <div className="flex justify-between font-bold text-zinc-900 dark:text-white pt-1">
                        <span>Total pago</span>
                        <span className="tabular-nums">{formatCurrency(selected.sales.total)}</span>
                      </div>
                      {selected.status === 'closed' && (
                        <button type="button" onClick={() => setReversing(true)}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-500/40 px-3 py-2 text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10">
                          <RotateCcw size={15} /> Estornar venda
                        </button>
                      )}
                    </div>
                  )}
                  {selected.notes && (
                    <p className="text-sm text-zinc-600 dark:text-zinc-400"><span className="font-medium">Observação:</span> {selected.notes}</p>
                  )}
                </section>

                {/* Linha do tempo */}
                <section className="space-y-3">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                    <ScrollText size={16} className="text-orange-500" /> O que aconteceu
                  </h3>
                  {detail.events.length === 0 ? (
                    <p className="text-sm text-zinc-500">Nenhum registro para esta comanda.</p>
                  ) : (
                    <ol className="relative space-y-3 max-h-[55vh] overflow-y-auto thin-scroll pr-1">
                      {detail.events.map((e) => {
                        const style = EVENT_STYLE[e.event_type] ?? EVENT_STYLE.item_changed;
                        const Icon = style.icon;
                        return (
                          <li key={e.id} className="flex gap-3">
                            <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${style.cls}`}>
                              <Icon size={14} />
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm text-zinc-900 dark:text-white break-words">{e.description}</p>
                              <p className="text-xs text-zinc-500">
                                {formatDateTime(e.created_at)}
                                {e.user_name && <> · {e.user_name}</>}
                              </p>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </section>
              </div>
            )}
          </div>
        )}
      </Modal>
      {reversing && selected?.sales && (
        <ReverseSaleModal comandaId={selected.id} label={comandaLabel(selected)} total={Number(selected.sales.total)}
          onClose={() => setReversing(false)}
          onDone={() => { setReversing(false); setSelected(null); setRefresh((n) => n + 1); }} />
      )}
    </div>
  );
}
