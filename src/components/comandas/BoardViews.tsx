import { Clock, MapPin, Send, ShoppingBag, Smartphone, Store, User } from 'lucide-react';
import { formatCurrency, formatTime } from '../../lib/format';
import type { Comanda, OrderType, TableWithState } from '../../lib/types';
import { comandaLabel, computeBill } from '../../services/comandaService';
import type { ServiceRequest } from '../../lib/serviceRequests';
import { ORDER_TYPE_UI } from './constants';
import { RequestBadges } from './RequestControls';
import { formatCode } from '../../services/accountService';

const cardBase = 'rounded-xl p-4 text-left border-2 shadow-sm transition-all hover:shadow-md hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500';
const busyCard = 'border-orange-500 bg-orange-50 dark:bg-orange-900/20 dark:border-orange-600';
const awaitingCard = 'border-amber-400 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-600';

const draftCount = (c: Comanda | null | undefined) => (c?.comanda_items ?? []).filter((i) => i.prep_status === 'draft').length;

/** Grade de mesas: livres, ocupadas e aguardando fechamento. */
export function TablesGrid({ tables, requests, showCode, onSelect }: { tables: TableWithState[]; requests: Map<string, ServiceRequest[]>; showCode: boolean; onSelect: (table: TableWithState) => void }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
      {tables.map((t) => {
        const c = t.comanda;
        const awaiting = c?.status === 'awaiting_payment';
        const pending = draftCount(c);
        const fromQr = (c?.comanda_items ?? []).some((i) => i.prep_status === 'draft' && i.origin === 'qr');
        const calls = c ? requests.get(c.id) ?? [] : [];
        const pendingCall = calls.some((r) => r.status === 'pending');
        const tone = awaiting ? awaitingCard : c ? busyCard : 'border-zinc-200 bg-white dark:bg-zinc-900 dark:border-zinc-800';
        return (
          <button key={t.id} type="button" onClick={() => onSelect(t)} className={`${cardBase} ${tone} ${pendingCall ? 'ring-4 ring-red-500/70 animate-pulse' : calls.length > 0 ? 'ring-2 ring-sky-400' : ''}`}>
            <div className="flex items-center justify-between">
              <span className="text-lg font-bold text-zinc-900 dark:text-white">Mesa {t.number}</span>
              <span className={`w-2.5 h-2.5 rounded-full ${awaiting ? 'bg-amber-500' : c ? 'bg-orange-500' : 'bg-emerald-500'}`} />
            </div>
            <p className={`text-xs font-medium mt-1 ${awaiting ? 'text-amber-700 dark:text-amber-400' : c ? 'text-orange-700 dark:text-orange-400' : 'text-emerald-600'}`}>
              {awaiting ? 'Aguardando fechamento' : c ? 'Ocupada' : 'Livre'}
            </p>
            {calls.length > 0 && <div className="mt-2"><RequestBadges requests={calls} /></div>}
            {showCode && c?.access_code && <p className="mt-1.5 flex items-center gap-1 font-mono text-xs font-bold tracking-wider text-zinc-600 dark:text-zinc-300" title="Código da conta do cliente"><Smartphone size={11} /> {formatCode(c.access_code)}</p>}
            {c && (
              <div className="mt-2 pt-2 border-t border-zinc-200 dark:border-zinc-700 text-xs text-zinc-600 dark:text-zinc-400 space-y-0.5">
                <p className="flex items-center gap-1"><Clock size={11} /> {formatTime(c.opened_at)}</p>
                <p className="font-semibold text-zinc-900 dark:text-white">{formatCurrency(computeBill(c, c.comanda_items ?? []).total)}</p>
                {pending > 0 && (
                  <p className="flex items-center gap-1 font-bold text-amber-700 dark:text-amber-400">
                    {fromQr ? <Smartphone size={11} /> : <Send size={11} />} {pending} não enviado{pending > 1 ? 's' : ''}{fromQr ? ' (QR)' : ''}
                  </p>
                )}
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Vendas de balcão, viagem e delivery em aberto. */
export function OtherOrdersGrid({ orders, onSelect }: { orders: Comanda[]; onSelect: (comanda: Comanda) => void }) {
  if (orders.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 py-14 text-center text-sm text-zinc-500 dark:text-zinc-400">
        <ShoppingBag size={26} className="mx-auto mb-2 opacity-40" />
        Nenhuma venda de balcão, viagem ou delivery aberta.<br />Use os botões acima para começar.
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
      {orders.map((c) => {
        const type = (c.order_type ?? 'counter') as Exclude<OrderType, 'table'>;
        const Icon = ORDER_TYPE_UI[type]?.icon ?? Store;
        const awaiting = c.status === 'awaiting_payment';
        const pending = draftCount(c);
        return (
          <button key={c.id} type="button" onClick={() => onSelect(c)} className={`${cardBase} ${awaiting ? awaitingCard : busyCard}`}>
            <div className="flex items-center gap-2">
              <Icon size={18} className="text-orange-600 dark:text-orange-400" />
              <span className="text-lg font-bold text-zinc-900 dark:text-white">{comandaLabel(c)}</span>
              <span className="ml-auto text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1"><Clock size={11} /> {formatTime(c.opened_at)}</span>
            </div>
            {c.customer_name && <p className="mt-1 text-sm font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1"><User size={13} /> {c.customer_name}</p>}
            {c.delivery_address && <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 flex items-start gap-1"><MapPin size={12} className="mt-0.5 shrink-0" /> {c.delivery_address}</p>}
            <div className="mt-2 pt-2 border-t border-zinc-200 dark:border-zinc-700 flex items-center justify-between text-xs">
              <span className={awaiting ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-zinc-500 dark:text-zinc-400'}>{awaiting ? 'Aguardando pagamento' : 'Aberta'}</span>
              <span className="text-sm font-bold text-zinc-900 dark:text-white">{formatCurrency(computeBill(c, c.comanda_items ?? []).total)}</span>
            </div>
            {pending > 0 && <p className="mt-1 flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-400"><Send size={11} /> {pending} não enviado{pending > 1 ? 's' : ''}</p>}
          </button>
        );
      })}
    </div>
  );
}
