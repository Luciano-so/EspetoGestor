import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Beef, Layers, Loader2, Pencil, Plus, Salad, Tag, Trash2, X } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Toast, type ToastState } from '../components/ui/Toast';
import { ProductSidesEditor, type SideDraft } from '../components/products/ProductSidesEditor';
import { templateSummary } from '../components/products/VariantEditor';
import { SidesPage } from './SidesPage';
import { listCategories, listProducts } from '../services/productService';
import { listSides } from '../services/sidesService';
import {
  deleteOptionGroup, deleteTemplate, listOptionGroups, listTemplates, saveCategory, saveOptionGroup, saveTemplate, setCategoryActive, type CategoryFlags,
} from '../services/configService';
import type { OptionGroup, Product, ProductCategory, Side, VariationTemplate } from '../lib/types';

type Tab = 'categories' | 'templates' | 'groups' | 'sides';
const TABS: { key: Tab; label: string; icon: typeof Tag }[] = [
  { key: 'categories', label: 'Categorias', icon: Tag },
  { key: 'templates', label: 'Variações', icon: Layers },
  { key: 'groups', label: 'Ponto da carne', icon: Beef },
  { key: 'sides', label: 'Acompanhamentos', icon: Salad },
];

const FLAGS: { key: keyof CategoryFlags; label: string; hint: string }[] = [
  { key: 'uses_price_variants', label: 'Faixas de preço', hint: 'Ex.: Avulso / Simples / Completo, Copo / Jarra' },
  { key: 'uses_sides', label: 'Acompanhamentos', hint: 'Usa variações com acompanhamentos' },
  { key: 'uses_option_group', label: 'Ponto da carne', hint: 'Usa grupo de opções' },
  { key: 'uses_item_options', label: 'Opções do item', hint: 'Ex.: sabor, marca' },
  { key: 'uses_grill', label: 'Churrasqueira', hint: 'Pode ir para a churrasqueira' },
  { key: 'uses_kitchen', label: 'Cozinha', hint: 'Pode ir para a cozinha' },
];

const inputCls = 'w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500';
const card = 'rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900';

/** Configuração centralizada: categorias definem o que os produtos usam; variações e grupos são reaproveitados. */
export function ProductConfigPage() {
  const [tab, setTab] = useState<Tab>('categories');
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [templates, setTemplates] = useState<VariationTemplate[]>([]);
  const [groups, setGroups] = useState<OptionGroup[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [catalog, setCatalog] = useState<Side[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);

  async function load() {
    try {
      const [c, t, g, p, s] = await Promise.all([listCategories(), listTemplates(true), listOptionGroups(true), listProducts(true), listSides()]);
      setCategories(c); setTemplates(t); setGroups(g); setProducts(p.filter((x) => !x.deleted_at)); setCatalog(s);
    } catch (e) {
      setToast({ type: 'error', message: e instanceof Error ? e.message : 'Erro ao carregar' });
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, [tab]);

  async function run(fn: () => Promise<void>, ok: string): Promise<boolean> {
    try {
      await fn();
      setToast({ type: 'success', message: ok });
      await load();
      return true;
    } catch (e) {
      setToast({ type: 'error', message: e instanceof Error ? e.message : 'Erro' });
      return false;
    }
  }

  // Uso de cada variação / grupo pelos produtos (para impedir vínculos incompatíveis)
  const templateUse = useMemo(() => {
    const m = new Map<string, Product[]>();
    for (const p of products) {
      const ids = new Set([p.template_id, ...(p.product_variants ?? []).map((v) => v.template_id)].filter(Boolean) as string[]);
      for (const id of ids) m.set(id, [...(m.get(id) ?? []), p]);
    }
    return m;
  }, [products]);
  const groupUse = useMemo(() => {
    const m = new Map<string, Product[]>();
    for (const p of products) if (p.option_group_id) m.set(p.option_group_id, [...(m.get(p.option_group_id) ?? []), p]);
    return m;
  }, [products]);

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex flex-wrap gap-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/60 p-1 w-fit">
        {TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => setTab(t.key)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ${tab === t.key ? 'bg-white dark:bg-zinc-900 text-orange-600 shadow-sm' : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900'}`}>
            <t.icon size={15} /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'sides' ? <SidesPage /> : loading ? (
        <div className="flex items-center justify-center py-16 text-zinc-500"><Loader2 className="animate-spin mr-2" size={18} /> Carregando…</div>
      ) : tab === 'categories' ? (
        <CategoriesTab categories={categories} products={products} run={run} />
      ) : tab === 'templates' ? (
        <TemplatesTab templates={templates} categories={categories} catalog={catalog} use={templateUse} run={run} />
      ) : (
        <GroupsTab groups={groups} categories={categories} use={groupUse} run={run} />
      )}
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}
    </div>
  );
}

type Run = (fn: () => Promise<void>, ok: string) => Promise<boolean>;

/* ================= Categorias ================= */

function CategoriesTab({ categories, products, run }: { categories: ProductCategory[]; products: Product[]; run: Run }) {
  const [name, setName] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const flagsOf = (c: ProductCategory): CategoryFlags => Object.fromEntries(FLAGS.map((f) => [f.key, !!c[f.key]])) as CategoryFlags;
  const inCat = (c: ProductCategory) => products.filter((p) => p.category_id === c.id);

  // Não deixa desligar o que produtos da categoria ainda usam
  function blocker(c: ProductCategory, key: keyof CategoryFlags): string | null {
    const ps = inCat(c);
    const names = (list: Product[]) => list.slice(0, 3).map((p) => p.name).join(', ') + (list.length > 3 ? '…' : '');
    const using = (pred: (p: Product) => boolean) => { const l = ps.filter(pred); return l.length ? names(l) : null; };
    switch (key) {
      case 'uses_option_group': return using((p) => !!p.option_group_id);
      case 'uses_sides': return using((p) => !!p.template_id || (p.product_variants ?? []).some((v) => v.template_id));
      case 'uses_grill': return using((p) => [p.prep_flow, ...(p.product_variants ?? []).map((v) => v.prep_flow)].some((f) => f === 'grill' || f === 'grill_kitchen'));
      case 'uses_kitchen': return using((p) => [p.prep_flow, ...(p.product_variants ?? []).map((v) => v.prep_flow)].some((f) => f === 'kitchen' || f === 'grill_kitchen'));
      default: return null;
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-500">A categoria decide quais configurações aparecem no cadastro do produto. Ex.: Espetinho usa acompanhamentos e ponto da carne; Bebida não.</p>
      <div className={`${card} flex gap-2 p-3`}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nova categoria (ex.: Porções)" maxLength={40} className={inputCls}
          onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) void run(() => saveCategory(null, { name, ...Object.fromEntries(FLAGS.map((f) => [f.key, false])) }), 'Categoria criada').then((ok) => ok && setName('')); }} />
        <Button disabled={!name.trim()} onClick={() => void run(() => saveCategory(null, { name, ...Object.fromEntries(FLAGS.map((f) => [f.key, false])) }), 'Categoria criada').then((ok) => ok && setName(''))}>
          <Plus size={16} /> Criar
        </Button>
      </div>
      {categories.map((c) => {
        const flags = flagsOf(c);
        return (
          <div key={c.id} className={`${card} p-3 space-y-2.5 ${c.active === false ? 'opacity-60' : ''}`}>
            <div className="flex items-center gap-2">
              {editId === c.id ? (
                <input autoFocus value={editName} onChange={(e) => setEditName(e.target.value)} className={`${inputCls} py-1 max-w-xs`}
                  onKeyDown={(e) => { if (e.key === 'Enter') { void run(() => saveCategory(c.id, { name: editName, ...flags }), 'Categoria renomeada'); setEditId(null); } if (e.key === 'Escape') setEditId(null); }} />
              ) : (
                <p className="font-semibold text-zinc-900 dark:text-white">{c.name}</p>
              )}
              <span className="text-xs text-zinc-500">{inCat(c).length} produto(s)</span>
              <button type="button" onClick={() => { setEditId(c.id); setEditName(c.name); }} className="p-1 text-zinc-400 hover:text-orange-600" aria-label="Renomear"><Pencil size={14} /></button>
              <label className="ml-auto flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300">
                <input type="checkbox" checked={c.active !== false} className="accent-orange-600"
                  onChange={(e) => void run(() => setCategoryActive(c.id, e.target.checked), e.target.checked ? 'Categoria ativada' : 'Categoria desativada')} />
                Ativa
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {FLAGS.map((f) => {
                const on = !!flags[f.key];
                return (
                  <button key={f.key} type="button" title={f.hint}
                    onClick={() => {
                      if (on) {
                        const b = blocker(c, f.key);
                        if (b) return void run(() => Promise.reject(new Error(`Não dá para desligar "${f.label}": em uso por ${b}. Ajuste esses produtos antes.`)), '');
                      }
                      void run(() => saveCategory(c.id, { name: c.name, ...flags, [f.key]: !on }), `${c.name}: ${f.label} ${on ? 'desligado' : 'ligado'}`);
                    }}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${on ? 'border-orange-500 bg-orange-500/10 text-orange-700 dark:text-orange-300' : 'border-zinc-300 dark:border-zinc-700 text-zinc-400 line-through'}`}>
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ================= Variações compartilhadas ================= */

const toDraft = (t: VariationTemplate, catalog: Side[]): SideDraft[] => t.sides.map((s) => ({
  side_id: s.side_id, name: catalog.find((c) => c.id === s.side_id)?.name ?? '', is_default: s.is_default, can_remove: s.can_remove, can_swap: s.can_swap,
  as_substitute: s.as_substitute, as_extra: s.as_extra, swap_price: s.swap_price ? String(s.swap_price) : '', extra_price: s.extra_price ? String(s.extra_price) : '',
  stock_product_id: '', available: true,
}));

function TemplatesTab({ templates, categories, catalog, use, run }: {
  templates: VariationTemplate[]; categories: ProductCategory[]; catalog: Side[]; use: Map<string, Product[]>; run: Run;
}) {
  const [edit, setEdit] = useState<{ id: string | null; name: string; description: string; allow_extra: boolean; active: boolean; category_ids: string[]; sides: SideDraft[] } | null>(null);
  const eligible = categories.filter((c) => c.uses_sides);
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? '?';

  async function save() {
    if (!edit) return;
    if (!edit.name.trim()) return void run(() => Promise.reject(new Error('Informe o nome da variação')), '');
    // Produtos que usam esta variação precisam continuar compatíveis
    const used = edit.id ? use.get(edit.id) ?? [] : [];
    const broken = used.filter((p) => !p.category_id || !edit.category_ids.includes(p.category_id));
    if (broken.length) return void run(() => Promise.reject(new Error(`Em uso por produtos de outra categoria: ${broken.slice(0, 3).map((p) => p.name).join(', ')}. Mantenha a categoria marcada.`)), '');
    if (!edit.active && used.length) return void run(() => Promise.reject(new Error(`Em uso por ${used.length} produto(s). Troque a variação nesses produtos antes de desativar.`)), '');
    const money = (v: string) => Math.max(0, parseFloat(v.replace(',', '.')) || 0);
    const ok = await run(() => saveTemplate(edit.id, {
      name: edit.name, description: edit.description || null, allow_extra: edit.allow_extra, active: edit.active, category_ids: edit.category_ids,
      sides: edit.sides.map((s, i) => ({
        side_id: s.side_id, is_default: s.is_default, can_remove: s.is_default && s.can_remove, can_swap: s.is_default && s.can_swap,
        as_substitute: !s.is_default && s.as_substitute, as_extra: s.as_extra,
        swap_price: !s.is_default && s.as_substitute ? money(s.swap_price) : 0, extra_price: s.as_extra ? money(s.extra_price) : 0, sort_order: i,
      })),
    }), 'Variação salva');
    if (ok) setEdit(null);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <p className="flex-1 text-sm text-zinc-500">Cadastre os acompanhamentos uma vez por variação (ex.: Espetinho tradicional) e só escolha a variação no produto.</p>
        <Button onClick={() => setEdit({ id: null, name: '', description: '', allow_extra: false, active: true, category_ids: eligible.map((c) => c.id), sides: [] })}>
          <Plus size={16} /> Nova variação
        </Button>
      </div>
      {eligible.length === 0 && <p className="rounded-lg bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">Nenhuma categoria usa acompanhamentos. Ligue "Acompanhamentos" na aba Categorias.</p>}
      {templates.length === 0 ? <p className={`${card} py-12 text-center text-sm text-zinc-500`}>Nenhuma variação cadastrada.</p> : templates.map((t) => {
        const used = use.get(t.id) ?? [];
        return (
          <div key={t.id} className={`${card} flex flex-wrap items-center gap-3 p-3 ${t.active ? '' : 'opacity-60'}`}>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-zinc-900 dark:text-white">{t.name}{!t.active && <span className="ml-2 text-xs font-normal text-red-600">inativa</span>}</p>
              <p className="text-xs text-zinc-600 dark:text-zinc-300">{templateSummary(t, catalog)}</p>
              <p className="text-xs text-zinc-500">Categorias: {t.category_ids.map(catName).join(', ') || 'nenhuma'} · usada em {used.length} produto(s)</p>
            </div>
            <button type="button" onClick={() => setEdit({ id: t.id, name: t.name, description: t.description ?? '', allow_extra: t.allow_extra, active: t.active, category_ids: t.category_ids, sides: toDraft(t, catalog) })}
              className="p-2 text-zinc-400 hover:text-orange-600" aria-label={`Editar ${t.name}`}><Pencil size={16} /></button>
            <button type="button" onClick={() => {
              if (confirm(`Remover a variação "${t.name}"?${used.length ? ` ${used.length} produto(s) ficarão sem acompanhamentos.` : ''} Pedidos já lançados não mudam.`)) void run(() => deleteTemplate(t.id), 'Variação removida');
            }} className="p-2 text-zinc-400 hover:text-red-600" aria-label={`Remover ${t.name}`}><Trash2 size={16} /></button>
          </div>
        );
      })}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Editar variação' : 'Nova variação'} wide>
        {edit && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Nome
                <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="ex.: Espetinho tradicional" maxLength={60} className={`${inputCls} mt-1`} />
              </label>
              <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Descrição
                <input value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} placeholder="ex.: direito a 2 acompanhamentos + molho" maxLength={200} className={`${inputCls} mt-1`} />
              </label>
            </div>
            <div>
              <p className="mb-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">Categorias compatíveis</p>
              <CategoryPicker categories={eligible} value={edit.category_ids} onChange={(category_ids) => setEdit({ ...edit, category_ids })} />
            </div>
            <ProductSidesEditor embedded sides={edit.sides} onChange={(sides) => setEdit({ ...edit, sides })} catalog={catalog}
              allowExtra={edit.allow_extra} onAllowExtra={(allow_extra) => setEdit({ ...edit, allow_extra })} />
            <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
              <input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} className="accent-orange-600" /> Ativa
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button>
              <Button onClick={() => void save()}>Salvar</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ================= Grupos de opções (ponto da carne) ================= */

function GroupsTab({ groups, categories, use, run }: { groups: OptionGroup[]; categories: ProductCategory[]; use: Map<string, Product[]>; run: Run }) {
  const [edit, setEdit] = useState<(Omit<OptionGroup, 'id'> & { id: string | null }) | null>(null);
  const [draft, setDraft] = useState('');
  const eligible = categories.filter((c) => c.uses_option_group);
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? '?';

  async function save() {
    if (!edit) return;
    if (!edit.name.trim()) return void run(() => Promise.reject(new Error('Informe o nome do grupo')), '');
    const used = edit.id ? use.get(edit.id) ?? [] : [];
    const broken = used.filter((p) => !p.category_id || !edit.category_ids.includes(p.category_id));
    if (broken.length) return void run(() => Promise.reject(new Error(`Em uso por produtos de outra categoria: ${broken.slice(0, 3).map((p) => p.name).join(', ')}. Mantenha a categoria marcada.`)), '');
    if (!edit.active && used.length) return void run(() => Promise.reject(new Error(`Em uso por ${used.length} produto(s). Troque o grupo nesses produtos antes de desativar.`)), '');
    const items = draft.trim() ? [...edit.items, draft.trim()] : edit.items;
    const ok = await run(() => saveOptionGroup(edit.id, { ...edit, items }), 'Grupo salvo');
    if (ok) { setEdit(null); setDraft(''); }
  }
  const move = (i: number, d: -1 | 1) => {
    if (!edit) return;
    const j = i + d;
    if (j < 0 || j >= edit.items.length) return;
    const items = [...edit.items];
    [items[i], items[j]] = [items[j], items[i]];
    setEdit({ ...edit, items });
  };
  const addItem = () => {
    if (!edit || !draft.trim() || edit.items.some((x) => x.toLowerCase() === draft.trim().toLowerCase())) return;
    setEdit({ ...edit, items: [...edit.items, draft.trim()] });
    setDraft('');
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <p className="flex-1 text-sm text-zinc-500">Grupos de opções servem só para o ponto da carne. Acompanhamentos ficam nas variações; sabores e marcas, nas opções do item.</p>
        <Button onClick={() => { setDraft(''); setEdit({ id: null, name: 'Ponto da carne', required: true, default_option: null, active: true, items: ['Malpassada', 'Ao ponto para mal', 'Ao ponto', 'Ao ponto para bem', 'Bem passada'], category_ids: eligible.map((c) => c.id) }); }}>
          <Plus size={16} /> Novo grupo
        </Button>
      </div>
      {eligible.length === 0 && <p className="rounded-lg bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">Nenhuma categoria usa ponto da carne. Ligue "Ponto da carne" na aba Categorias.</p>}
      {groups.length === 0 ? <p className={`${card} py-12 text-center text-sm text-zinc-500`}>Nenhum grupo cadastrado.</p> : groups.map((g) => {
        const used = use.get(g.id) ?? [];
        return (
          <div key={g.id} className={`${card} flex flex-wrap items-center gap-3 p-3 ${g.active ? '' : 'opacity-60'}`}>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-zinc-900 dark:text-white">{g.name}{!g.active && <span className="ml-2 text-xs font-normal text-red-600">inativo</span>}</p>
              <p className="text-xs text-zinc-600 dark:text-zinc-300">{g.items.join(' / ')}</p>
              <p className="text-xs text-zinc-500">{g.required ? 'Obrigatório' : 'Opcional'}{g.default_option ? ` · padrão: ${g.default_option}` : ''} · categorias: {g.category_ids.map(catName).join(', ') || 'nenhuma'} · usado em {used.length} produto(s)</p>
            </div>
            <button type="button" onClick={() => { setDraft(''); setEdit({ ...g }); }} className="p-2 text-zinc-400 hover:text-orange-600" aria-label={`Editar ${g.name}`}><Pencil size={16} /></button>
            <button type="button" onClick={() => {
              if (confirm(`Remover o grupo "${g.name}"?${used.length ? ` ${used.length} produto(s) ficarão sem ponto da carne.` : ''} Pedidos já lançados não mudam.`)) void run(() => deleteOptionGroup(g.id), 'Grupo removido');
            }} className="p-2 text-zinc-400 hover:text-red-600" aria-label={`Remover ${g.name}`}><Trash2 size={16} /></button>
          </div>
        );
      })}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Editar grupo de opções' : 'Novo grupo de opções'}>
        {edit && (
          <div className="space-y-4">
            <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">Nome
              <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} maxLength={60} className={`${inputCls} mt-1`} />
            </label>
            <div>
              <p className="mb-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">Opções</p>
              <ul className="space-y-1">
                {edit.items.map((it, i) => (
                  <li key={it} className="flex items-center gap-2 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 px-2.5 py-1.5 text-sm">
                    <span className="flex-1 text-zinc-900 dark:text-white">{it}</span>
                    <label className="flex items-center gap-1 text-xs text-zinc-500">
                      <input type="radio" name="default" checked={edit.default_option === it} onChange={() => setEdit({ ...edit, default_option: it })} className="accent-orange-600" /> padrão
                    </label>
                    <button type="button" onClick={() => move(i, -1)} className="p-0.5 text-zinc-400 hover:text-orange-600" aria-label="Subir"><ArrowUp size={14} /></button>
                    <button type="button" onClick={() => move(i, 1)} className="p-0.5 text-zinc-400 hover:text-orange-600" aria-label="Descer"><ArrowDown size={14} /></button>
                    <button type="button" onClick={() => setEdit({ ...edit, items: edit.items.filter((x) => x !== it), default_option: edit.default_option === it ? null : edit.default_option })}
                      className="p-0.5 text-zinc-400 hover:text-red-600" aria-label={`Remover ${it}`}><X size={14} /></button>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex gap-2">
                <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } }}
                  placeholder="Nova opção e Enter" maxLength={40} className={inputCls} />
                <Button variant="secondary" onClick={addItem} disabled={!draft.trim()}>Adicionar</Button>
              </div>
              {edit.default_option && (
                <button type="button" onClick={() => setEdit({ ...edit, default_option: null })} className="mt-1 text-xs text-zinc-500 hover:underline">Sem opção padrão</button>
              )}
            </div>
            <label className="flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300">
              <input type="checkbox" checked={edit.required} onChange={(e) => setEdit({ ...edit, required: e.target.checked })} className="mt-0.5 accent-orange-600" />
              <span>Escolha obrigatória<span className="block text-xs text-zinc-500">Sem escolha, o item não é lançado (a não ser que exista uma opção padrão).</span></span>
            </label>
            <div>
              <p className="mb-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">Categorias compatíveis</p>
              <CategoryPicker categories={eligible} value={edit.category_ids} onChange={(category_ids) => setEdit({ ...edit, category_ids })} />
            </div>
            <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
              <input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} className="accent-orange-600" /> Ativo
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button>
              <Button onClick={() => void save()}>Salvar</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function CategoryPicker({ categories, value, onChange }: { categories: ProductCategory[]; value: string[]; onChange: (v: string[]) => void }) {
  if (categories.length === 0) return <p className="text-xs text-zinc-500">Nenhuma categoria habilitada.</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {categories.map((c) => {
        const on = value.includes(c.id);
        return (
          <button key={c.id} type="button" onClick={() => onChange(on ? value.filter((x) => x !== c.id) : [...value, c.id])}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${on ? 'border-orange-500 bg-orange-500/10 text-orange-700 dark:text-orange-300' : 'border-zinc-300 dark:border-zinc-700 text-zinc-500'}`}>
            {c.name}
          </button>
        );
      })}
    </div>
  );
}
