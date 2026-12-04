import { supabase } from '../lib/supabase';
import type { OptionGroup, ProductCategory, TemplateSide, VariationTemplate } from '../lib/types';

/* ---------- Categorias ---------- */

export type CategoryFlags = Pick<ProductCategory,
  'uses_price_variants' | 'uses_sides' | 'uses_option_group' | 'uses_item_options' | 'uses_grill' | 'uses_kitchen'>;

export async function saveCategory(id: string | null, input: { name: string } & CategoryFlags): Promise<void> {
  const row = { ...input, name: input.name.trim() };
  const { error } = id
    ? await supabase.from('product_categories').update(row).eq('id', id).select('id').then((r) => (r.error || (r.data ?? []).length ? r : { ...r, error: { message: 'Sem permissão para alterar a categoria' } }))
    : await supabase.from('product_categories').insert(row);
  if (error) throw new Error(error.message.includes('duplicate') ? 'Já existe uma categoria com esse nome' : 'Erro ao salvar categoria: ' + error.message);
}

/** Categoria inativa some do cadastro de novos produtos; os produtos dela continuam funcionando. */
export async function setCategoryActive(id: string, active: boolean): Promise<void> {
  const { data, error } = await supabase.from('product_categories').update({ active }).eq('id', id).select('id');
  if (!error && !(data ?? []).length) throw new Error('Sem permissão para alterar a categoria');
  if (error) throw new Error('Erro ao salvar categoria: ' + error.message);
}

/* ---------- Variações compartilhadas ---------- */

export async function listTemplates(includeInactive = true): Promise<VariationTemplate[]> {
  const [t, s, c] = await Promise.all([
    supabase.from('variation_templates').select('*').is('deleted_at', null).order('name'),
    supabase.from('variation_template_sides').select('*').order('sort_order'),
    supabase.from('variation_template_categories').select('*'),
  ]);
  if (t.error) throw new Error('Erro ao carregar variações: ' + t.error.message);
  const sides = (s.data ?? []) as (TemplateSide & { template_id: string })[];
  const cats = (c.data ?? []) as { template_id: string; category_id: string }[];
  return ((t.data ?? []) as VariationTemplate[])
    .filter((x) => includeInactive || x.active)
    .map((x) => ({
      ...x,
      sides: sides.filter((y) => y.template_id === x.id).map((y) => ({ ...y, swap_price: Number(y.swap_price), extra_price: Number(y.extra_price) })),
      category_ids: cats.filter((y) => y.template_id === x.id).map((y) => y.category_id),
    }));
}

export async function saveTemplate(id: string | null, input: Omit<VariationTemplate, 'id'>): Promise<void> {
  const row = { name: input.name.trim(), description: input.description?.trim() || null, allow_extra: input.allow_extra, active: input.active };
  let templateId = id;
  if (id) {
    const { error } = await supabase.from('variation_templates').update(row).eq('id', id);
    if (error) throw new Error(dup(error.message, 'variação'));
  } else {
    const { data, error } = await supabase.from('variation_templates').insert(row).select('id').single();
    if (error) throw new Error(dup(error.message, 'variação'));
    templateId = data.id;
  }
  await replaceChildren('variation_template_categories', 'template_id', templateId!, input.category_ids.map((category_id) => ({ category_id })));
  await replaceChildren('variation_template_sides', 'template_id', templateId!, input.sides.map((s, i) => ({ ...s, sort_order: i })));
}

/** Exclusão lógica: some das listas, produtos que usam ficam sem acompanhamentos; pedidos antigos não mudam. */
export async function deleteTemplate(id: string): Promise<void> {
  const { error: e1 } = await supabase.from('product_variants').update({ template_id: null }).eq('template_id', id);
  if (e1) throw new Error('Erro ao remover: ' + e1.message);
  const { error: e2 } = await supabase.from('products').update({ template_id: null }).eq('template_id', id);
  if (e2) throw new Error('Erro ao remover: ' + e2.message);
  const { error } = await supabase.from('variation_templates').update({ deleted_at: new Date().toISOString(), active: false }).eq('id', id);
  if (error) throw new Error('Erro ao remover: ' + error.message);
}

/* ---------- Grupos de opções (ponto da carne) ---------- */

export async function listOptionGroups(includeInactive = true): Promise<OptionGroup[]> {
  const [g, i, c] = await Promise.all([
    supabase.from('option_groups').select('*').is('deleted_at', null).order('name'),
    supabase.from('option_group_items').select('*').order('sort_order'),
    supabase.from('option_group_categories').select('*'),
  ]);
  if (g.error) throw new Error('Erro ao carregar grupos: ' + g.error.message);
  const items = (i.data ?? []) as { group_id: string; label: string }[];
  const cats = (c.data ?? []) as { group_id: string; category_id: string }[];
  return ((g.data ?? []) as OptionGroup[])
    .filter((x) => includeInactive || x.active)
    .map((x) => ({
      ...x,
      items: items.filter((y) => y.group_id === x.id).map((y) => y.label),
      category_ids: cats.filter((y) => y.group_id === x.id).map((y) => y.category_id),
    }));
}

export async function saveOptionGroup(id: string | null, input: Omit<OptionGroup, 'id'>): Promise<void> {
  const items = Array.from(new Set(input.items.map((x) => x.trim()).filter(Boolean)));
  if (items.length === 0) throw new Error('Cadastre ao menos uma opção');
  const def = input.default_option && items.includes(input.default_option) ? input.default_option : null;
  const row = { name: input.name.trim(), required: input.required, default_option: def, active: input.active };
  let groupId = id;
  if (id) {
    const { error } = await supabase.from('option_groups').update(row).eq('id', id);
    if (error) throw new Error(dup(error.message, 'grupo'));
  } else {
    const { data, error } = await supabase.from('option_groups').insert(row).select('id').single();
    if (error) throw new Error(dup(error.message, 'grupo'));
    groupId = data.id;
  }
  await replaceChildren('option_group_categories', 'group_id', groupId!, input.category_ids.map((category_id) => ({ category_id })));
  await replaceChildren('option_group_items', 'group_id', groupId!, items.map((label, i) => ({ label, sort_order: i })));
}

export async function deleteOptionGroup(id: string): Promise<void> {
  const { error: e1 } = await supabase.from('products').update({ option_group_id: null }).eq('option_group_id', id);
  if (e1) throw new Error('Erro ao remover: ' + e1.message);
  const { error } = await supabase.from('option_groups').update({ deleted_at: new Date().toISOString(), active: false }).eq('id', id);
  if (error) throw new Error('Erro ao remover: ' + error.message);
}

/* ---------- util ---------- */

function dup(msg: string, what: string): string {
  if (msg.includes('duplicate')) return `Já existe um(a) ${what} com esse nome`;
  return msg.includes('compatível') || msg.includes('categoria') ? msg : `Erro ao salvar ${what}: ${msg}`;
}

async function replaceChildren(table: string, key: string, parentId: string, rows: Record<string, unknown>[]): Promise<void> {
  const { error: delError } = await supabase.from(table).delete().eq(key, parentId);
  if (delError) throw new Error('Erro ao salvar: ' + delError.message);
  if (rows.length === 0) return;
  const { error } = await supabase.from(table).insert(rows.map((r) => ({ ...r, [key]: parentId })));
  if (error) throw new Error('Erro ao salvar: ' + error.message);
}
