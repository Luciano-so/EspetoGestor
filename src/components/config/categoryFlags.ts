import type { CategoryFlags } from '../../services/configService';
import type { Product, ProductCategory } from '../../lib/types';

export const FLAGS: { key: keyof CategoryFlags; label: string; hint: string }[] = [
  { key: 'uses_price_variants', label: 'Faixas de preço', hint: 'Ex.: Avulso / Simples / Completo, Copo / Jarra' },
  { key: 'uses_sides', label: 'Acompanhamentos', hint: 'Usa pacotes de acompanhamentos' },
  { key: 'uses_option_group', label: 'Ponto da carne', hint: 'Usa grupo de opções' },
  { key: 'uses_item_options', label: 'Opções do item', hint: 'Ex.: sabor, marca' },
  { key: 'uses_grill', label: 'Churrasqueira', hint: 'Pode ir para a churrasqueira' },
  { key: 'uses_kitchen', label: 'Cozinha', hint: 'Pode ir para a cozinha' },
];

export const noFlags = (): CategoryFlags => Object.fromEntries(FLAGS.map((f) => [f.key, false])) as unknown as CategoryFlags;

export const flagsOf = (c: ProductCategory): CategoryFlags =>
  Object.fromEntries(FLAGS.map((f) => [f.key, !!c[f.key]])) as unknown as CategoryFlags;

/** Texto "faixas de preço, cozinha…" com o que a categoria permite. */
export function describeFlags(c: ProductCategory): string {
  return FLAGS.filter((f) => c[f.key]).map((f) => f.label.toLowerCase()).join(', ') || 'só o básico';
}

const flowsOf = (p: Product) => [p.prep_flow, ...(p.product_variants ?? []).map((v) => v.prep_flow)];

/** Nomes dos produtos que ainda usam o recurso (impede desligá-lo na categoria); null se ninguém usa. */
export function flagBlocker(products: Product[], key: keyof CategoryFlags): string | null {
  const uses = (pred: (p: Product) => boolean) => products.filter(pred);
  let list: Product[] = [];
  switch (key) {
    case 'uses_option_group': list = uses((p) => !!p.option_group_id); break;
    case 'uses_sides': list = uses((p) => !!p.template_id || (p.product_variants ?? []).some((v) => v.template_id)); break;
    case 'uses_grill': list = uses((p) => flowsOf(p).some((f) => f === 'grill' || f === 'grill_kitchen')); break;
    case 'uses_kitchen': list = uses((p) => flowsOf(p).some((f) => f === 'kitchen' || f === 'grill_kitchen')); break;
    default: return null;
  }
  if (!list.length) return null;
  return list.slice(0, 3).map((p) => p.name).join(', ') + (list.length > 3 ? '…' : '');
}