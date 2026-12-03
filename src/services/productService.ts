import { supabase } from '../lib/supabase';
import type { Product, ProductCategory, StockMovement, StockMovementType } from '../lib/types';

export async function listProducts(includeInactive = true): Promise<Product[]> {
  let query = supabase
    .from('products')
    .select('*, product_categories(name), product_options(id, product_id, label, sort_order)')
    .order('name', { ascending: true });
  if (!includeInactive) query = query.eq('active', true);
  const { data, error } = await query;
  if (error) throw new Error('Erro ao carregar produtos: ' + error.message);
  return ((data ?? []) as Product[]).map((p) => ({
    ...p,
    product_options: [...(p.product_options ?? [])].sort((a, b) => a.sort_order - b.sort_order),
  }));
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
  const { product, type, quantity, description, userId, allowNegative } = input;
  if (quantity <= 0) throw new Error('Quantidade deve ser maior que zero');

  const delta = type === 'in' ? quantity : -quantity;
  const newStock = product.current_stock + delta;

  if (newStock < 0 && !allowNegative) {
    throw new Error('Estoque insuficiente. Apenas administradores podem autorizar estoque negativo.');
  }

  const { error: movError } = await supabase.from('stock_movements').insert({
    product_id: product.id,
    type,
    quantity,
    description,
    user_id: userId,
  });
  if (movError) throw new Error('Erro ao registrar movimentação: ' + movError.message);

  const { error: updError } = await supabase
    .from('products')
    .update({ current_stock: newStock, updated_at: new Date().toISOString() })
    .eq('id', product.id);
  if (updError) throw new Error('Erro ao atualizar estoque: ' + updError.message);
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
