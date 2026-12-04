import { supabase } from '../lib/supabase';
import type { Product, ProductCategory, ProductOption, ProductSide, ProductVariant, Side, StockMovement, StockMovementType } from '../lib/types';

export async function listProducts(includeInactive = true): Promise<Product[]> {
  let query = supabase
    .from('products')
    .select('*, product_categories(name)')
    .order('name', { ascending: true });
  if (!includeInactive) query = query.eq('active', true);
  const { data, error } = await query;
  if (error) throw new Error('Erro ao carregar produtos: ' + error.message);
  const products = (data ?? []) as Product[];

  // Opções e variações são carregadas à parte: se as tabelas ainda não existirem, os produtos continuam funcionando.
  const [optRes, varRes, sideRes] = await Promise.all([
    supabase.from('product_options').select('id, product_id, label, sort_order').order('sort_order'),
    supabase.from('product_variants').select('id, product_id, name, price, sort_order, prep_flow, description, prep_minutes_grill, prep_minutes_kitchen').order('sort_order'),
    supabase.from('product_sides').select('*').order('sort_order'),
  ]);
  // Nome, disponibilidade e estoque vêm do catálogo de acompanhamentos
  const { data: catalog } = await supabase.from('sides').select('*');
  const catBy = new Map(((catalog ?? []) as Side[]).map((c) => [c.id, c]));
  if (sideRes.data) {
    sideRes.data = (sideRes.data as ProductSide[]).flatMap((s) => {
      const c = s.side_id ? catBy.get(s.side_id) : undefined;
      if (!c) return s.side_id ? [] : [s];
      if (!c.active) return [];
      return [{ ...s, name: c.name, stock_product_id: c.stock_product_id, available: s.available && c.available }];
    });
  }
  if (sideRes.error) console.warn('Acompanhamentos indisponíveis:', sideRes.error.message);
  const sidesBy = groupBy(((sideRes.data ?? []) as ProductSide[]).map((s) => ({ ...s, swap_price: Number(s.swap_price), extra_price: Number(s.extra_price) })));
  if (optRes.error) console.warn('Opções de produto indisponíveis:', optRes.error.message);
  if (varRes.error) console.warn('Variações de produto indisponíveis:', varRes.error.message);
  const optionsBy = groupBy((optRes.data ?? []) as ProductOption[]);
  const variantsBy = groupBy(((varRes.data ?? []) as ProductVariant[]).map((v) => ({ ...v, price: Number(v.price) })));
  return products.map((p) => ({
    ...p,
    product_options: optionsBy.get(p.id) ?? [],
    product_variants: variantsBy.get(p.id) ?? [],
    product_sides: sidesBy.get(p.id) ?? [],
  }));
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
  const { error: delError } = await supabase.from('product_options').delete().eq('product_id', productId);
  if (delError) throw new Error('Erro ao salvar opções: ' + delError.message);
  if (clean.length === 0) return;
  const { error } = await supabase
    .from('product_options')
    .insert(clean.map((label, i) => ({ product_id: productId, label, sort_order: i })));
  if (error) throw new Error('Erro ao salvar opções: ' + error.message);
}

export async function setProductVariants(
  productId: string,
  variants: { name: string; price: number; prep_flow: string | null; description: string | null; prep_minutes_grill?: number | null; prep_minutes_kitchen?: number | null }[],
): Promise<void> {
  const { error: delError } = await supabase.from('product_variants').delete().eq('product_id', productId);
  if (delError) throw new Error('Erro ao salvar variações: ' + delError.message);
  if (variants.length === 0) return;
  const { error } = await supabase
    .from('product_variants')
    .insert(variants.map((v, i) => ({ product_id: productId, name: v.name, price: v.price, prep_flow: v.prep_flow, description: v.description, prep_minutes_grill: v.prep_minutes_grill ?? null, prep_minutes_kitchen: v.prep_minutes_kitchen ?? null, sort_order: i })));
  if (error) throw new Error('Erro ao salvar variações: ' + error.message);
}

export type ProductSideInput = Omit<ProductSide, 'id' | 'product_id' | 'sort_order'>;

/** Substitui os acompanhamentos do produto (itens já lançados guardam a própria cópia e não mudam). */
export async function setProductSides(productId: string, sides: ProductSideInput[]): Promise<void> {
  const { error: delError } = await supabase.from('product_sides').delete().eq('product_id', productId);
  if (delError) throw new Error('Erro ao salvar acompanhamentos: ' + delError.message);
  if (sides.length === 0) return;
  const { error } = await supabase.from('product_sides')
    .insert(sides.map((s, i) => ({ ...s, product_id: productId, sort_order: i })));
  if (error) throw new Error('Erro ao salvar acompanhamentos: ' + error.message);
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
