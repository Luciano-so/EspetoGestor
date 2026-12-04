import { useState } from 'react';
import { LayoutGrid, Loader2, Plus, Printer, QrCode, ShoppingBag } from 'lucide-react';
import { Button } from '../ui/Button';
import { getAutoPrintTicket, setAutoPrintTicket } from '../../lib/print';
import type { OrderType } from '../../lib/types';
import { ORDER_TYPE_UI } from './constants';

export type BoardTab = 'tables' | 'others';

/** Abas Mesas / Outras vendas, atalhos de nova venda e ações de administração. */
export function BoardToolbar({ tab, onTab, tablesBusy, othersCount, isAdmin, addingTable, onNewSale, onQrSheet, onAddTable }: {
  tab: BoardTab;
  onTab: (tab: BoardTab) => void;
  tablesBusy: number;
  othersCount: number;
  isAdmin: boolean;
  addingTable: boolean;
  onNewSale: (type: Exclude<OrderType, 'table'>) => void;
  onQrSheet: () => void;
  onAddTable: () => void;
}) {
  const [autoTicket, setAutoTicket] = useState(getAutoPrintTicket());
  const tabs = [
    { key: 'tables' as const, label: 'Mesas', icon: LayoutGrid, count: tablesBusy },
    { key: 'others' as const, label: 'Balcão · Viagem · Delivery', icon: ShoppingBag, count: othersCount },
  ];

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" className="flex rounded-xl bg-zinc-100 dark:bg-zinc-800 p-1">
          {tabs.map(({ key, label, icon: Icon, count }) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => onTab(key)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${tab === key
                ? 'bg-white dark:bg-zinc-700 text-orange-600 dark:text-orange-400 shadow-sm'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'}`}>
              <Icon size={15} />
              <span className={key === 'others' ? 'hidden sm:inline' : ''}>{label}</span>
              {key === 'others' && <span className="sm:hidden">Outras</span>}
              {count > 0 && <span className="rounded-full bg-orange-600 px-1.5 text-[11px] text-white">{count}</span>}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {(Object.keys(ORDER_TYPE_UI) as (keyof typeof ORDER_TYPE_UI)[]).map((t) => {
            const Icon = ORDER_TYPE_UI[t].icon;
            return <Button key={t} variant="outline" size="sm" onClick={() => onNewSale(t)}><Icon size={15} /> {ORDER_TYPE_UI[t].label}</Button>;
          })}
          {isAdmin && tab === 'tables' && (
            <>
              <Button variant="outline" size="sm" onClick={onQrSheet}><QrCode size={15} /> QR das mesas</Button>
              <Button size="sm" onClick={onAddTable} disabled={addingTable}>
                {addingTable ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Mesa
              </Button>
            </>
          )}
        </div>
      </div>

      <label className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 select-none">
        <input type="checkbox" checked={autoTicket} onChange={(e) => { setAutoTicket(e.target.checked); setAutoPrintTicket(e.target.checked); }}
          className="rounded border-zinc-300 text-orange-600 focus:ring-orange-500" />
        <Printer size={13} /> Imprimir ticket de produção ao enviar pedido (neste aparelho)
      </label>
    </>
  );
}
