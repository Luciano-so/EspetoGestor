import type { ItemSide, Product, ProductSide } from './types';

/** Valor adicional (por unidade) das trocas e extras escolhidos. */
export function sidesExtraPrice(sides: ItemSide[] | null | undefined): number {
  return (sides ?? []).reduce((s, x) => s + (x.action === 'swap' || x.action === 'extra' ? Number(x.price) || 0 : 0), 0);
}

/** Se o acompanhamento pode ser escolhido agora (ativo e com estoque, quando controlado). */
export function sideAvailable(side: ProductSide, products: Product[], quantity = 1): boolean {
  if (!side.available) return false;
  if (!side.stock_product_id) return true;
  const sp = products.find((p) => p.id === side.stock_product_id);
  if (!sp || !sp.active || sp.deleted_at) return false;
  return !sp.track_stock || Number(sp.current_stock) >= quantity;
}

/** Composição final (o que vai no prato), na ordem. */
export function sidesFinal(sides: ItemSide[] | null | undefined): string[] {
  return (sides ?? []).filter((s) => s.action !== 'remove').map((s) => s.name);
}

/** Só as mudanças em relação ao padrão, em texto curto (para listas e tickets). */
export function sidesChanges(sides: ItemSide[] | null | undefined): string[] {
  return (sides ?? []).flatMap((s) => {
    if (s.action === 'swap') return [`${s.from} → ${s.name}`];
    if (s.action === 'remove') return [`SEM ${s.name}`];
    if (s.action === 'extra') return [`+ ${s.name}`];
    return [];
  });
}

export function hasSideChanges(sides: ItemSide[] | null | undefined): boolean {
  return (sides ?? []).some((s) => s.action !== 'keep');
}

/** Texto de uma linha: "Mandioca, Vinagrete (no lugar de Salada), sem Molho, + Arroz". */
export function sidesText(sides: ItemSide[] | null | undefined): string {
  return (sides ?? []).map((s) => {
    if (s.action === 'swap') return `${s.name} (no lugar de ${s.from})`;
    if (s.action === 'remove') return `sem ${s.name}`;
    if (s.action === 'extra') return `+ ${s.name}`;
    return s.name;
  }).join(', ');
}
