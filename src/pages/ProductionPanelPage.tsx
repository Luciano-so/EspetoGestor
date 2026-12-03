import { useCallback, useEffect, useMemo, useState } from 'react';
import { Flame, ChefHat, Loader2, Play, Check, Undo2, StickyNote, Clock, AlertTriangle, Truck } from 'lucide-react';
import { formatTime } from '../lib/format';
import { Toast, type ToastState } from '../components/ui/Toast';
import { listStageBoard, setStageStatus, subscribeProduction, type StageOrder } from '../services/prepService';
import { STAGE_SECTOR_LABELS, STAGE_STATUS_LABELS, type StageSector, type StageStatus } from '../lib/types';
import {
  useNow, minutesSince, waitLabel, waitTone, fmtQty, baseName, LiveBadge, STAGE_CHIP,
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
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<ToastState | null>(null);
  const now = useNow();

  const load = useCallback(async () => {
    try {
      setStages(await listStageBoard(sector));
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

  async function move(stage: StageOrder, status: StageStatus) {
    if (busy.has(stage.id)) return;
    setBusy((b) => new Set(b).add(stage.id));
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
    } finally {
      setBusy((b) => { const n = new Set(b); n.delete(stage.id); return n; });
    }
  }

  const columns = useMemo(() => {
    const map: Record<StageStatus, StageOrder[]> = { pending: [], in_progress: [], done: [] };
    for (const s of stages) map[s.status].push(s);
    map.done.sort((a, b) => (b.finished_at ?? '').localeCompare(a.finished_at ?? ''));
    return map;
  }, [stages]);

  const SectorIcon = sector === 'grill' ? Flame : ChefHat;
  const lateCount = [...columns.pending, ...columns.in_progress]
    .filter((s) => waitTone(minutesSince(s.comanda_items.created_at, now)).late).length;

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-zinc-900 dark:text-white">
          <SectorIcon size={20} className="text-orange-500" /> {STAGE_SECTOR_LABELS[sector]}
        </h2>
        <LiveBadge live={live} />
        {lateCount > 0 && (
          <span className="flex items-center gap-1.5 rounded-full bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400 px-3 py-1 text-xs font-bold">
            <AlertTriangle size={14} /> {lateCount} atrasado{lateCount > 1 ? 's' : ''}
          </span>
        )}
        {sector === 'kitchen' && (
          <p className="text-xs text-zinc-500">Mostra só a etapa da cozinha (complementos e montagem). A churrasqueira aparece apenas para consulta.</p>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24 text-zinc-500">
          <Loader2 className="animate-spin mr-2" size={20} /> Carregando pedidos…
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {(['pending', 'in_progress', 'done'] as StageStatus[]).map((status) => {
            const list = columns[status];
            return (
              <section key={status}
                className={`flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 border-t-4 ${COLUMN_ACCENT[status]} bg-zinc-50 dark:bg-zinc-900/60 min-h-[12rem]`}>
                <header className="flex items-center justify-between px-4 py-3">
                  <h3 className="text-base font-bold text-zinc-900 dark:text-white">{COLUMN_TITLES[sector][status]}</h3>
                  <span className="rounded-full bg-zinc-200 dark:bg-zinc-800 px-2.5 py-0.5 text-sm font-bold tabular-nums text-zinc-700 dark:text-zinc-200">
                    {list.length}
                  </span>
                </header>
                <div className="flex-1 space-y-3 px-3 pb-3 lg:max-h-[calc(100vh-14rem)] lg:overflow-y-auto thin-scroll">
                  {list.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-10 text-sm text-zinc-400">
                      <SectorIcon size={28} className="mb-2 opacity-50" /> Nenhum pedido
                    </div>
                  ) : list.map((s) => (
                    <StageCard key={s.id} stage={s} sector={sector} now={now} busy={busy.has(s.id)} onMove={move} />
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

function StageCard({ stage, sector, now, busy, onMove }: {
  stage: StageOrder;
  sector: StageSector;
  now: number;
  busy: boolean;
  onMove: (s: StageOrder, status: StageStatus) => void;
}) {
  const item = stage.comanda_items;
  const table = item.comandas?.dining_tables?.number;
  const waited = minutesSince(item.created_at, now);
  const tone = stage.status === 'done' ? waitTone(0) : waitTone(waited);
  const other = item.comanda_item_stages.find((s) => s.sector !== sector);
  const variant = item.variant_label;
  const isComplement = sector === 'kitchen' && item.prep_flow === 'grill_kitchen';

  return (
    <article className={`rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-sm p-3.5 ${tone.card}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xl font-extrabold leading-tight text-zinc-900 dark:text-white">Mesa {table ?? '?'}</p>
          {item.comandas?.customer_name && <p className="text-xs text-zinc-500 truncate">{item.comandas.customer_name}</p>}
        </div>
        <div className={`text-right shrink-0 ${tone.text}`}>
          {stage.status !== 'done' ? (
            <p className="flex items-center justify-end gap-1 text-lg font-bold tabular-nums"><Clock size={16} /> {waitLabel(waited)}</p>
          ) : (
            <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">pronto {formatTime(stage.finished_at)}</p>
          )}
          <p className="text-[11px] text-zinc-400">lançado {formatTime(item.created_at)}</p>
        </div>
      </div>

      {tone.late && (
        <p className="mt-2 inline-flex items-center gap-1 rounded-md bg-red-500/15 px-2 py-0.5 text-xs font-bold uppercase text-red-600 dark:text-red-400">
          <AlertTriangle size={12} /> Prioridade — aguardando há {waitLabel(waited)}
        </p>
      )}

      <div className="mt-2.5 flex items-start gap-2.5">
        <span className="shrink-0 rounded-lg bg-orange-500/15 px-2 py-0.5 text-2xl font-extrabold tabular-nums text-orange-600 dark:text-orange-400">
          {fmtQty(item.quantity)}×
        </span>
        <div className="min-w-0">
          {isComplement && <p className="text-xs font-bold uppercase tracking-wide text-violet-600 dark:text-violet-400">Complementos / montagem</p>}
          <p className="text-lg font-semibold leading-snug text-zinc-900 dark:text-white break-words">{baseName(item.product_name, variant)}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {variant && (
              <span className="rounded-md bg-orange-600 px-2 py-0.5 text-sm font-bold text-white">{variant}</span>
            )}
            {item.option_label && (
              <span className="rounded-md bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-sm font-semibold text-zinc-700 dark:text-zinc-200">{item.option_label}</span>
            )}
          </div>
        </div>
      </div>

      {item.item_description && (
        <p className={`mt-2 text-sm ${isComplement ? 'font-semibold text-violet-700 dark:text-violet-300' : 'text-zinc-500 dark:text-zinc-400'}`}>
          {item.item_description}
        </p>
      )}

      {item.notes && (
        <p className="mt-2.5 flex items-start gap-1.5 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-sm font-medium text-amber-800 dark:text-amber-300">
          <StickyNote size={14} className="mt-0.5 shrink-0" /> {item.notes}
        </p>
      )}

      {other && (
        <p className="mt-2.5 flex items-center gap-1.5 text-xs text-zinc-500">
          {other.sector === 'kitchen' ? <ChefHat size={14} /> : <Flame size={14} />}
          {STAGE_SECTOR_LABELS[other.sector]}:
          <span className={`rounded-full px-2 py-0.5 font-semibold ${STAGE_CHIP[other.status]}`}>{STAGE_STATUS_LABELS[other.status]}</span>
        </p>
      )}

      {stage.status === 'done' ? (
        <div className="mt-3 flex items-center gap-2">
          <p className={`flex-1 flex items-center gap-1.5 text-sm font-semibold ${item.prep_status === 'ready' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
            {item.prep_status === 'ready'
              ? <><Truck size={16} /> Liberado para entrega</>
              : <><Clock size={16} /> Aguardando {other ? STAGE_SECTOR_LABELS[other.sector].toLowerCase() : 'outra etapa'}</>}
          </p>
          <button type="button" disabled={busy} onClick={() => onMove(stage, 'in_progress')} title="Desfazer (voltar para Em preparo)"
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 p-2 text-zinc-500 hover:text-zinc-800 dark:hover:text-white disabled:opacity-40">
            <Undo2 size={16} />
          </button>
        </div>
      ) : (
        <div className="mt-3 flex gap-2">
          {stage.status === 'in_progress' && (
            <button type="button" disabled={busy} onClick={() => onMove(stage, 'pending')} title="Voltar para Aguardando"
              className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 text-zinc-500 hover:text-zinc-800 dark:hover:text-white disabled:opacity-40">
              <Undo2 size={18} />
            </button>
          )}
          {stage.status === 'pending' ? (
            <button type="button" disabled={busy} onClick={() => onMove(stage, 'in_progress')}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-700 py-3 text-base font-bold text-white disabled:opacity-50">
              {busy ? <Loader2 size={18} className="animate-spin" /> : <Play size={18} />} Iniciar preparo
            </button>
          ) : (
            <button type="button" disabled={busy} onClick={() => onMove(stage, 'done')}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 py-3 text-base font-bold text-white disabled:opacity-50">
              {busy ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />} Finalizar
            </button>
          )}
        </div>
      )}
    </article>
  );
}
