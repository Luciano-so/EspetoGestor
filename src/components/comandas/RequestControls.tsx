import { Bell, Check, Loader2, Play, Receipt, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { REQUEST_KIND_LABELS, REQUEST_STATUS_LABELS, type RequestKind, type ServiceRequest } from '../../lib/serviceRequests';
import type { RequestAction } from '../../services/requestService';

export const REQUEST_ICON = { waiter: Bell, bill: Receipt } as const;
export const REQUEST_TONE: Record<RequestKind, string> = {
  waiter: 'bg-red-600 text-white',
  bill: 'bg-amber-500 text-zinc-900',
};

/** Selos de chamado pendente de uma mesa (usados no cartão da mesa e na lista). */
export function RequestBadges({ requests }: { requests: ServiceRequest[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {requests.map((r) => {
        const Icon = REQUEST_ICON[r.kind];
        return (
          <span key={r.id} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${REQUEST_TONE[r.kind]} ${r.status === 'pending' ? 'animate-pulse' : 'opacity-80'}`}
            title={`${REQUEST_KIND_LABELS[r.kind]} · ${REQUEST_STATUS_LABELS[r.status]}`}>
            <Icon size={11} /> {r.kind === 'waiter' ? 'Garçom' : 'Conta'}{r.status === 'in_progress' ? ' · atendendo' : ''}
          </span>
        );
      })}
    </div>
  );
}

/** Ações do ciclo do chamado: pendente → em atendimento → concluído (ou cancelar). */
export function RequestActions({ request, busy, onAct, size = 'md' }: {
  request: ServiceRequest;
  busy: boolean;
  onAct: (id: string, action: RequestAction) => void;
  size?: 'md' | 'lg';
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {request.status === 'pending' ? (
        <Button size={size} disabled={busy} onClick={() => onAct(request.id, 'start')}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />} Atender
        </Button>
      ) : (
        <Button size={size} variant="success" disabled={busy} onClick={() => onAct(request.id, 'complete')}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Concluir
        </Button>
      )}
      <Button size={size} variant="outline" disabled={busy} onClick={() => onAct(request.id, 'cancel')} title="Cancelar este chamado" ariaLabel="Cancelar chamado">
        <X size={16} /> <span className="hidden sm:inline">Cancelar</span>
      </Button>
    </div>
  );
}
