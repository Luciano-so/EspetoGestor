import { Cake, MessageCircle, Phone } from 'lucide-react';
import { formatPhone } from './CustomerPicker';
import { birthdayShort, initials, isBirthdayMonth, whatsappUrl } from './customerUtils';
import type { Customer } from '../../lib/types';

/** Cartão de um cliente: iniciais, contato, WhatsApp e progresso dos selos. */
export function CustomerCard({ customer, loyaltyOn, stampsNeeded, onOpen }: {
  customer: Customer;
  loyaltyOn: boolean;
  stampsNeeded: number;
  onOpen: (c: Customer) => void;
}) {
  const wa = whatsappUrl(customer.phone);
  const ready = loyaltyOn && customer.loyalty_stamps >= stampsNeeded;
  const pct = Math.min(100, (customer.loyalty_stamps / Math.max(1, stampsNeeded)) * 100);
  return (
    <div className="relative rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 transition-colors hover:border-orange-400">
      <button type="button" onClick={() => onOpen(customer)} className="flex w-full items-center gap-3 p-4 text-left" aria-label={`Abrir ${customer.name}`}>
        <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-base font-bold ${ready ? 'bg-emerald-600 text-white' : 'bg-orange-500/15 text-orange-700 dark:text-orange-300'}`}>{initials(customer.name)}</span>
        <span className="min-w-0 flex-1 pr-10">
          <span className="block truncate font-semibold text-zinc-900 dark:text-white">{customer.name}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {customer.phone ? <span className="flex items-center gap-1"><Phone size={11} /> {formatPhone(customer.phone)}</span> : <span>Sem telefone</span>}
            {isBirthdayMonth(customer) && <span className="flex items-center gap-1 font-semibold text-fuchsia-600 dark:text-fuchsia-400"><Cake size={11} /> {birthdayShort(customer)}</span>}
          </span>
        </span>
      </button>
      {wa && (
        <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`Chamar ${customer.name} no WhatsApp`} title="WhatsApp"
          className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/10">
          <MessageCircle size={18} />
        </a>
      )}
      {loyaltyOn && (
        <div className="px-4 pb-4">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className={ready ? 'font-bold text-emerald-600' : 'text-zinc-500 dark:text-zinc-400'}>{ready ? 'Brinde disponível' : 'Selos'}</span>
            <span className="font-semibold tabular-nums text-zinc-700 dark:text-zinc-200">{customer.loyalty_stamps}/{stampsNeeded}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800" role="progressbar" aria-valuenow={customer.loyalty_stamps} aria-valuemax={stampsNeeded}>
            <div className={`h-full rounded-full ${ready ? 'bg-emerald-500' : 'bg-orange-500'}`} style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}