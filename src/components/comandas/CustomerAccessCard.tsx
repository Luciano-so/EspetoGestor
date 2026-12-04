import { useEffect, useState } from 'react';
import { Check, Copy, QrCode, Share2, Smartphone } from 'lucide-react';
import QRCode from 'qrcode';
import { Button } from '../ui/Button';
import { REQUEST_KIND_LABELS, type ServiceRequest } from '../../lib/serviceRequests';
import { formatCode } from '../../services/accountService';
import type { Comanda } from '../../lib/types';
import type { RequestAction } from '../../services/requestService';
import { RequestActions } from './RequestControls';

/** Código e QR da conta do cliente, mais os chamados desta comanda. O garçom compartilha o código e atende pelo mesmo lugar. */
export function CustomerAccessCard({ enabled, comanda, requests, busy, onAct }: {
  enabled: boolean;
  comanda: Comanda;
  requests: ServiceRequest[];
  busy: Set<string>;
  onAct: (id: string, action: RequestAction) => void;
}) {
  const code = enabled ? comanda.access_code : null;
  const [showQr, setShowQr] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const url = code ? `${window.location.origin}/conta/${code}` : '';

  useEffect(() => {
    if (!showQr || !url) return;
    let alive = true;
    void QRCode.toDataURL(url, { margin: 1, width: 360 }).then((d) => { if (alive) setQr(d); });
    return () => { alive = false; };
  }, [showQr, url]);

  if (!code && requests.length === 0) {
    if (!enabled) return null;
    if (comanda.status === 'closed' || comanda.status === 'cancelled') return null;
    return (
      <p className="flex items-center gap-2 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs text-zinc-500 dark:text-zinc-400">
        <Smartphone size={14} className="shrink-0" /> Esta comanda ainda não tem código de acesso do cliente. Se acabou de atualizar o sistema, aplique a migrations <b>20261206900000</b> e <b>20261207000000</b> no banco.
      </p>
    );
  }

  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { /* sem permissão */ }
  }
  async function share() {
    try { await navigator.share({ title: 'Sua conta', text: `Acompanhe sua conta (código ${formatCode(code ?? '')})`, url }); } catch { /* cancelado */ }
  }

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-3 space-y-3">
      {code && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div>
            <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"><Smartphone size={12} /> Código da conta do cliente</p>
            <p className="select-all font-mono text-3xl font-black tracking-[0.3em] text-zinc-900 dark:text-white">{formatCode(code)}</p>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button size="md" variant="outline" onClick={() => void copy()}>{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copiado' : 'Copiar link'}</Button>
            {'share' in navigator && <Button size="md" variant="outline" onClick={() => void share()}><Share2 size={16} /> Enviar</Button>}
            <Button size="md" variant={showQr ? 'primary' : 'outline'} pressed={showQr} onClick={() => setShowQr(!showQr)}><QrCode size={16} /> QR Code</Button>
          </div>
        </div>
      )}
      {showQr && code && (
        <div className="flex flex-col items-center gap-1 rounded-lg bg-white p-3">
          {qr ? <img src={qr} alt={`QR Code da conta ${formatCode(code)}`} width={220} height={220} /> : <div className="h-[220px] w-[220px]" />}
          <p className="text-xs text-zinc-600">Aponte a câmera do celular para ver a conta</p>
        </div>
      )}
      {requests.length > 0 && (
        <ul className="space-y-2">
          {requests.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-3 py-2">
              <span className="text-sm font-bold text-red-700 dark:text-red-300">{REQUEST_KIND_LABELS[r.kind]}</span>
              <span className="text-xs text-zinc-600 dark:text-zinc-300">{r.status === 'pending' ? 'pendente' : `em atendimento${r.started_by_name ? ` · ${r.started_by_name}` : ''}`}</span>
              <div className="ml-auto"><RequestActions request={r} busy={busy.has(r.id)} onAct={onAct} /></div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
