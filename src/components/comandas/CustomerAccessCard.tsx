import { useEffect, useState } from 'react';
import { Check, Copy, QrCode, Share2, Smartphone } from 'lucide-react';
import QRCode from 'qrcode';
import { REQUEST_KIND_LABELS, type ServiceRequest } from '../../lib/serviceRequests';
import { formatCode } from '../../services/accountService';
import type { Comanda } from '../../lib/types';
import type { RequestAction } from '../../services/requestService';
import { RequestActions } from './RequestControls';

/** Código e QR da conta do cliente, mais os chamados desta comanda. O garçom compartilha o código e atende pelo mesmo lugar. */
export function CustomerAccessCard({ enabled, tableToken, comanda, requests, busy, onAct }: {
  enabled: boolean;
  /** Código do QR da mesa; sem ele (balcão, viagem, delivery) o cliente não tem página e o código não é mostrado. */
  tableToken: string | null;
  comanda: Comanda;
  requests: ServiceRequest[];
  busy: Set<string>;
  onAct: (id: string, action: RequestAction) => void;
}) {
  const code = enabled && tableToken ? comanda.access_code : null;
  const [showQr, setShowQr] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const url = code && tableToken ? `${window.location.origin}/mesa/${tableToken}` : '';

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
    try { await navigator.share({ title: 'Sua conta', text: `Escaneie o QR da mesa e digite o código ${formatCode(code ?? '')}`, url }); } catch { /* cancelado */ }
  }

  const iconBtn = 'inline-flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-orange-600';
  return (
    <div className="space-y-1.5">
      {code && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 py-0.5 pl-2.5 pr-1 text-zinc-600 dark:text-zinc-300" title="Código da conta do cliente">
            <Smartphone size={12} /> Conta do cliente
            <span className="select-all font-mono text-sm font-bold tracking-widest text-zinc-900 dark:text-white">{formatCode(code)}</span>
            <button type="button" onClick={() => void copy()} className={iconBtn} title={copied ? 'Copiado' : 'Copiar link'} aria-label="Copiar link da conta">{copied ? <Check size={14} /> : <Copy size={14} />}</button>
            {'share' in navigator && <button type="button" onClick={() => void share()} className={iconBtn} title="Enviar" aria-label="Enviar link da conta"><Share2 size={14} /></button>}
            <button type="button" onClick={() => setShowQr(!showQr)} aria-pressed={showQr} className={`${iconBtn} ${showQr ? '!bg-orange-100 !text-orange-600 dark:!bg-orange-500/20' : ''}`} title="QR Code" aria-label="Mostrar QR Code"><QrCode size={14} /></button>
          </span>
        </div>
      )}
      {showQr && code && (
        <div className="inline-flex flex-col items-center gap-1 rounded-lg bg-white p-2 ring-1 ring-zinc-200">
          {qr ? <img src={qr} alt={`QR Code da conta ${formatCode(code)}`} width={160} height={160} /> : <div className="h-[160px] w-[160px]" />}
          <p className="text-[11px] text-zinc-600">Aponte a câmera e digite o código</p>
        </div>
      )}
      {requests.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-2.5 py-1.5">
          <span className="text-xs font-bold text-red-700 dark:text-red-300">{REQUEST_KIND_LABELS[r.kind]}</span>
          <span className="text-xs text-zinc-600 dark:text-zinc-300">{r.status === 'pending' ? 'pendente' : `em atendimento${r.started_by_name ? ` · ${r.started_by_name}` : ''}`}</span>
          <div className="ml-auto"><RequestActions request={r} busy={busy.has(r.id)} onAct={onAct} /></div>
        </div>
      ))}
    </div>
  );
}