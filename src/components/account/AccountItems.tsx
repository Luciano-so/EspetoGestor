import { Gift, ShoppingBag, StickyNote } from 'lucide-react';
import { SidesSummary } from '../comandas/SidesPicker';
import { formatCurrency } from '../../lib/format';
import { computeBill } from '../../services/comandaService';
import type { Account } from '../../services/accountService';
import type { Comanda, ComandaItem } from '../../lib/types';

const qty = (n: number) => (Number.isInteger(Number(n)) ? String(n) : String(Number(n)).replace('.', ','));

/** Itens da conta (somente leitura) e os totais calculados com as mesmas regras do restaurante. */
export function AccountItems({ account }: { account: Account }) {
  const bill = computeBill(
    { ...account.comanda } as unknown as Comanda,
    account.items.map((i) => ({ ...i, total: i.total, prep_status: i.status })) as unknown as ComandaItem[],
  );
  return (
    <section className="rounded-2xl bg-white shadow-sm ring-1 ring-zinc-200">
      <h2 className="px-4 pt-4 pb-2 text-sm font-bold uppercase tracking-wide text-zinc-500">Sua conta</h2>
      {account.items.length === 0 ? (
        <p className="px-4 pb-6 pt-2 text-center text-sm text-zinc-500">Ainda não há itens lançados.</p>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {account.items.map((i) => (
            <li key={i.id} className="flex gap-3 px-4 py-3">
              <span className="mt-0.5 h-fit min-w-9 rounded-lg bg-orange-100 px-2 py-1 text-center text-sm font-extrabold tabular-nums text-orange-700">{qty(i.quantity)}×</span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold leading-snug text-zinc-900 break-words">{i.name}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {i.option && <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-xs font-semibold text-zinc-700">{i.option}</span>}
                  {i.takeaway && <span className="inline-flex items-center gap-1 rounded-md bg-violet-100 px-1.5 py-0.5 text-xs font-semibold text-violet-700"><ShoppingBag size={11} /> Para viagem</span>}
                  {i.courtesy && <span className="inline-flex items-center gap-1 rounded-md bg-fuchsia-100 px-1.5 py-0.5 text-xs font-semibold text-fuchsia-700"><Gift size={11} /> Cortesia</span>}
                </div>
                {i.description && <p className="mt-1 text-xs text-zinc-500">{i.description}</p>}
                {i.sides && i.sides.length > 0 && <div className="mt-1 text-sm"><SidesSummary sides={i.sides} compact /></div>}
                {i.notes && <p className="mt-1 flex items-start gap-1 text-xs font-medium text-amber-700"><StickyNote size={12} className="mt-0.5 shrink-0" /> {i.notes}</p>}
                <p className="mt-1 text-xs text-zinc-500">{formatCurrency(i.unit_price)} cada</p>
              </div>
              <span className="shrink-0 font-bold tabular-nums text-zinc-900">{formatCurrency(i.total)}</span>
            </li>
          ))}
        </ul>
      )}
      <dl className="space-y-1 border-t border-zinc-100 px-4 py-3 text-sm">
        <div className="flex justify-between text-zinc-600"><dt>Subtotal</dt><dd className="tabular-nums">{formatCurrency(bill.subtotal)}</dd></div>
        {bill.serviceFee > 0 && <div className="flex justify-between text-zinc-600"><dt>Serviço ({bill.serviceFeePercent}%)</dt><dd className="tabular-nums">{formatCurrency(bill.serviceFee)}</dd></div>}
        {bill.deliveryFee > 0 && <div className="flex justify-between text-zinc-600"><dt>Entrega</dt><dd className="tabular-nums">{formatCurrency(bill.deliveryFee)}</dd></div>}
        {bill.discount > 0 && <div className="flex justify-between text-emerald-700"><dt>Desconto</dt><dd className="tabular-nums">− {formatCurrency(bill.discount)}</dd></div>}
        <div className="flex justify-between pt-1 text-lg font-extrabold text-zinc-900"><dt>Total</dt><dd className="tabular-nums">{formatCurrency(bill.total)}</dd></div>
      </dl>
    </section>
  );
}
