import { Cake, Loader2, MapPin, MessageCircle, Pencil, Phone, StickyNote, Trash2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { formatPhone } from './CustomerPicker';
import { initials, whatsappUrl } from './customerUtils';
import { formatCurrency, formatDateTime } from '../../lib/format';
import type { Customer, LoyaltyTransaction } from '../../lib/types';
import type { getCustomerHistory } from '../../services/customerService';

type Hist = Awaited<ReturnType<typeof getCustomerHistory>>;

function InfoRow({ icon: Icon, children }: { icon: typeof Phone; children: React.ReactNode }) {
  return <p className="flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300"><Icon size={15} className="mt-0.5 shrink-0 text-zinc-400" /> <span className="min-w-0 break-words">{children}</span></p>;
}

/** Ficha do cliente: contato, selos e histórico de compras. */
export function CustomerDetailModal({ customer, hist, loyaltyOn, stampsNeeded, isAdmin, onEdit, onDeactivate, onClose }: {
  customer: Customer;
  hist: Hist | null;
  loyaltyOn: boolean;
  stampsNeeded: number;
  isAdmin: boolean;
  onEdit: () => void;
  onDeactivate: () => void;
  onClose: () => void;
}) {
  const wa = whatsappUrl(customer.phone);
  const ready = customer.loyalty_stamps >= stampsNeeded;
  const purchases = hist?.comandas.filter((c) => (Array.isArray(c.sales) ? c.sales[0] : c.sales)) ?? [];
  const spent = purchases.reduce((s, c) => s + Number((Array.isArray(c.sales) ? c.sales[0] : c.sales)?.total ?? 0), 0);

  return (
    <Modal open onClose={onClose} title={customer.name}>
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-orange-500/15 text-lg font-bold text-orange-700 dark:text-orange-300">{initials(customer.name)}</span>
          <div className="min-w-0 flex-1 space-y-1">
            {customer.phone && <InfoRow icon={Phone}>{formatPhone(customer.phone)}</InfoRow>}
            {customer.birthday && <InfoRow icon={Cake}>{new Date(customer.birthday + 'T12:00').toLocaleDateString('pt-BR')}</InfoRow>}
          </div>
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700">
              <MessageCircle size={16} /> WhatsApp
            </a>
          )}
        </div>
        {(customer.address || customer.notes) && (
          <div className="space-y-1.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 p-3">
            {customer.address && <InfoRow icon={MapPin}>{customer.address}</InfoRow>}
            {customer.notes && <InfoRow icon={StickyNote}><i>{customer.notes}</i></InfoRow>}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 p-2"><p className="text-lg font-extrabold tabular-nums">{hist ? purchases.length : '—'}</p><p className="text-[11px] text-zinc-500">Compras</p></div>
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 p-2"><p className="text-lg font-extrabold tabular-nums">{hist ? formatCurrency(spent) : '—'}</p><p className="text-[11px] text-zinc-500">Total gasto</p></div>
          {loyaltyOn && <div className={`rounded-xl border p-2 ${ready ? 'border-emerald-500 bg-emerald-500/10' : 'border-zinc-200 dark:border-zinc-700'}`}><p className="text-lg font-extrabold tabular-nums">{customer.loyalty_stamps}/{stampsNeeded}</p><p className="text-[11px] text-zinc-500">{ready ? 'Brinde disponível!' : 'Selos'}</p></div>}
        </div>

        {!hist ? (
          <div className="flex justify-center py-4"><Loader2 className="animate-spin text-zinc-500" /></div>
        ) : (
          <>
            <div>
              <p className="mb-1 text-sm font-semibold text-zinc-900 dark:text-white">Compras</p>
              {hist.comandas.length === 0 ? <p className="text-sm text-zinc-500">Nenhuma ainda.</p> : (
                <div className="thin-scroll max-h-44 divide-y divide-zinc-100 dark:divide-zinc-800 overflow-y-auto text-sm">
                  {hist.comandas.map((c) => {
                    const sale = Array.isArray(c.sales) ? c.sales[0] : c.sales;
                    return (
                      <div key={c.id} className="flex justify-between gap-2 py-1.5">
                        <span className="text-zinc-600 dark:text-zinc-300">{formatDateTime(c.opened_at)} · {c.label ?? 'Comanda'}</span>
                        <span className="font-semibold tabular-nums">{sale ? formatCurrency(sale.total) : c.status === 'cancelled' ? 'cancelada' : 'aberta'}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            {loyaltyOn && hist.loyalty.length > 0 && (
              <div>
                <p className="mb-1 text-sm font-semibold text-zinc-900 dark:text-white">Selos</p>
                <div className="thin-scroll max-h-36 divide-y divide-zinc-100 dark:divide-zinc-800 overflow-y-auto text-sm">
                  {hist.loyalty.map((t: LoyaltyTransaction) => (
                    <div key={t.id} className="flex justify-between gap-2 py-1.5">
                      <span className="text-zinc-600 dark:text-zinc-300">{formatDateTime(t.created_at)} · {t.reason}</span>
                      <span className={`font-semibold tabular-nums ${t.stamps < 0 ? 'text-red-500' : 'text-emerald-600'}`}>{t.stamps > 0 ? '+' : ''}{t.stamps}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        <div className="flex justify-between gap-2">
          {isAdmin ? <Button variant="danger-ghost" onClick={onDeactivate}><Trash2 size={15} /> Desativar</Button> : <span />}
          <Button onClick={onEdit}><Pencil size={15} /> Editar</Button>
        </div>
      </div>
    </Modal>
  );
}