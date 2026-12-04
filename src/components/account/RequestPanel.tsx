import { Bell, CheckCircle2, Loader2, Receipt, XCircle } from 'lucide-react';
import { formatTime } from '../../lib/format';
import { isActiveRequest, REQUEST_KIND_LABELS, type RequestKind } from '../../lib/serviceRequests';
import type { AccountRequest } from '../../services/accountService';

const META: Record<RequestKind, { icon: typeof Bell; tone: string; pendingText: string; progressText: string; doneText: string }> = {
  waiter: { icon: Bell, tone: 'bg-orange-600 hover:bg-orange-700', pendingText: 'Aguardando o garçom…', progressText: 'O garçom está a caminho', doneText: 'Atendido' },
  bill: { icon: Receipt, tone: 'bg-zinc-900 hover:bg-zinc-800', pendingText: 'Conta solicitada. Aguardando…', progressText: 'O garçom está trazendo a conta', doneText: 'Conta entregue' },
};

function KindBlock({ kind, requests, busyKind, onRequest, onCancel }: {
  kind: RequestKind;
  requests: AccountRequest[];
  busyKind: string | null;
  onRequest: (kind: RequestKind) => void;
  onCancel: (id: string) => void;
}) {
  const meta = META[kind];
  const Icon = meta.icon;
  const active = requests.find((r) => r.kind === kind && isActiveRequest(r));
  const last = requests.find((r) => r.kind === kind && !isActiveRequest(r));

  if (active) {
    const pending = active.status === 'pending';
    return (
      <div className="rounded-2xl border-2 border-orange-300 bg-orange-50 p-4">
        <p className="flex items-center gap-2 font-bold text-orange-900"><Icon size={20} /> {REQUEST_KIND_LABELS[kind]}</p>
        <p className="mt-1 flex items-center gap-2 text-sm text-orange-800">
          {pending && <Loader2 size={14} className="animate-spin" />} {pending ? meta.pendingText : meta.progressText}
          <span className="text-xs text-orange-700/80">· pedido às {formatTime(active.created_at)}</span>
        </p>
        {pending ? (
          <button type="button" disabled={busyKind === `cancel-${active.id}`} onClick={() => onCancel(active.id)}
            className="mt-3 h-12 w-full rounded-xl border-2 border-orange-300 bg-white text-base font-semibold text-orange-800 active:bg-orange-100 disabled:opacity-60">
            Cancelar solicitação
          </button>
        ) : (
          <p className="mt-2 text-xs text-orange-800">Já estão te atendendo. Para cancelar, fale com o garçom.</p>
        )}
      </div>
    );
  }

  return (
    <div>
      <button type="button" disabled={busyKind === kind} onClick={() => onRequest(kind)}
        className={`flex h-16 w-full items-center justify-center gap-3 rounded-2xl text-lg font-bold text-white shadow-sm active:scale-[0.99] disabled:opacity-60 ${meta.tone}`}>
        {busyKind === kind ? <Loader2 size={22} className="animate-spin" /> : <Icon size={22} />} {REQUEST_KIND_LABELS[kind]}
      </button>
      {last && (
        <p className={`mt-1.5 flex items-center justify-center gap-1 text-xs ${last.status === 'done' ? 'text-emerald-700' : 'text-zinc-500'}`}>
          {last.status === 'done' ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
          {last.status === 'done'
            ? `${meta.doneText} às ${formatTime(last.done_at)}`
            : `Cancelada às ${formatTime(last.cancelled_at)}${last.cancelled_by_role === 'staff' ? ' pelo restaurante' : ''}`}
        </p>
      )}
    </div>
  );
}

/** Botões "Chamar garçom" e "Solicitar conta", com o andamento de cada solicitação. */
export function RequestPanel({ requests, features, busyKind, onRequest, onCancel }: {
  requests: AccountRequest[];
  features?: { call_waiter: boolean; request_bill: boolean };
  busyKind: string | null;
  onRequest: (kind: RequestKind) => void;
  onCancel: (id: string) => void;
}) {
  return (
    <section aria-label="Atendimento" className="grid gap-3 sm:grid-cols-2">
      {(['waiter', 'bill'] as RequestKind[]).filter((k) => !features || (k === 'waiter' ? features.call_waiter : features.request_bill) || requests.some((r) => r.kind === k && isActiveRequest(r))).map((k) => (
        <KindBlock key={k} kind={k} requests={requests} busyKind={busyKind} onRequest={onRequest} onCancel={onCancel} />
      ))}
    </section>
  );
}
