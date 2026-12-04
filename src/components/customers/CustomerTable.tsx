import { ArrowDown, ArrowUp, ChevronsUpDown, MessageCircle, Pencil } from 'lucide-react';
import { formatPhone } from './CustomerPicker';
import { birthdayShort, initials, whatsappUrl } from './customerUtils';
import type { Customer } from '../../lib/types';
import type { CustomerSortKey } from '../../services/customerService';

export interface CustomerSort { key: CustomerSortKey; ascending: boolean }

function SortHeader({ label, sortKey, sort, onSort, className = '' }: {
  label: string; sortKey?: CustomerSortKey; sort: CustomerSort; onSort: (key: CustomerSortKey) => void; className?: string;
}) {
  if (!sortKey) return <th scope="col" className={`px-3 py-2.5 font-semibold ${className}`}>{label}</th>;
  const active = sort.key === sortKey;
  const Icon = !active ? ChevronsUpDown : sort.ascending ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={active ? (sort.ascending ? 'ascending' : 'descending') : 'none'} className={`px-3 py-2.5 font-semibold ${className}`}>
      <button type="button" onClick={() => onSort(sortKey)} className="inline-flex items-center gap-1 hover:text-orange-600">
        {label} <Icon size={13} className={active ? 'text-orange-600' : 'text-zinc-400'} />
      </button>
    </th>
  );
}

/** Grade de clientes (computador e tablet): colunas ordenáveis e ações na própria linha. */
export function CustomerTable({ rows, sort, onSort, loyaltyOn, stampsNeeded, onOpen, onEdit }: {
  rows: Customer[];
  sort: CustomerSort;
  onSort: (key: CustomerSortKey) => void;
  loyaltyOn: boolean;
  stampsNeeded: number;
  onOpen: (c: Customer) => void;
  onEdit: (c: Customer) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/50 text-left text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          <tr>
            <SortHeader label="Cliente" sortKey="name" sort={sort} onSort={onSort} />
            <SortHeader label="Telefone" sort={sort} onSort={onSort} />
            <SortHeader label="Aniversário" sort={sort} onSort={onSort} className="hidden lg:table-cell" />
            {loyaltyOn && <SortHeader label="Selos" sortKey="loyalty_stamps" sort={sort} onSort={onSort} className="w-44" />}
            <SortHeader label="Cadastro" sortKey="created_at" sort={sort} onSort={onSort} className="hidden xl:table-cell" />
            <th scope="col" className="w-24 px-3 py-2.5"><span className="sr-only">Ações</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {rows.map((c) => {
            const wa = whatsappUrl(c.phone);
            const ready = loyaltyOn && c.loyalty_stamps >= stampsNeeded;
            const pct = Math.min(100, (c.loyalty_stamps / Math.max(1, stampsNeeded)) * 100);
            return (
              <tr key={c.id} className="hover:bg-orange-50/50 dark:hover:bg-zinc-800/40">
                <td className="px-3 py-2">
                  <button type="button" onClick={() => onOpen(c)} className="flex w-full items-center gap-3 text-left">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${ready ? 'bg-emerald-600 text-white' : 'bg-orange-500/15 text-orange-700 dark:text-orange-300'}`}>{initials(c.name)}</span>
                    <span className="min-w-0 truncate font-semibold text-zinc-900 dark:text-white">{c.name}</span>
                  </button>
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-zinc-600 dark:text-zinc-300">{c.phone ? formatPhone(c.phone) : '—'}</td>
                <td className="hidden whitespace-nowrap px-3 py-2 text-zinc-600 dark:text-zinc-300 lg:table-cell">{c.birthday ? birthdayShort(c) : '—'}</td>
                {loyaltyOn && (
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"><div className={`h-full rounded-full ${ready ? 'bg-emerald-500' : 'bg-orange-500'}`} style={{ width: `${pct}%` }} /></div>
                      <span className={`w-12 text-right text-xs font-semibold tabular-nums ${ready ? 'text-emerald-600' : 'text-zinc-600 dark:text-zinc-300'}`}>{c.loyalty_stamps}/{stampsNeeded}</span>
                    </div>
                  </td>
                )}
                <td className="hidden whitespace-nowrap px-3 py-2 text-zinc-500 dark:text-zinc-400 xl:table-cell">{new Date(c.created_at).toLocaleDateString('pt-BR')}</td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1">
                    {wa && <a href={wa} target="_blank" rel="noopener noreferrer" title="WhatsApp" aria-label={`WhatsApp de ${c.name}`} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"><MessageCircle size={17} /></a>}
                    <button type="button" onClick={() => onEdit(c)} title="Editar" aria-label={`Editar ${c.name}`} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-orange-600"><Pencil size={16} /></button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}