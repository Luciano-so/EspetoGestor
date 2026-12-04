import { SidesSummary } from '../components/comandas/SidesPicker';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Flame, ChefHat, Loader2, Play, Check, Undo2, StickyNote, Clock, AlertTriangle, Truck, Ban, Timer, XCircle } from 'lucide-react';
import { CancelItemModal, type CancelTarget } from '../components/production/CancelItemModal';
import { formatTime } from '../lib/format';
import { Toast, type ToastState } from '../components/ui/Toast';
import {
  listStageBoard, setStageStatus, ackProductionAlert, subscribeProduction, type StageOrder, type ProductionAlert,
} from '../services/prepService';
import { STAGE_SECTOR_LABELS, STAGE_STATUS_LABELS, type StageSector, type StageStatus } from '../lib/types';
import {
  useNow, minutesSince, waitLabel, waitTone, fmtQty, baseName, shortName, LiveBadge, STAGE_CHIP, stageTimer, clock, PRAZO_UI,
} from '../components/production/shared';

const COLUMN_TITLES: Record<StageSector, Record<StageStatus, string>> = {
  grill: { pending: 'Aguardando preparo', in_progress: 'Em preparo', done: 'Finalizados' },
  kitchen: { pending: 'Aguardando', in_progress: 'Em preparo', done: 'Prontos' },
};
const COLUMN_ACCENT: Record<StageStatus, string> = {
  pending: 'border-t-amber-500',
  in_progress: 'border-t-sky-500',
  done: 'border-t-emerald-500',
};

/** Painel de produção de um setor (Churrasqueira ou Cozinha). Cada setor só altera a própria etapa. */
export function ProductionPanelPage({ sector }: { sector: StageSector }) {
  const [stages, setStages] = useState<StageOrder[]>([]);
  const [alerts, setAlerts] = useState<ProductionAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<ToastState | null>(null);
  const now = useNow(1000);
  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null);

  const load = useCallback(async () => {
    try {
      const board = await listStageBoard(sector);
      setStages(board.stages);
      setAlerts(board.alerts);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao carregar pedidos' });
    } finally {
      setLoading(false);
    }
  }, [sector]);

  useEffect(() => {
    setLoading(true);
    void load();
    return subscribeProduction(sector, () => { void load(); }, setLive);
  }, [sector, load]);

  function withBusy(id: string, fn: () => Promise<void>) {
    if (busy.has(id)) return;
    setBusy((b) => new Set(b).add(id));
    fn().finally(() => setBusy((b) => { const n = new Set(b); n.delete(id); return n; }));
  }

  function move(stage: StageOrder, status: StageStatus) {
    withBusy(stage.id, async () => {
      const previous = stages;
      setStages((list) => list.map((s) => (s.id === stage.id
        ? { ...s, status, finished_at: status === 'done' ? new Date().toISOString() : null }
        : s)));
      try {
        await setStageStatus(stage.id, sector, status);
        void load();
      } catch (err) {
        setStages(previous);
        setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao atualizar pedido' });
      }
    });
  }

  function acknowledge(alert: ProductionAlert) {
    withBusy(alert.id, async () => {
      try {
        await ackProductionAlert(alert.id, sector);
        setAlerts((list) => list.filter((a) => a.id !== alert.id));
      } catch (err) {
        setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao confirmar' });
      }
    });
  }

  const columns = useMemo(() => {
    const map: Record<StageStatus, StageOrder[]> = { pending: [], in_progress: [], done: [] };
    for (const s of stages) map[s.status].push(s);
    map.done.sort((a, b) => (b.finished_at ?? '').localeCompare(a.finished_at ?? ''));
    return map;
  }, [stages]);

  const SectorIcon = sector === 'grill' ? Flame : ChefHat;
  // Atrasado: em preparo acima do tempo estimado; ou, sem estimativa/aguardando, pela espera desde o lançamento
  const isLate = (s: StageOrder) => {
    const t = stageTimer(s, now);
    return t.tone === 'late' || (t.tone === 'none' && waitTone(minutesSince(s.comanda_items.created_at, now)).late);
  };
  const lateCount = [...columns.pending, ...columns.in_progress].filter(isLate).length;
  // Média de preparo hoje (etapas finalizadas) — ajuda a calibrar o tempo estimado
  const doneTimes = columns.done.map((s) => stageTimer(s, now)).filter((t) => t.started);
  const avgMin = doneTimes.length ? Math.round(doneTimes.reduce((a, t) => a + t.elapsedSec, 0) / doneTimes.length / 60) : null;

  return (
    <div className="space-y-3">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-zinc-900 dark:text-white">
          <SectorIcon size={20} className="text-orange-500" /> {STAGE_SECTOR_LABELS[sector]}
        </h2>
        <LiveBadge live={live} />
        {avgMin !== null && (
          <span className="flex items-center gap-1 text-xs text-zinc-500" title="Média do tempo de preparo das etapas finalizadas que ainda aparecem no painel">
            <Timer size={13} /> média {avgMin} min
          </span>
        )}
        {lateCount > 0 && (
          <span className="flex items-center gap-1.5 rounded-full bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400 px-3 py-1 text-xs font-bold">
            <AlertTriangle size={14} /> {lateCount} atrasado{lateCount > 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* Avisos: comanda cancelada ou item removido que já estava em preparo — ficam até alguém confirmar */}
      {alerts.length > 0 && (
        <section className="rounded-2xl border-2 border-red-500 bg-red-50 dark:bg-red-500/10 p-3 space-y-2 animate-[pulse_2s_ease-in-out_3]">
          <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-red-700 dark:text-red-400">
            <Ban size={16} /> Pare o preparo destes itens
          </h3>
          {alerts.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-white dark:bg-zinc-900 border border-red-200 dark:border-red-500/30 px-3 py-2">
              <span className="rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-bold uppercase text-white">
                {a.kind === 'item_removed' ? 'Item cancelado' : a.kind === 'qty_reduced' ? 'Quantidade reduzida' : 'Comanda cancelada'}
              </span>
              <span className="font-extrabold text-zinc-900 dark:text-white">{a.comanda_label ?? `Mesa ${a.table_number ?? '?'}`}</span>
              <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                {a.kind === 'qty_reduced' ? '−' : ''}{fmtQty(a.quantity)}× {baseName(a.product_name, a.variant_label)}
                {a.variant_label && <span className="ml-1 text-orange-600 dark:text-orange-400">({a.variant_label})</span>}
                {a.option_label && <span className="ml-1 text-zinc-500">· {a.option_label}</span>}
              </span>
              <span className="text-xs text-zinc-500">
                estava {STAGE_STATUS_LABELS[a.stage_status].toLowerCase()} · {formatTime(a.created_at)}
                {a.created_by_name && <> · por {a.created_by_name}</>}
                {a.reason && <> · motivo: <span className="font-medium text-zinc-700 dark:text-zinc-300">{a.reason}</span></>}
              </span>
              <button type="button" disabled={busy.has(a.id)} onClick={() => acknowledge(a)}
                className="ml-auto flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-700 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50">
                {busy.has(a.id) ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Ciente
              </button>
            </div>
          ))}
        </section>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-24 text-zinc-500">
          <Loader2 className="animate-spin mr-2" size={20} /> Carregando pedidos…
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-3">
          {(['pending', 'in_progress', 'done'] as StageStatus[]).map((status) => {
            const list = columns[status];
            return (
              <section key={status}
                className={`flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 border-t-4 ${COLUMN_ACCENT[status]} bg-zinc-50 dark:bg-zinc-900/60 min-h-[8rem]`}>
                <header className="flex items-center justify-between px-3 py-2">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white">{COLUMN_TITLES[sector][status]}</h3>
                  <span className="rounded-full bg-zinc-200 dark:bg-zinc-800 px-2 py-0.5 text-xs font-bold tabular-nums text-zinc-700 dark:text-zinc-200">
                    {list.length}
                  </span>
                </header>
                <div className="flex-1 space-y-1.5 px-2 pb-2 lg:max-h-[calc(100vh-12rem)] lg:overflow-y-auto thin-scroll">
                  {list.length === 0 ? (
                    <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">Nenhum pedido</p>
                  ) : list.map((s) => (
                    <StageCard key={s.id} stage={s} sector={sector} now={now} busy={busy.has(s.id)} onMove={move}
                      onCancel={(st) => setCancelTarget({
                        id: st.comanda_items.id,
                        label: st.comanda_items.comandas?.label ?? `Mesa ${st.comanda_items.comandas?.dining_tables?.number ?? '?'}`,
                        productName: st.comanda_items.product_name,
                        max: Number(st.comanda_items.quantity) - Number(st.comanda_items.delivered_quantity ?? 0),
                      })} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <CancelItemModal target={cancelTarget} sector={sector} onClose={() => setCancelTarget(null)}
        onDone={(msg) => { setCancelTarget(null); setToast({ type: 'success', message: msg }); void load(); }} />
    </div>
  );
}

/** Card compacto (pensado para ~20 pedidos visíveis ao mesmo tempo). */
function StageCard({ stage, sector, now, busy, onMove, onCancel }: {
  stage: StageOrder;
  sector: StageSector;
  now: number;
  busy: boolean;
  onMove: (s: StageOrder, status: StageStatus) => void;
  onCancel: (s: StageOrder) => void;
}) {
  const item = stage.comanda_items;
  const table = item.comandas?.label ?? `Mesa ${item.comandas?.dining_tables?.number ?? '?'}`;
  const waited = minutesSince(item.created_at, now);
  const timer = stageTimer(stage, now);
  const prazo = PRAZO_UI[timer.tone];
  const waitT = stage.status === 'done' ? waitTone(0) : waitTone(waited);
  // Com tempo estimado e em preparo, o destaque segue o prazo da etapa; senão, a espera desde o lançamento
  const tone = timer.tone !== 'none' && stage.status !== 'done'
    ? { text: waitT.text, card: prazo.card, late: timer.tone === 'late' }
    : waitT;
  const other = item.comanda_item_stages.find((s) => s.sector !== sector);
  const variant = item.variant_label;
  // A descrição ("o que acompanha") só interessa à cozinha, que monta os complementos.
  const showDescription = sector === 'kitchen' && item.item_description;

  return (
    <article className={`rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 px-2.5 py-2 ${tone.card}`}>
      <div className="flex items-center gap-2">
        <span className="text-sm font-extrabold text-zinc-900 dark:text-white whitespace-nowrap">{table}</span>
        {tone.late && <span className="rounded bg-red-600 px-1.5 text-[10px] font-bold uppercase text-white">Atrasado</span>}
        {other && (
          <span className={`rounded-full px-1.5 py-px text-[10px] font-semibold whitespace-nowrap ${STAGE_CHIP[other.status]}`}
            title={`${STAGE_SECTOR_LABELS[other.sector]}: ${STAGE_STATUS_LABELS[other.status]}`}>
            {other.sector === 'kitchen' ? 'Coz' : 'Churr'}: {STAGE_STATUS_LABELS[other.status]}
          </span>
        )}
        <span className={`ml-auto flex items-center gap-1 text-xs font-bold tabular-nums whitespace-nowrap ${tone.text}`}
          title={`Lançado às ${formatTime(item.created_at)}`}>
          {stage.status === 'done'
            ? <span className="text-emerald-600 dark:text-emerald-400">pronto {formatTime(stage.finished_at)}</span>
            : <><Clock size={12} /> {waitLabel(waited)}</>}
        </span>
      </div>

      <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
        <span className="text-base font-extrabold tabular-nums text-orange-600 dark:text-orange-400">{fmtQty(item.quantity)}×</span>
        <span className="text-sm font-semibold leading-tight text-zinc-900 dark:text-white" title={item.product_name}>{shortName(item.product_name, variant)}</span>
        {variant && <span className="rounded bg-orange-600 px-1.5 text-[11px] font-bold text-white">{variant}</span>}
        {item.option_label && <span className="rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">{item.option_label}</span>}
      </div>
      {item.sides && item.sides.length > 0 && (stage.sector === 'kitchen' || item.sides.some((s) => s.action !== 'keep')) && (
        <div className="mt-1 rounded-md bg-zinc-50 dark:bg-zinc-800/60 px-2 py-1 text-xs">
          <SidesSummary sides={item.sides} compact={stage.sector !== 'kitchen'} />
        </div>
      )}

      {(timer.started || timer.est) && (
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
          {timer.est ? <span className="text-zinc-500">est. {timer.est} min</span> : null}
          {timer.started && (
            <span className="flex items-center gap-0.5 font-semibold text-zinc-700 dark:text-zinc-200" title="Tempo de preparo desta etapa (desde Iniciar)">
              <Timer size={11} /> {clock(timer.elapsedSec)}
            </span>
          )}
          {timer.started && timer.remainingSec !== null && stage.status !== 'done' && (
            <span className="text-zinc-500">{timer.remainingSec >= 0 ? `faltam ${clock(timer.remainingSec)}` : `passou ${clock(-timer.remainingSec)}`}</span>
          )}
          {timer.tone !== 'none' && (
            <span className={`rounded-full px-1.5 py-px font-bold ${prazo.chip}`}>{prazo.label}</span>
          )}
          {timer.started && timer.est && stage.status !== 'done' && (
            <span className="basis-full h-1 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
              <span className={`block h-full ${prazo.bar}`} style={{ width: `${Math.min(100, (timer.elapsedSec / (timer.est * 60)) * 100)}%` }} />
            </span>
          )}
        </div>
      )}
      {showDescription && (
        <p className="mt-0.5 text-xs font-medium text-violet-700 dark:text-violet-300">{item.item_description}</p>
      )}
      {item.notes && (
        <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
          <StickyNote size={11} className="shrink-0" /> {item.notes}
        </p>
      )}

      <div className="mt-1.5 flex items-center gap-1.5">
        {stage.status === 'done' ? (
          <>
            <span className={`flex-1 flex items-center gap-1 text-xs font-semibold ${item.prep_status === 'ready' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {item.prep_status === 'ready'
                ? <><Truck size={13} /> Liberado para entrega</>
                : <><Clock size={13} /> Aguardando {other ? STAGE_SECTOR_LABELS[other.sector].toLowerCase() : 'outra etapa'}</>}
            </span>
            <button type="button" disabled={busy} onClick={() => onMove(stage, 'in_progress')} title="Desfazer (voltar para Em preparo)"
              className="rounded-md border border-zinc-300 dark:border-zinc-700 p-1 text-zinc-500 hover:text-zinc-800 dark:hover:text-white disabled:opacity-40">
              <Undo2 size={14} />
            </button>
          </>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => onCancel(stage)} title="Cancelar item (todo ou parte)"
              className="rounded-md border border-red-200 dark:border-red-500/40 p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 disabled:opacity-40">
              <XCircle size={14} />
            </button>
            {stage.status === 'in_progress' && (
              <button type="button" disabled={busy} onClick={() => onMove(stage, 'pending')} title="Voltar para Aguardando"
                className="rounded-md border border-zinc-300 dark:border-zinc-700 p-1.5 text-zinc-500 hover:text-zinc-800 dark:hover:text-white disabled:opacity-40">
                <Undo2 size={14} />
              </button>
            )}
            {stage.status === 'pending' ? (
              <button type="button" disabled={busy} onClick={() => onMove(stage, 'in_progress')}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-sky-600 hover:bg-sky-700 py-1.5 text-sm font-bold text-white disabled:opacity-50">
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Iniciar
              </button>
            ) : (
              <button type="button" disabled={busy} onClick={() => onMove(stage, 'done')}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 py-1.5 text-sm font-bold text-white disabled:opacity-50">
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Finalizar
              </button>
            )}
          </>
        )}
      </div>
    </article>
  );
}
