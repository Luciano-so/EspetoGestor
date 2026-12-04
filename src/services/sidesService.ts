import { supabase } from '../lib/supabase';
import type { Side } from '../lib/types';

export async function listSides(): Promise<Side[]> {
  const { data, error } = await supabase.from('sides').select('*').eq('active', true).order('name');
  if (error) throw new Error('Erro ao carregar acompanhamentos: ' + error.message);
  return (data ?? []) as Side[];
}

export async function createSide(input: { name: string; stock_product_id: string | null }): Promise<void> {
  const { error } = await supabase.from('sides').insert({ name: input.name.trim(), stock_product_id: input.stock_product_id });
  if (error) throw new Error(error.message.includes('duplicate') ? 'Já existe um acompanhamento com esse nome' : 'Erro ao salvar: ' + error.message);
}

export async function updateSide(id: string, patch: Partial<Pick<Side, 'name' | 'available' | 'stock_product_id'>>): Promise<void> {
  const { error } = await supabase.from('sides').update(patch).eq('id', id);
  if (error) throw new Error(error.message.includes('duplicate') ? 'Já existe um acompanhamento com esse nome' : 'Erro ao salvar: ' + error.message);
}

/** Remove do catálogo e desvincula das variações (pedidos já lançados guardam a própria cópia). */
export async function removeSide(id: string): Promise<void> {
  const { error: e1 } = await supabase.from('variation_template_sides').delete().eq('side_id', id);
  if (e1) throw new Error('Erro ao remover: ' + e1.message);
  const { error } = await supabase.from('sides').update({ active: false }).eq('id', id);
  if (error) throw new Error('Erro ao remover: ' + error.message);
}
