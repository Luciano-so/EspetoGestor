import { useEffect, useState } from 'react';
import { BookOpen, Check, Copy, ExternalLink, Hash, LayoutGrid, QrCode, Smartphone } from 'lucide-react';
import QRCode from 'qrcode';
import { Button } from '../ui/Button';
import { Select } from '../ui/Input';
import { useSettings } from '../../context/SettingsContext';
import { supabase } from '../../lib/supabase';
import { SettingsCard } from './SettingsCard';

interface TableLink { id: string; number: number; qr_token: string }

/** Linha de um link: título, situação, endereço com copiar/abrir e QR Code sob demanda. */
function LinkRow({ title, description, url, enabled = true, hint, initialQr = false }: {
  title: string;
  description: string;
  url: string;
  enabled?: boolean;
  /** Quando o endereço é só um modelo (não abre sozinho). */
  hint?: string;
  /** Já mostra o QR Code aberto. */
  initialQr?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(initialQr);

  useEffect(() => {
    if (!showQr || qr) return;
    let alive = true;
    void QRCode.toDataURL(url, { margin: 1, width: 320 }).then((d) => { if (alive) setQr(d); });
    return () => { alive = false; };
  }, [showQr, qr, url]);

  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { /* sem permissão */ }
  }

  return (
    <div className="space-y-2 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold text-zinc-900 dark:text-white">{title}</p>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${enabled ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400' : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300'}`}>
          {enabled ? 'Disponível' : 'Desligado nas configurações'}
        </span>
      </div>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">{description}</p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg bg-zinc-100 dark:bg-zinc-800 px-3 py-2 text-xs sm:text-sm text-zinc-800 dark:text-zinc-200" title={url}>{url}</code>
        <Button variant="outline" size="sm" onClick={() => void copy()}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copiado' : 'Copiar'}</Button>
        {!hint && (
          <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-orange-600 px-3 text-sm font-medium text-white hover:bg-orange-700">
            <ExternalLink size={14} /> Abrir
          </a>
        )}
        <Button variant={showQr ? 'primary' : 'outline'} size="sm" pressed={showQr} onClick={() => setShowQr(!showQr)}><QrCode size={14} /> QR</Button>
      </div>
      {hint && <p className="text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>}
      {showQr && (
        <div className="inline-block rounded-lg bg-white p-2 ring-1 ring-zinc-200">
          {qr ? <img src={qr} alt={`QR Code: ${title}`} width={160} height={160} /> : <div className="h-[160px] w-[160px]" />}
        </div>
      )}
    </div>
  );
}

/** Todos os endereços do sistema que o cliente ou a equipe podem usar. */
export function LinksPanel() {
  const { settings } = useSettings();
  const origin = window.location.origin;
  const [tables, setTables] = useState<TableLink[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const current = tables.find((t) => t.id === selectedId) ?? tables[0];

  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data, error: err } = await supabase.from('dining_tables').select('id, number, qr_token').eq('active', true).order('number');
      if (!alive) return;
      if (err) setError('Não foi possível carregar as mesas.');
      else setTables((data ?? []) as TableLink[]);
    })();
    return () => { alive = false; };
  }, []);

  return (
    <div className="space-y-4">
      <SettingsCard title="Para o cliente (sem login)" icon={<Smartphone size={18} className="text-orange-500" />}>
        <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
          <LinkRow title="Cardápio online" description="Produtos ativos, preços e o que acompanha. Atualiza sozinho quando você altera os produtos. Ideal para o QR Code na entrada ou para enviar por WhatsApp."
            url={`${origin}/cardapio`} />
        </div>
      </SettingsCard>

      <SettingsCard title="QR de cada mesa (pedir e acompanhar a conta)" icon={<LayoutGrid size={18} className="text-orange-500" />}>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Cada mesa tem um QR fixo. Ao ler o QR, o cliente vê as abas {settings.qr_ordering.enabled ? '"Pedir"' : ''}{settings.qr_ordering.enabled && settings.customer_account.enabled ? ' e ' : ''}{settings.customer_account.enabled ? '"Minha conta" (com chamar garçom e pedir a conta)' : ''}{!settings.qr_ordering.enabled && !settings.customer_account.enabled ? '(nada liberado: ligue em Configurações > Clientes)' : ''}. Só funciona com a mesa aberta pelo garçom.
        </p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        {tables.length === 0 && !error ? (
          <p className="text-sm text-zinc-500">Nenhuma mesa cadastrada.</p>
        ) : (
          <div className="space-y-3">
            <div className="max-w-xs">
              <Select label="Mesa" value={current?.id ?? ''} onChange={(e) => setSelectedId(e.target.value)}>
                {tables.map((t) => <option key={t.id} value={t.id}>Mesa {t.number}</option>)}
              </Select>
            </div>
            {current && (
              <LinkRow key={current.id} title={`Mesa ${current.number}`} description="O cliente lê o QR, digita o código da comanda e faz pedidos e acompanha a conta."
                url={`${origin}/mesa/${current.qr_token}`} enabled={settings.qr_ordering.enabled || settings.customer_account.enabled} initialQr />
            )}
          </div>
        )}        <p className="text-xs text-zinc-500 dark:text-zinc-400">Para imprimir todos os QRs de uma vez, use "QR das mesas" na tela de Comandas.</p>
      </SettingsCard>

      <SettingsCard title="Para a equipe (com login)" icon={<BookOpen size={18} className="text-orange-500" />}>
        <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
          <LinkRow title="Sistema" description="Tela de entrada para quem trabalha no estabelecimento." url={`${origin}/`} />
          <LinkRow title="Comandas / Mesas" description="Abrir mesas, lançar pedidos e atender os chamados dos clientes." url={`${origin}/comandas`} />
          <LinkRow title="Churrasqueira" description="Painel da esteira da churrasqueira (bom para o tablet ou a TV)." url={`${origin}/churrasqueira`} />
          <LinkRow title="Cozinha" description="Painel da esteira da cozinha." url={`${origin}/cozinha`} />
          <LinkRow title="Entrega" description="Fila de itens prontos para levar às mesas." url={`${origin}/entrega`} />
        </div>
        <p className="flex items-start gap-1.5 text-xs text-zinc-500 dark:text-zinc-400"><Hash size={13} className="mt-0.5 shrink-0" /> Cada pessoa precisa entrar com o próprio usuário. Salve estes endereços como atalho na tela inicial do tablet ou do celular.</p>
      </SettingsCard>
    </div>
  );
}
