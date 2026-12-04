import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { formatCurrency, formatDateTime } from '../../lib/format';
import type { StaffRow } from '../../services/reportService';

/** Quem atendeu cada mesa: por pessoa, quantas comandas abriu e vendeu, o valor e a lista detalhada. */
export function StaffView({ rows }: { rows: StaffRow[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const active = rows.filter((r) => r.comandas > 0 || r.orders > 0);
  if (active.length === 0) return <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-10">Nenhum atendimento no período selecionado.</p>;
  return (
    <ul className="space-y-2">
      {active.map((r) => {
        const open = openId === r.id;
        return (
          <li key={r.id} className="rounded-xl border border-zinc-200 dark:border-zinc-800">
            <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : r.id)} className="flex w-full items-center gap-3 px-3 py-3 text-left">
              {open ? <ChevronDown size={18} className="shrink-0" /> : <ChevronRight size={18} className="shrink-0" />}
              <span className="min-w-0 flex-1 truncate font-semibold text-zinc-900 dark:text-white">{r.name}</span>
              <span className="hidden sm:block text-xs text-zinc-500 dark:text-zinc-400">{r.comandas} {r.comandas === 1 ? 'comanda' : 'comandas'} · {r.orders} {r.orders === 1 ? 'pedido enviado' : 'pedidos enviados'}</span>
              <span className="shrink-0 font-extrabold tabular-nums text-zinc-900 dark:text-white">{formatCurrency(r.total)}</span>
            </button>
            <p className="sm:hidden px-10 pb-2 -mt-1 text-xs text-zinc-500 dark:text-zinc-400">{r.comandas} {r.comandas === 1 ? 'comanda' : 'comandas'} · {r.orders} {r.orders === 1 ? 'pedido enviado' : 'pedidos enviados'}</p>
            {open && (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800 border-t border-zinc-100 dark:border-zinc-800 text-sm">
                {r.list.length === 0 && <li className="px-4 py-3 text-xs text-zinc-500">Sem comandas vendidas no período.</li>}
                {r.list.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2">
                    <span className="font-semibold text-zinc-900 dark:text-white">{c.label}</span>
                    {c.customer && <span className="text-xs text-zinc-500 dark:text-zinc-400">{c.customer}</span>}
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">{formatDateTime(c.opened_at)}</span>
                    <span className="ml-auto font-medium tabular-nums">{formatCurrency(c.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
