import { useState } from 'react';
import { Search, Star, User, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { CustomerPicker, formatPhone } from '../customers/CustomerPicker';
import { useSettings } from '../../context/SettingsContext';
import type { Customer } from '../../lib/types';

/** Cliente da comanda: cadastrado (com fidelidade) ou só um nome digitado. */
export function CustomerField({ customer, onCustomer, name, onName }: {
  customer: Customer | null;
  onCustomer: (customer: Customer | null) => void;
  name: string;
  onName: (name: string) => void;
}) {
  const { settings } = useSettings();
  const [picking, setPicking] = useState(false);

  return (
    <>
      {customer ? (
        <div className="flex items-center gap-3 rounded-xl border border-orange-300 dark:border-orange-500/40 bg-orange-50 dark:bg-orange-500/10 px-3 py-2.5">
          <User size={18} className="text-orange-600" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-zinc-900 dark:text-white">{customer.name}</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {customer.phone && <>{formatPhone(customer.phone)} · </>}
              <Star size={11} className="inline" /> {customer.loyalty_stamps} selo(s)
            </p>
          </div>
          <button type="button" onClick={() => onCustomer(null)} className="p-1 text-zinc-500 dark:text-zinc-400 hover:text-red-500" aria-label="Tirar cliente"><X size={16} /></button>
        </div>
      ) : (
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Input label="Nome do cliente (opcional)" value={name} onChange={(e) => onName(e.target.value)} placeholder="Ex.: João" />
          </div>
          <Button variant="outline" onClick={() => setPicking(true)}><Search size={16} /> Cadastro</Button>
        </div>
      )}

      <Modal open={picking} onClose={() => setPicking(false)} title="Cliente">
        <CustomerPicker
          selectedId={customer?.id}
          stampsNeeded={settings.loyalty.enabled ? settings.loyalty.stamps_needed : undefined}
          onSelect={(c) => { onCustomer(c); setPicking(false); }} />
      </Modal>
    </>
  );
}
