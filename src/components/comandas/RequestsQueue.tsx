import { BellRing, Check, Loader2, Play, X } from 'lucide-react';
import { formatTime } from '../../lib/format';
import { REQUEST_KIND_SHORT, type ServiceRequest } from '../../lib/serviceRequests';
import type { Comanda } from '../../lib/types';
import { comandaLabel } from '../../services/comandaService';
import { minutesSince, useNow, waitLabel, waitTone } from '../production/shared';
import { REQUEST_ICON, REQUEST_TONE } from './RequestControls';
import type { ServiceRequestsState } from './useServiceRequests';

const act = 'inline-flex h-9 items-center justify-center gap-1 rounded-lg px-2.5 text-sm font-semibold disabled:opacity-50';

/** Fila de chamados dos clientes (do mais antigo para o mais novo). Discreta: só ocupa espaço quando há chamado. */
export function RequestsQueue({ state, comandas, onOpen }: {
  state: ServiceRequestsState;
  comandas: Comanda[];
  onOpen: (comandaId: string) => void;
}) {
  const now = useNow(15000);
  const { requests, busy, act: run } = state;
  if (requests.length === 0) return null;
  const labelOf = (r: ServiceRequest) => {
    const c = comandas.find((x) => x.id === r.comanda_id);
    return c ? comandaLabel(c) : 'Mesa';
  };

  return (
    <section aria-label="Chamados dos clientes" className="rounded-xl border border-red-300 dark:border-red-500/50 bg-red-50/60 dark:bg-red-500/5">
      <h3 className="flex items-center gap-1.5 px-3 pt-2 text-xs font-bold uppercase tracking-wide text-red-700 dark:text-red-300">
        <BellRing size={14} /> Chamados ({requests.length})
      </h3>
      <ol className="divide-y divide-red-100 dark:divide-red-500/20">
        {requests.map((r, i) => {
          const Icon = REQUEST_ICON[r.kind];
          const waited = minutesSince(r.created_at, now);
          const tone = waitTone(waited, 2, 5);
          const isBusy = busy.has(r.id);
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2">
              <span className="w-5 text-xs font-black tabular-nums text-zinc-500">{i + 1}º</span>
              <button type="button" onClick={() => onOpen(r.comanda_id)} className="text-base font-extrabold text-zinc-900 dark:text-white hover:underline">{labelOf(r)}</button>
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${REQUEST_TONE[r.kind]} ${r.status === 'pending' ? 'animate-pulse' : ''}`}>
                <Icon size={11} /> {REQUEST_KIND_SHORT[r.kind]}
              </span>
              {r.status === 'in_progress' && <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">atendendo{r.started_by_name ? ` · ${r.started_by_name}` : ''}</span>}
              <span className={`text-[11px] font-bold tabular-nums ${tone.text}`} title={`Pedido às ${formatTime(r.created_at)}`}>{formatTime(r.created_at)} · {waited < 1 ? 'agora' : waitLabel(waited)}</span>
              <span className="ml-auto flex items-center gap-1.5">
                {r.status === 'pending' ? (
                  <button type="button" disabled={isBusy} onClick={() => void run(r.id, 'start')} className={`${act} bg-orange-600 text-white hover:bg-orange-700`} aria-label="Atender">
                    {isBusy ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />} <span className="hidden sm:inline">Atender</span>
                  </button>
                ) : (
                  <button type="button" disabled={isBusy} onClick={() => void run(r.id, 'complete')} className={`${act} bg-emerald-600 text-white hover:bg-emerald-700`} aria-label="Concluir">
                    {isBusy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} <span className="hidden sm:inline">Concluir</span>
                  </button>
                )}
                <button type="button" disabled={isBusy} onClick={() => void run(r.id, 'cancel')} className={`${act} border border-zinc-300 dark:border-zinc-600 text-zinc-600 dark:text-zinc-300`} aria-label="Cancelar chamado" title="Cancelar chamado"><X size={15} /></button>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
