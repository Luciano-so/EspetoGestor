import { Check, Clock, Loader2, Play, ShoppingBag, StickyNote, Timer, Truck, Undo2, XCircle } from 'lucide-react';
import { SidesSummary } from '../comandas/SidesPicker';
import { Button } from '../ui/Button';
import { formatTime } from '../../lib/format';
import { STAGE_SECTOR_LABELS, STAGE_STATUS_LABELS, type StageSector, type StageStatus } from '../../lib/types';
import type { StageOrder } from '../../services/prepService';
import {
  clock, fmtQty, minutesSince, PRAZO_UI, shortName, STAGE_CHIP, stageTimer, waitLabel, waitTone,
} from './shared';
/** Card compacto (pensado para ~20 pedidos visíveis ao mesmo tempo). */
export function StageCard({ stage, sector, now, busy, onMove, onCancel }: {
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
            {other.sector === 'kitchen' ? 'Cozinha' : 'Churrasqueira'}: {STAGE_STATUS_LABELS[other.status]}
          </span>
        )}
        <span className={`ml-auto flex items-center gap-1 text-xs font-bold tabular-nums whitespace-nowrap ${tone.text}`}
          title={`Lançado às ${formatTime(item.created_at)}`}>
          {stage.status === 'done'
            ? <span className="text-emerald-600 dark:text-emerald-400">pronto {formatTime(stage.finished_at)}</span>
            : <><Clock size={12} /> {waitLabel(waited)}</>}
        </span>
      </div>

      {item.takeaway && (
        <p className="mt-1 flex items-center gap-1.5 rounded-md bg-violet-600 px-2 py-1 text-sm font-black uppercase tracking-wide text-white">
          <ShoppingBag size={16} /> Para viagem · embalar
        </p>
      )}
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

      {stage.status === 'done' ? (
        <div className="mt-2 flex items-center gap-2">
          <span className={`flex-1 flex items-center gap-1 text-xs font-semibold ${item.prep_status === 'ready' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
            {item.prep_status === 'ready'
              ? <><Truck size={13} /> Liberado para entrega</>
              : <><Clock size={13} /> Aguardando {other ? STAGE_SECTOR_LABELS[other.sector].toLowerCase() : 'outra etapa'}</>}
          </span>
          <Button variant="outline" disabled={busy} onClick={() => onMove(stage, 'in_progress')} title="Voltar para Em preparo"><Undo2 size={16} /> Desfazer</Button>
        </div>
      ) : (
        <div className="mt-2 space-y-2">
          {stage.status === 'pending' ? (
            <Button variant="primary" size="lg" className="w-full" disabled={busy} onClick={() => onMove(stage, 'in_progress')}>
              {busy ? <Loader2 size={18} className="animate-spin" /> : <Play size={18} />} Iniciar
            </Button>
          ) : (
            <Button variant="success" size="lg" className="w-full" disabled={busy} onClick={() => onMove(stage, 'done')}>
              {busy ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />} Finalizar
            </Button>
          )}
          <div className="flex items-center justify-between gap-2">
            {stage.status === 'in_progress'
              ? <Button variant="outline" disabled={busy} onClick={() => onMove(stage, 'pending')} title="Voltar para Aguardando"><Undo2 size={16} /> Voltar à fila</Button>
              : <span />}
            <Button variant="danger-ghost" disabled={busy} onClick={() => onCancel(stage)} title="Cancelar item (todo ou parte)"><XCircle size={16} /> Cancelar item</Button>
          </div>
        </div>
      )}    </article>
  );
}
