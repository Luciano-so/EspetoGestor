import { supabase } from '../lib/supabase';
import { listOptionGroups, listTemplates } from './configService';
import type { OptionGroup, Product, ProductCategory, ProductOption, ProductSide, ProductVariant, Side, VariationTemplate, StockMovement, StockMovementType } from '../lib/types';

export async function listProducts(includeInactive = true): Promise<Product[]> {
  let query = supabase
    .from('products')
    .select('*, product_categories(name)')
    .order('name', { ascending: true });
  if (!includeInactive) query = query.eq('active', true);
  const { data, error } = await query;
  if (error) throw new Error('Erro ao carregar produtos: ' + error.message);
  const products = (data ?? []) as Product[];

  // Opções, variações, variações compartilhadas (acompanhamentos) e grupos (ponto) são carregados à parte.
  const [optRes, varRes, templates, groups, catRes] = await Promise.all([
    supabase.from('product_options').select('id, product_id, label, sort_order').order('sort_order'),
    supabase.from('product_variants').select('id, product_id, name, price, sort_order, prep_flow, template_id, description, prep_minutes_grill, prep_minutes_kitchen').order('sort_order'),
    listTemplates(false).catch(() => [] as VariationTemplate[]),
    listOptionGroups(false).catch(() => [] as OptionGroup[]),
    supabase.from('sides').select('*'),
  ]);
  if (optRes.error) console.warn('Opções de produto indisponíveis:', optRes.error.message);
  if (varRes.error) console.warn('Variações de produto indisponíveis:', varRes.error.message);
  const catalog = new Map(((catRes.data ?? []) as Side[]).map((c) => [c.id, c]));
  const templateBy = new Map(templates.map((t) => [t.id, t]));
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const optionsBy = groupBy((optRes.data ?? []) as ProductOption[]);
  const variantsBy = groupBy(((varRes.data ?? []) as ProductVariant[]).map((v) => ({ ...v, price: Number(v.price) })));

  // Acompanhamentos do produto = os da variação compartilhada vinculada (com nome/disponibilidade/estoque do catálogo)
  const sidesOf = (productId: string, templateId: string | null | undefined, variantName: string | null): ProductSide[] => {
    const t = templateId ? templateBy.get(templateId) : undefined;
    if (!t) return [];
    return t.sides.flatMap((ts) => {
      const c = catalog.get(ts.side_id);
      if (!c || !c.active) return [];
      return [{
        id: `${t.id}:${ts.side_id}:${variantName ?? ''}`, product_id: productId, side_id: ts.side_id, name: c.name,
        is_default: ts.is_default, can_remove: ts.can_remove, can_swap: ts.can_swap, as_substitute: ts.as_substitute, as_extra: ts.as_extra,
        swap_price: ts.swap_price, extra_price: ts.extra_price, stock_product_id: c.stock_product_id, available: c.available,
        variant_name: variantName, sort_order: ts.sort_order,
      }];
    });
  };

  return products.map((p) => {
    const variants = variantsBy.get(p.id) ?? [];
    const usedTemplates = variants.length > 0 ? variants.map((v) => v.template_id) : [p.template_id];
    const group = p.option_group_id ? groupById.get(p.option_group_id) : undefined;
    return {
      ...p,
      product_options: group
        ? group.items.map((label, i) => ({ id: `${group.id}:${i}`, product_id: p.id, label, sort_order: i }))
        : optionsBy.get(p.id) ?? [],
      option_required: group ? group.required : undefined,
      option_default: group?.default_option ?? null,
      option_group_name: group?.name ?? null,
      product_variants: variants,
      product_sides: variants.length > 0
        ? variants.flatMap((v) => sidesOf(p.id, v.template_id, v.name))
        : sidesOf(p.id, p.template_id, null),
      allow_extra_sides: usedTemplates.some((id) => !!id && !!templateBy.get(id)?.allow_extra),
    };
  });
}

function groupBy<T extends { product_id: string }>(rows: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const r of rows) {
    const list = map.get(r.product_id) ?? [];
    list.push(r);
    map.set(r.product_id, list);
  }
  return map;
}

export async function listCategories(): Promise<ProductCategory[]> {
  const { data, error } = await supabase
    .from('product_categories')
    .select('*')
    .order('name');
  if (error) throw new Error('Erro ao carregar categorias: ' + error.message);
  return data ?? [];
}

export async function createCategory(name: string): Promise<ProductCategory> {
  const { data, error } = await supabase
    .from('product_categories')
    .insert({ name })
    .select()
    .single();
  if (error) {
    if (error.message.includes('duplicate')) throw new Error('Já existe uma categoria com este nome');
    throw new Error('Erro ao criar categoria: ' + error.message);
  }
  return data;
}

export async function createProduct(input: {
  name: string;
  category_id: string | null;
  unit: string;
  sale_price: number;
  cost_price: number | null;
  current_stock: number;
  min_stock: number;
  track_stock: boolean;
  active: boolean;
  sellable: boolean;
  show_on_menu: boolean;
  lock_after_production: boolean;
  prep_sector: string;
  prep_flow: string;
  description: string | null;
  prep_minutes_grill?: number | null;
  prep_minutes_kitchen?: number | null;
}): Promise<Product> {
  const { data, error } = await supabase.from('products').insert(input).select().single();
  if (error) throw new Error('Erro ao cadastrar produto: ' + error.message);
  return data;
}

export async function updateProduct(id: string, updates: Partial<Product>): Promise<void> {
  const { error } = await supabase.from('products').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error('Erro ao atualizar produto: ' + error.message);
}

export async function setProductOptions(productId: string, labels: string[]): Promise<void> {
  const clean = Array.from(new Set(labels.map((l) => l.trim()).filter(Boolean)));
  const { error } = await supabase.rpc('replace_children', {
    p_table: 'product_options', p_key: 'product_id', p_parent: productId,
    p_rows: clean.map((label, i) => ({ label, sort_order: i })),
  });
  if (error) throw new Error('Erro ao salvar opções: ' + error.message);
}

export async function setProductVariants(
  productId: string,
  variants: { name: string; price: number; prep_flow: string | null; template_id?: string | null; description: string | null; prep_minutes_grill?: number | null; prep_minutes_kitchen?: number | null }[],
): Promise<void> {
  const { error } = await supabase.rpc('replace_children', {
    p_table: 'product_variants', p_key: 'product_id', p_parent: productId,
    p_rows: variants.map((v, i) => ({ name: v.name, price: v.price, prep_flow: v.prep_flow, template_id: v.template_id ?? null, description: v.description, prep_minutes_grill: v.prep_minutes_grill ?? null, prep_minutes_kitchen: v.prep_minutes_kitchen ?? null, sort_order: i })),
  });
  if (error) throw new Error('Erro ao salvar variações: ' + error.message);
}
export async function softDeleteProduct(id: string): Promise<void> {
  const { error } = await supabase
    .from('products')
    .update({ deleted_at: new Date().toISOString(), active: false })
    .eq('id', id);
  if (error) throw new Error('Erro ao remover produto: ' + error.message);
}

export async function registerStockMovement(input: {
  product: Product;
  type: StockMovementType;
  quantity: number;
  description: string;
  userId: string;
  allowNegative: boolean;
}): Promise<void> {
  const { product, type, quantity, description, allowNegative } = input;
  if (quantity <= 0) throw new Error('Quantidade deve ser maior que zero');
  // Feito no banco em uma única transação (trava o produto, valida e grava o histórico).
  const { error } = await supabase.rpc('register_stock_movement', {
    p_product_id: product.id,
    p_type: type,
    p_quantity: quantity,
    p_description: description,
    p_allow_negative: allowNegative,
  });
  if (error) throw new Error(error.message);
}

export async function listStockMovements(productId?: string): Promise<StockMovement[]> {
  let query = supabase
    .from('stock_movements')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (productId) query = query.eq('product_id', productId);
  const { data, error } = await query;
  if (error) throw new Error('Erro ao carregar movimentações: ' + error.message);
  return data ?? [];
}

/**
 * Atualiza de uma vez todas as variações com o mesmo nome nos produtos informados
 * (ex.: o texto do "Simples" em todos os espetinhos).
 */
export async function updateVariantGroup(
  productIds: string[],
  variantName: string,
  changes: { description?: string | null; prep_flow?: string | null },
): Promise<void> {
  if (productIds.length === 0) return;
  const { error } = await supabase
    .from('product_variants')
    .update(changes)
    .eq('name', variantName)
    .in('product_id', productIds);
  if (error) throw new Error(`Erro ao atualizar a variação "${variantName}": ` + error.message);
}

export interface ProductVariantInput {
  name: string; price: number; prep_flow: string | null; template_id?: string | null; description: string | null;
  prep_minutes_grill?: number | null; prep_minutes_kitchen?: number | null;
}

/** Grava produto, opções, faixas de preço e estoque inicial numa única transação. */
export async function saveProduct(input: {
  id: string | null;
  product: Record<string, unknown>;
  options: string[];
  variants: ProductVariantInput[];
  initialStock?: number;
}): Promise<string> {
  const { data, error } = await supabase.rpc('save_product', {
    p_id: input.id,
    p_product: input.product,
    p_options: input.options.map((label, i) => ({ label, sort_order: i })),
    p_variants: input.variants.map((v, i) => ({
      name: v.name, price: v.price, prep_flow: v.prep_flow, template_id: v.template_id ?? null, description: v.description,
      prep_minutes_grill: v.prep_minutes_grill ?? null, prep_minutes_kitchen: v.prep_minutes_kitchen ?? null, sort_order: i,
    })),
    p_initial_stock: input.initialStock ?? 0,
  });
  if (error) throw new Error('Erro ao salvar produto: ' + error.message);
  return data as string;
}