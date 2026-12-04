import { BellRing, Clock } from 'lucide-react';
import { SoundToggle } from '../ui/SoundToggle';
import { formatTime } from '../../lib/format';
import { REQUEST_KIND_LABELS, REQUEST_STATUS_LABELS, type ServiceRequest } from '../../lib/serviceRequests';
import type { Comanda } from '../../lib/types';
import { comandaLabel } from '../../services/comandaService';
import { minutesSince, useNow, waitLabel, waitTone } from '../production/shared';
import { REQUEST_ICON, REQUEST_TONE, RequestActions } from './RequestControls';
import type { ServiceRequestsState } from './useServiceRequests';

/** Fila de chamados dos clientes na tela de comandas: do mais antigo para o mais novo. */
export function RequestsQueue({ state, comandas, onOpen }: {
  state: ServiceRequestsState;
  comandas: Comanda[];
  onOpen: (comandaId: string) => void;
}) {
  const now = useNow(15000);
  const { requests, busy, act } = state;
  const labelOf = (r: ServiceRequest) => {
    const c = comandas.find((x) => x.id === r.comanda_id);
    return c ? comandaLabel(c) : 'Mesa';
  };

  return (
    <section aria-label="Chamados dos clientes" className={`rounded-2xl border-2 ${requests.length > 0 ? 'border-red-400 dark:border-red-500/60 bg-red-50/60 dark:bg-red-500/5' : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900'}`}>
      <header className="flex flex-wrap items-center gap-2 px-3 py-2.5">
        <h3 className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-white">
          <BellRing size={18} className={requests.length > 0 ? 'text-red-600' : 'text-zinc-400'} /> Chamados dos clientes
          <span className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${requests.length > 0 ? 'bg-red-600 text-white' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'}`}>{requests.length}</span>
        </h3>
        {requests.length === 0 && <span className="text-xs text-zinc-500 dark:text-zinc-400">Nenhum chamado no momento</span>}
        <div className="ml-auto"><SoundToggle testKind="call" /></div>
      </header>
      {requests.length > 0 && (
        <ol className="divide-y divide-red-100 dark:divide-red-500/20 border-t border-red-100 dark:border-red-500/20">
          {requests.map((r, i) => {
            const Icon = REQUEST_ICON[r.kind];
            const waited = minutesSince(r.created_at, now);
            const tone = waitTone(waited, 2, 5);
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                <span className="w-7 shrink-0 text-center text-sm font-black tabular-nums text-zinc-500 dark:text-zinc-400">{i + 1}º</span>
                <button type="button" onClick={() => onOpen(r.comanda_id)} className="text-left text-lg font-extrabold text-zinc-900 dark:text-white hover:underline" title="Abrir a comanda">{labelOf(r)}</button>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${REQUEST_TONE[r.kind]} ${r.status === 'pending' ? 'animate-pulse' : ''}`}><Icon size={13} /> {REQUEST_KIND_LABELS[r.kind]}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.status === 'pending' ? 'bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200' : 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200'}`}>
                  {REQUEST_STATUS_LABELS[r.status]}{r.status === 'in_progress' && r.started_by_name ? ` · ${r.started_by_name}` : ''}
                </span>
                <span className={`flex items-center gap-1 text-xs font-bold tabular-nums ${tone.text}`} title={`Pedido às ${formatTime(r.created_at)}`}>
                  <Clock size={12} /> {formatTime(r.created_at)} · {waited < 1 ? 'agora' : waitLabel(waited)}
                </span>
                <div className="ml-auto"><RequestActions request={r} busy={busy.has(r.id)} onAct={(id, a) => void act(id, a)} size="lg" /></div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
