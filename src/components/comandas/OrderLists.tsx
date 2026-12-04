import type { ReactNode } from 'react';
import { Percent, Plus, Printer } from 'lucide-react';
import { Button } from '../ui/Button';
import { formatCurrency, formatTime } from '../../lib/format';
import type { Comanda, ComandaItem, ComandaOrder } from '../../lib/types';
import type { Bill } from '../../services/comandaService';

const empty = 'py-10 px-6 text-center text-sm text-zinc-500 dark:text-zinc-400';
const sumOf = (list: ComandaItem[]) => list.reduce((acc, i) => acc + Number(i.total), 0);
const divider = 'divide-y divide-zinc-100 dark:divide-zinc-800';

type RenderRow = (item: ComandaItem) => ReactNode;

/** Itens ainda não enviados para a produção. */
export function NewOrderList({ drafts, isOpen, renderRow }: { drafts: ComandaItem[]; isOpen: boolean; renderRow: RenderRow }) {
  if (drafts.length === 0) {
    return (
      <div className={empty}>
        <Plus size={22} className="mx-auto mb-2 opacity-40" />
        {isOpen ? 'Toque nos produtos ao lado para montar um novo pedido.' : 'Comanda aguardando pagamento.'}
      </div>
    );
  }
  return <div className={divider}>{drafts.map((i) => <div key={i.id}>{renderRow(i)}</div>)}</div>;
}

function Pill({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{children}</span>;
}

/** Pedidos já enviados, agrupados por número, com o andamento de cada um. */
export function SentOrdersList({ orders, items, renderRow, onPrint }: {
  orders: ComandaOrder[];
  items: ComandaItem[];
  renderRow: RenderRow;
  onPrint: (orderId: string, number: number) => void;
}) {
  const sent = items.filter((i) => i.prep_status !== 'draft');
  if (sent.length === 0) return <p className={empty}>Nenhum pedido enviado ainda.</p>;
  const loose = sent.filter((i) => !orders.some((o) => o.id === i.order_id));

  return (
    <div className="space-y-3 p-3">
      {[...orders].sort((x, y) => y.number - x.number).map((o) => {
        const list = items.filter((i) => i.order_id === o.id);
        if (list.length === 0) return null;
        const active = list.filter((i) => i.prep_status !== 'cancelled');
        const delivered = active.filter((i) => i.prep_status === 'delivered' || i.prep_status === 'none').length;
        const ready = active.filter((i) => i.prep_status === 'ready').length;
        const doing = active.length - delivered - ready;
        return (
          <div key={o.id} className="rounded-xl border border-zinc-200 dark:border-zinc-700 overflow-hidden">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 bg-zinc-50 dark:bg-zinc-800/60">
              <span className="text-sm font-bold text-zinc-900 dark:text-white">Pedido #{o.number}</span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">{formatTime(o.sent_at)}{o.sent_by_name && <> · {o.sent_by_name}</>}</span>
              <span className="ml-auto text-sm font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">{formatCurrency(sumOf(list))}</span>
              <button type="button" onClick={() => onPrint(o.id, o.number)} title="Imprimir ticket de produção" aria-label={`Imprimir ticket do pedido ${o.number}`}
                className="p-1 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-orange-500 hover:bg-zinc-100 dark:hover:bg-zinc-700"><Printer size={15} /></button>
              <div className="basis-full flex flex-wrap gap-1">
                {doing > 0 && <Pill tone="bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400">{doing} em produção</Pill>}
                {ready > 0 && <Pill tone="bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">{ready} pronto{ready > 1 ? 's' : ''} p/ entregar</Pill>}
                {delivered > 0 && <Pill tone="bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300">{delivered} entregue{delivered > 1 ? 's' : ''}</Pill>}
              </div>
            </div>
            <div className={divider}>{list.map((i) => <div key={i.id}>{renderRow(i)}</div>)}</div>
          </div>
        );
      })}
      {loose.length > 0 && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 overflow-hidden">
          <div className="px-3 py-2 bg-zinc-50 dark:bg-zinc-800/60 text-sm font-bold text-zinc-700 dark:text-zinc-300">Outros itens</div>
          <div className={divider}>{loose.map((i) => <div key={i.id}>{renderRow(i)}</div>)}</div>
        </div>
      )}
    </div>
  );
}

/** Conta: consumo agrupado, taxas, desconto e atalhos (taxas e pré-conta). */
export function BillView({ comanda, items, bill, draftCount, onCharges, onPreBill }: {
  comanda: Comanda;
  items: ComandaItem[];
  bill: Bill;
  draftCount: number;
  onCharges: () => void;
  onPreBill: () => void;
}) {
  const lines = new Map<string, { name: string; qty: number; total: number; unit: number }>();
  for (const i of items.filter((x) => x.prep_status !== 'draft')) {
    const key = `${i.product_name}|${i.unit_price}`;
    const l = lines.get(key) ?? { name: i.product_name, qty: 0, total: 0, unit: Number(i.unit_price) };
    l.qty += Number(i.quantity);
    l.total += Number(i.total);
    lines.set(key, l);
  }
  if (lines.size === 0) return <p className={empty}>Nada consumido ainda.</p>;

  const row = 'flex justify-between text-zinc-600 dark:text-zinc-400';
  return (
    <div className={divider}>
      {[...lines.values()].map((l) => (
        <div key={l.name + l.unit} className="flex items-start gap-3 px-4 py-2 text-sm">
          <span className="w-8 shrink-0 text-right font-bold tabular-nums text-zinc-700 dark:text-zinc-300">{l.qty}×</span>
          <div className="flex-1 min-w-0">
            <p className="leading-snug text-zinc-900 dark:text-white">{l.name}</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">{formatCurrency(l.unit)} un.</p>
          </div>
          <span className="shrink-0 whitespace-nowrap text-right font-semibold tabular-nums text-zinc-900 dark:text-white">{formatCurrency(l.total)}</span>
        </div>
      ))}
      {draftCount > 0 && <p className="px-4 py-2 text-xs text-amber-700 dark:text-amber-400">+ {draftCount} item(ns) ainda não enviado(s), fora desta conta.</p>}
      <div className="px-4 py-3 space-y-1 text-sm bg-zinc-50/60 dark:bg-zinc-800/30">
        <div className={row}><span>Subtotal</span><span className="tabular-nums">{formatCurrency(bill.subtotal)}</span></div>
        {bill.serviceFeeEnabled && <div className={row}><span>Taxa de serviço ({bill.serviceFeePercent}%)</span><span className="tabular-nums">{formatCurrency(bill.serviceFee)}</span></div>}
        {bill.deliveryFee > 0 && <div className={row}><span>Taxa de entrega</span><span className="tabular-nums">{formatCurrency(bill.deliveryFee)}</span></div>}
        {bill.discount > 0 && (
          <div className="flex justify-between text-emerald-600"><span>Desconto{comanda.discount_reason ? ` (${comanda.discount_reason})` : ''}</span><span className="tabular-nums">− {formatCurrency(bill.discount)}</span></div>
        )}
        <div className="flex flex-wrap gap-2 pt-2">
          <Button size="sm" variant="outline" onClick={onCharges}><Percent size={14} /> Taxas e desconto</Button>
          <Button size="sm" variant="outline" onClick={onPreBill}><Printer size={14} /> Imprimir pré-conta</Button>
        </div>
      </div>
    </div>
  );
}
