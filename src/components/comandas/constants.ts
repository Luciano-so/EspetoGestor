import { Bike, ShoppingBag, Store, type LucideIcon } from 'lucide-react';
import type { OrderType, PrepStatus } from '../../lib/types';

/** Cor da etiqueta de cada situação de preparo do item. */
export const PREP_STATUS_CHIP: Record<PrepStatus, string> = {
  draft: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  none: '',
  waiting_production: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  in_production: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400',
  waiting_kitchen: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-400',
  waiting_grill: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-400',
  ready: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  delivered: 'bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300',
  cancelled: 'bg-red-100 text-red-700 line-through dark:bg-red-500/15 dark:text-red-400',
};

/** Vendas sem mesa: ícone e nome de cada tipo. */
export const ORDER_TYPE_UI: Record<Exclude<OrderType, 'table'>, { icon: LucideIcon; label: string }> = {
  counter: { icon: Store, label: 'Balcão' },
  takeaway: { icon: ShoppingBag, label: 'Viagem' },
  delivery: { icon: Bike, label: 'Delivery' },
};

export const CATEGORY_PLURAL: Record<string, string> = { Espetinho: 'Espetinhos', Bebida: 'Bebidas', Suco: 'Sucos', Sobremesa: 'Sobremesas' };
export const CATEGORY_ORDER = ['Espetinho', 'Bebida', 'Suco', 'Sobremesa'];

/** Itens que já entraram em produção (o produto pode bloquear o cancelamento). */
export const STARTED_STATUSES = ['in_production', 'waiting_kitchen', 'waiting_grill', 'ready'];
