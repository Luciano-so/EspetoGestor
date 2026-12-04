import type { ProductionItem } from '../../services/prepService';

/** Quanto ainda falta entregar do item. */
export const remainingOf = (i: ProductionItem): number => +(Number(i.quantity) - Number(i.delivered_quantity ?? 0)).toFixed(3);

export const tableLabel = (i: ProductionItem): string => i.comandas?.label ?? `Mesa ${i.comandas?.dining_tables?.number ?? '?'}`;

export interface DeliveryGroup {
  key: string;
  label: string;
  customer: string | null;
  /** table, counter, takeaway ou delivery. */
  orderType: string;
  items: ProductionItem[];
  /** Quando o item mais antigo ficou pronto. */
  readySince: string | null;
}

/** Agrupa os itens prontos por comanda; o grupo com o item esperando há mais tempo vem primeiro. */
export function groupByTable(queue: ProductionItem[]): DeliveryGroup[] {
  const map = new Map<string, DeliveryGroup>();
  for (const item of queue) {
    const key = item.comanda_id;
    const g = map.get(key) ?? { key, label: tableLabel(item), customer: item.comandas?.customer_name ?? null, orderType: item.comandas?.order_type ?? 'table', items: [], readySince: null };
    g.items.push(item);
    if (item.ready_at && (!g.readySince || item.ready_at < g.readySince)) g.readySince = item.ready_at;
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => (a.readySince ?? '').localeCompare(b.readySince ?? ''));
}
