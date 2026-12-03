import { useEffect, useState } from 'react';
import { Wifi, WifiOff } from 'lucide-react';

/** Relógio que atualiza a cada 15s — usado para o tempo de espera dos cards. */
export function useNow(intervalMs = 15000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function minutesSince(iso: string | null | undefined, now: number): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
}

export function waitLabel(min: number): string {
  if (min < 1) return 'agora';
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
}

/** Até `warn` min normal, até `late` atenção, acima disso atrasado. */
export function waitTone(min: number, warn = 10, late = 20): { text: string; card: string; late: boolean } {
  if (min >= late) return { text: 'text-red-600 dark:text-red-400', card: 'ring-2 ring-red-500/70', late: true };
  if (min >= warn) return { text: 'text-amber-600 dark:text-amber-400', card: 'ring-2 ring-amber-400/60', late: false };
  return { text: 'text-zinc-500 dark:text-zinc-400', card: '', late: false };
}

export function fmtQty(q: number): string {
  return Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
}

/** Nome do produto sem o sufixo da variação: "Espetinho Frango (Simples)" -> "Espetinho Frango". */
export function baseName(productName: string, variant?: string | null): string {
  if (variant && productName.endsWith(` (${variant})`)) return productName.slice(0, -(variant.length + 3));
  return productName;
}

/** Nome curto para os painéis: sem a variação e sem o prefixo "Espetinho". */
export function shortName(productName: string, variant?: string | null): string {
  return baseName(productName, variant).replace(/^espetinho\s+(de\s+)?/i, '');
}

export function LiveBadge({ live }: { live: boolean }) {
  return (
    <span className={`flex items-center gap-1.5 text-xs font-medium ${live ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-400'}`}
      title={live ? 'Recebendo atualizações em tempo real' : 'Reconectando… a lista também é atualizada a cada 20 segundos'}>
      {live ? <Wifi size={14} /> : <WifiOff size={14} />} {live ? 'Ao vivo' : 'Reconectando'}
    </span>
  );
}

export const STAGE_CHIP: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  in_progress: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400',
  done: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
};
