import { useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input, Textarea } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { useAuth } from '../../context/AuthContext';
import type { Comanda, Customer, OrderType, TableWithState } from '../../lib/types';
import { openComanda } from '../../services/comandaService';
import { CustomerField } from './CustomerField';
import { ORDER_TYPE_UI } from './constants';

type SaleType = Exclude<OrderType, 'table'>;

/** Abre a comanda de uma mesa livre. */
export function OpenTableModal({ table, onClose, onOpened, onError }: {
  table: TableWithState;
  onClose: () => void;
  onOpened: (message: string, comanda: Comanda) => void;
  onError: (message: string) => void;
}) {
  const { user } = useAuth();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!user) return;
    setBusy(true);
    try {
      const opened = await openComanda({ tableId: table.id, customerName: customer?.name ?? name, customerId: customer?.id, customerPhone: customer?.phone, notes, userId: user.id });
      onOpened(`Comanda aberta na Mesa ${table.number}`, opened);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao abrir comanda');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Abrir comanda — Mesa ${table.number}`}>
      <div className="space-y-4">
        <CustomerField customer={customer} onCustomer={setCustomer} name={name} onName={setName} />
        <Textarea label="Observações (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => void submit()} disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />} Abrir comanda</Button>
        </div>
      </div>
    </Modal>
  );
}

/** Nova venda sem mesa: balcão, viagem ou delivery. */
export function NewSaleModal({ initialType, onClose, onOpened, onError }: {
  initialType: SaleType;
  onClose: () => void;
  onOpened: (comanda: Comanda) => void;
  onError: (message: string) => void;
}) {
  const { user } = useAuth();
  const [type, setType] = useState<SaleType>(initialType);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  function pickCustomer(c: Customer | null) {
    setCustomer(c);
    if (c?.phone) setPhone(c.phone);
    if (c?.address && !address) setAddress(c.address);
  }

  const missingDelivery = type === 'delivery' && (!address.trim() || !phone.trim());

  async function submit() {
    if (!user) return;
    if (type === 'delivery' && !address.trim()) return onError('Informe o endereço de entrega');
    setBusy(true);
    try {
      const c = await openComanda({
        orderType: type, customerName: customer?.name ?? name.trim(), customerId: customer?.id,
        customerPhone: phone || customer?.phone, deliveryAddress: address, notes, userId: user.id,
      });
      onOpened(c);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao abrir venda');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Nova venda">
      <div className="space-y-4">
        <div role="radiogroup" aria-label="Tipo de venda" className="grid grid-cols-3 gap-2">
          {(Object.keys(ORDER_TYPE_UI) as SaleType[]).map((t) => {
            const Icon = ORDER_TYPE_UI[t].icon;
            const active = type === t;
            return (
              <button key={t} type="button" role="radio" aria-checked={active} onClick={() => setType(t)}
                className={`flex flex-col items-center gap-1 rounded-xl border-2 py-3 text-sm font-semibold transition-colors ${active
                  ? 'border-orange-500 bg-orange-500/10 text-orange-600 dark:text-orange-400'
                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-orange-300'}`}>
                <Icon size={20} /> {ORDER_TYPE_UI[t].label}
              </button>
            );
          })}
        </div>
        <CustomerField customer={customer} onCustomer={pickCustomer} name={name} onName={setName} />
        {type !== 'counter' && (
          <Input label={type === 'delivery' ? 'Telefone *' : 'Telefone (opcional)'} value={phone} inputMode="tel" onChange={(e) => setPhone(e.target.value)} placeholder="(65) 99999-9999" />
        )}
        {type === 'delivery' && (
          <Textarea label="Endereço de entrega *" value={address} onChange={(e) => setAddress(e.target.value)} rows={2} placeholder="Rua, número, bairro, referência" />
        )}
        <Textarea label="Observações (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => void submit()} disabled={busy || missingDelivery}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Abrir venda
          </Button>
        </div>
      </div>
    </Modal>
  );
}
