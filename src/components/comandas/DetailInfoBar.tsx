import { Clock, Gift, MapPin, Pencil, Phone, Star, StickyNote, User } from 'lucide-react';
import { formatPhone } from '../customers/CustomerPicker';
import { useSettings } from '../../context/SettingsContext';
import { formatTime } from '../../lib/format';
import type { Comanda } from '../../lib/types';

const pill = 'flex items-center gap-1 rounded-full bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 text-zinc-600 dark:text-zinc-400';

/** Situação, hora, cliente (com selos), contato, endereço e observações da comanda. */
export function DetailInfoBar({ comanda, isOpen, onCustomer, onReward, onNotes }: {
  comanda: Comanda;
  isOpen: boolean;
  onCustomer: () => void;
  onReward: () => void;
  onNotes: () => void;
}) {
  const { settings } = useSettings();
  const loyalty = settings.loyalty;
  const stamps = comanda.customers?.loyalty_stamps ?? 0;

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className={`rounded-full px-2.5 py-1 font-semibold ${isOpen ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'}`}>
        {isOpen ? 'Aberta' : 'Aguardando pagamento'}
      </span>
      <span className={pill}><Clock size={12} /> {formatTime(comanda.opened_at)}</span>
      <button type="button" onClick={onCustomer} title="Vincular cliente cadastrado"
        className={`flex items-center gap-1 rounded-full px-2.5 py-1 ${comanda.customer_id ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-orange-600'}`}>
        <User size={12} /> {comanda.customer_name || 'Cliente'}
        {comanda.customers && loyalty.enabled && <span className="ml-1 flex items-center gap-0.5 font-semibold"><Star size={11} /> {stamps}/{loyalty.stamps_needed}</span>}
      </button>
      {comanda.customers && loyalty.enabled && stamps >= loyalty.stamps_needed && isOpen && (
        <button type="button" onClick={onReward} className="flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700">
          <Gift size={12} /> Resgatar brinde
        </button>
      )}
      {comanda.customer_phone && <span className={pill}><Phone size={12} /> {formatPhone(comanda.customer_phone)}</span>}
      {comanda.delivery_address && <span className={`${pill} max-w-full`}><MapPin size={12} className="shrink-0" /> <span className="break-words">{comanda.delivery_address}</span></span>}
      <button type="button" onClick={onNotes} title="Editar observações"
        className="flex items-center gap-1 rounded-full border border-dashed border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-zinc-500 dark:text-zinc-400 hover:text-orange-600 hover:border-orange-400 max-w-xs">
        {comanda.notes ? <StickyNote size={12} /> : <Pencil size={12} />}
        <span className="truncate">{comanda.notes || 'Adicionar observação'}</span>
      </button>
    </div>
  );
}
