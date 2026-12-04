import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Plus, Pencil, Trash2, Search, Loader2, X, ListChecks, Tags, Boxes, Salad, Beef, Info } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input, Select, Textarea } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { formatCurrency } from '../lib/format';
import { BulkVariantsModal } from '../components/products/BulkVariantsModal';
import { StockModal } from '../components/products/StockModal';
import { VariantEditor, templateSummary, type VariantDraft } from '../components/products/VariantEditor';
import { listOptionGroups, listTemplates } from '../services/configService';
import {
  registerStockMovement, listProducts, listCategories, createProduct, updateProduct, softDeleteProduct, setProductOptions, setProductVariants,
} from '../services/productService';
import { PREP_FLOW_LABELS, PREP_SECTOR_LABELS, type PrepFlow, type PrepSector, type OptionGroup, type Product, type ProductCategory, type Side, type VariationTemplate } from '../lib/types';
import { listSides } from '../services/sidesService';

const UNITS = ['un', 'kg', 'porção', 'litro', 'dose'];

interface FormState {
  name: string;
  category_id: string;
  unit: string;
  sale_price: string;
  cost_price: string;
  current_stock: string;
  min_stock: string;
  track_stock: boolean;
  active: boolean;
  sellable: boolean;
  show_on_menu: boolean;
  lock_after_production: boolean;
  options: string[];
  variants: VariantDraft[];
  min_grill: string;
  min_kitchen: string;
  template_id: string;
  option_group_id: string;
  description: string;
  prep_sector: PrepSector | '';
  prep_flow: PrepFlow;
}

const OPTION_PRESETS: { name: string; options: string[] }[] = [
  { name: 'Água', options: ['Com gás', 'Sem gás'] },
  { name: 'Temperatura', options: ['Gelada', 'Natural'] },
];

const emptyForm: FormState = {
  name: '', category_id: '', unit: 'un', sale_price: '', cost_price: '',
  current_stock: '0', min_stock: '0', track_stock: true, active: true, sellable: true, show_on_menu: true, lock_after_production: false, options: [], variants: [], prep_sector: '', prep_flow: 'none', description: '', min_grill: '', min_kitchen: '', template_id: '', option_group_id: '',
};

const VARIANT_PRESET = ['Avulso', 'Simples', 'Completo'];


function parseMoney(v: string): number {
  return parseFloat(v.replace(',', '.'));
}

export function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(true);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [stockProduct, setStockProduct] = useState<Product | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [optionDraft, setOptionDraft] = useState('');

  function addOptions(labels: string[]) {
    setForm((f) => {
      const next = [...f.options];
      for (const l of labels.map((x) => x.trim()).filter(Boolean)) {
        if (!next.some((o) => o.toLowerCase() === l.toLowerCase())) next.push(l);
      }
      return { ...f, options: next };
    });
  }

  async function load() {
    try {
      const [ps, cs] = await Promise.all([listProducts(true), listCategories()]);
      setProducts(ps);
      setCategories(cs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar produtos');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => !p.deleted_at)
      .filter((p) => (showInactive ? true : p.active))
      .filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [products, search, showInactive]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setOptionDraft('');
    setError(null);
    setModalOpen(true);
  }

  function openEdit(p: Product) {
    setEditing(p);
    setForm({
      name: p.name,
      category_id: p.category_id ?? '',
      unit: p.unit,
      sale_price: String(p.sale_price),
      cost_price: p.cost_price != null ? String(p.cost_price) : '',
      current_stock: String(p.current_stock),
      min_stock: String(p.min_stock),
      track_stock: p.track_stock,
      active: p.active,
      sellable: p.sellable ?? true,
      show_on_menu: p.show_on_menu ?? true,
      lock_after_production: p.lock_after_production ?? false,
      options: p.option_group_id ? [] : (p.product_options ?? []).map((o) => o.label),
      variants: (p.product_variants ?? []).map((v) => ({ name: v.name, price: String(v.price), prep_flow: v.prep_flow ?? '', description: v.description ?? '', min_grill: v.prep_minutes_grill ? String(v.prep_minutes_grill) : '', min_kitchen: v.prep_minutes_kitchen ? String(v.prep_minutes_kitchen) : '', template_id: v.template_id ?? '' })),
      min_grill: p.prep_minutes_grill ? String(p.prep_minutes_grill) : '',
      min_kitchen: p.prep_minutes_kitchen ? String(p.prep_minutes_kitchen) : '',
      template_id: p.template_id ?? '',
      option_group_id: p.option_group_id ?? '',
      description: p.description ?? '',
      prep_sector: p.prep_sector ?? '',
      prep_flow: p.prep_flow ?? 'none',
    });
    setOptionDraft('');
    setError(null);
    setModalOpen(true);
  }

  const [catalog, setCatalog] = useState<Side[]>([]);
  const [templates, setTemplates] = useState<VariationTemplate[]>([]);
  const [groups, setGroups] = useState<OptionGroup[]>([]);
  useEffect(() => {
    if (!modalOpen) return;
    listSides().then(setCatalog).catch(() => setCatalog([]));
    listTemplates(false).then(setTemplates).catch(() => setTemplates([]));
    listOptionGroups(false).then(setGroups).catch(() => setGroups([]));
  }, [modalOpen]);

  // A categoria define o que o produto pode usar (sem categoria: só o básico)
  const cat = categories.find((c) => c.id === form.category_id);
  const feat = {
    variants: cat ? !!cat.uses_price_variants : true,
    sides: !!cat?.uses_sides,
    group: !!cat?.uses_option_group,
    itemOptions: cat ? !!cat.uses_item_options : true,
    grill: cat ? !!cat.uses_grill : true,
    kitchen: cat ? !!cat.uses_kitchen : true,
  };
  const flows = (Object.keys(PREP_FLOW_LABELS) as PrepFlow[]).filter((k) =>
    k === 'none' || (k === 'grill' && feat.grill) || (k === 'kitchen' && feat.kitchen) || (k === 'grill_kitchen' && feat.grill && feat.kitchen));
  const catTemplates = feat.sides ? templates.filter((t) => t.category_ids.includes(form.category_id)) : [];
  const catGroups = feat.group ? groups.filter((g) => g.category_ids.includes(form.category_id)) : [];

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const name = form.name.trim();
    if (!name) return setError('Informe o nome do produto');
    if (!form.prep_sector) return setError('Informe o setor de direcionamento');
    if (!flows.includes(form.prep_flow)) return setError(`A categoria "${cat?.name}" não permite o fluxo "${PREP_FLOW_LABELS[form.prep_flow]}"`);
    if (feat.group && form.option_group_id && !catGroups.some((g) => g.id === form.option_group_id)) return setError('O grupo de opções escolhido não é compatível com a categoria');
    const mins = (t: string) => { const n = parseInt(t, 10); return Number.isFinite(n) && n > 0 ? Math.min(240, n) : null; };
    const variants = form.variants
      .map((v) => ({ name: v.name.trim(), price: parseMoney(v.price), prep_flow: v.prep_flow || null, template_id: (feat.sides && v.template_id) || null, description: v.description.trim() || null, prep_minutes_grill: mins(v.min_grill), prep_minutes_kitchen: mins(v.min_kitchen) }))
      .filter((v) => v.name || !isNaN(v.price));
    for (const v of variants) {
      if (!v.name) return setError('Informe o nome de todas as variações');
      if (isNaN(v.price) || v.price < 0) return setError(`Preço inválido na variação "${v.name}"`);
      if (v.template_id && !catTemplates.some((t) => t.id === v.template_id)) return setError(`A variação de acompanhamentos de "${v.name}" não é compatível com a categoria`);
      if (v.prep_flow && !flows.includes(v.prep_flow as PrepFlow)) return setError(`A categoria não permite o fluxo escolhido em "${v.name}"`);
    }
    if (new Set(variants.map((v) => v.name.toLowerCase())).size !== variants.length) {
      return setError('Há variações com o mesmo nome');
    }
    // Com variações, o preço base do produto é o da primeira variação.
    const salePrice = variants.length > 0 ? variants[0].price : parseMoney(form.sale_price);
    if (isNaN(salePrice) || salePrice < 0) return setError('Informe um preço de venda válido');
    const costPrice = form.cost_price.trim() ? parseFloat(form.cost_price.replace(',', '.')) : null;
    if (costPrice != null && (isNaN(costPrice) || costPrice < 0)) return setError('Custo inválido');
    const stock = parseFloat(form.current_stock.replace(',', '.')) || 0;
    const minStock = parseFloat(form.min_stock.replace(',', '.')) || 0;

    const payload = {
      name,
      template_id: feat.sides && variants.length === 0 && form.template_id ? form.template_id : null,
      option_group_id: feat.group && form.option_group_id ? form.option_group_id : null,
      category_id: form.category_id || null,
      unit: form.unit,
      sale_price: salePrice,
      cost_price: costPrice,
      min_stock: minStock,
      track_stock: form.track_stock,
      active: form.active,
      sellable: form.sellable,
      show_on_menu: form.sellable && form.show_on_menu,
      lock_after_production: form.prep_flow !== 'none' && form.lock_after_production,
      prep_sector: form.prep_sector,
      prep_flow: form.prep_flow,
      description: form.description.trim() || null,
      prep_minutes_grill: feat.grill && ['grill', 'grill_kitchen'].includes(form.prep_flow) ? mins(form.min_grill) : null,
      prep_minutes_kitchen: feat.kitchen && ['kitchen', 'grill_kitchen'].includes(form.prep_flow) ? mins(form.min_kitchen) : null,
    };

    setSaving(true);
    try {
      const pending = !feat.itemOptions ? [] : optionDraft.trim() ? [...form.options, optionDraft.trim()] : form.options;
      let productId: string;
      if (editing) {
        await updateProduct(editing.id, payload);
        productId = editing.id;
      } else {
        productId = (await createProduct({ ...payload, current_stock: 0 })).id;
        // Estoque inicial entra como movimentação de entrada (fica no histórico)
        if (form.track_stock && stock > 0) {
          await registerStockMovement({
            product: { id: productId, current_stock: 0 } as Product,
            type: 'in', quantity: stock, description: 'Estoque inicial (cadastro do produto)', userId: '', allowNegative: false,
          });
        }
      }
      const before = (editing?.product_options ?? []).map((o) => o.label).join('|');
      if (pending.join('|') !== before) await setProductOptions(productId, pending);
      const beforeVariants = (editing?.product_variants ?? []).map((v) => `${v.name}:${Number(v.price)}:${v.prep_flow ?? ''}:${v.template_id ?? ''}:${v.description ?? ''}:${v.prep_minutes_grill ?? ''}:${v.prep_minutes_kitchen ?? ''}`).join('|');
      if (variants.map((v) => `${v.name}:${v.price}:${v.prep_flow ?? ''}:${v.template_id ?? ''}:${v.description ?? ''}:${v.prep_minutes_grill ?? ''}:${v.prep_minutes_kitchen ?? ''}`).join('|') !== beforeVariants) {
        await setProductVariants(productId, variants);
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar produto');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(p: Product) {
    if (!confirm(`Remover o produto "${p.name}"? O histórico de vendas será preservado.`)) return;
    try {
      await softDeleteProduct(p.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover produto');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar produto…"
            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 pl-9 pr-3 py-2.5 text-sm text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="accent-orange-600" />
          Mostrar inativos
        </label>
        <Button variant="secondary" onClick={() => setBulkOpen(true)}><Tags size={16} /> Variações em massa</Button>
        <Button onClick={openCreate}><Plus size={16} /> Novo produto</Button>
      </div>

      {error && !modalOpen && (
        <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400 px-4 py-2.5 text-sm">{error}</div>
      )}

      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-zinc-500">
            <Loader2 className="animate-spin mr-2" size={18} /> Carregando…
          </div>
        ) : visible.length === 0 ? (
          <p className="text-sm text-zinc-500 text-center py-16">Nenhum produto cadastrado.</p>
        ) : (
          <>
          {/* Celular: cartões com todas as ações visíveis */}
          <div className="sm:hidden divide-y divide-zinc-100 dark:divide-zinc-800">
            {visible.map((p) => {
              const low = p.track_stock && p.current_stock <= p.min_stock;
              return (
                <div key={p.id} className="px-4 py-3">
                  <div className="flex items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold leading-snug text-zinc-900 dark:text-white">
                        {p.name}
                        {p.sellable === false && <span className="ml-1.5 rounded bg-zinc-200 dark:bg-zinc-700 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-600 dark:text-zinc-300">Só estoque</span>}
                        {p.sellable !== false && p.show_on_menu === false && <span className="ml-1.5 rounded bg-zinc-200 dark:bg-zinc-700 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-600 dark:text-zinc-300">Fora do cardápio</span>}
                      </p>
                      <p className="text-xs text-zinc-500">
                        {p.product_categories?.name ?? 'Sem categoria'}
                        {p.prep_flow && p.prep_flow !== 'none' && <> · {PREP_FLOW_LABELS[p.prep_flow]}</>}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${p.active ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400' : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300'}`}>
                      {p.active ? 'Ativo' : 'Inativo'}
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm text-zinc-800 dark:text-zinc-200">
                    {(p.product_variants?.length ?? 0) > 0 ? (
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                        {p.product_variants!.map((v) => (
                          <span key={v.id} className="whitespace-nowrap"><span className="text-zinc-500">{v.name}:</span> <b>{formatCurrency(v.price)}</b></span>
                        ))}
                      </div>
                    ) : <b>{formatCurrency(p.sale_price)}</b>}
                  </div>
                  <div className="mt-2 flex items-center gap-1">
                    <span className={`flex-1 text-xs ${low ? 'font-semibold text-amber-600' : 'text-zinc-500'}`}>
                      {p.track_stock ? <>Estoque: {p.current_stock} {p.unit}{low && ' ⚠'}</> : 'Estoque: não controla'}
                    </span>
                    <button onClick={() => setStockProduct(p)} className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" title="Estoque"><Boxes size={18} /></button>
                    <button onClick={() => openEdit(p)} className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" title="Editar"><Pencil size={18} /></button>
                    <button onClick={() => handleDelete(p)} className="p-2 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30" title="Remover"><Trash2 size={18} /></button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-zinc-50 dark:bg-zinc-800/60 text-left text-zinc-500 dark:text-zinc-400">
                  <th className="px-4 py-3 font-medium">Produto</th>
                  <th className="px-4 py-3 font-medium hidden md:table-cell">Categoria</th>
                  <th className="px-4 py-3 font-medium hidden lg:table-cell">Setor</th>
                  <th className="px-4 py-3 font-medium">Preço</th>
                  <th className="px-4 py-3 font-medium hidden sm:table-cell">Estoque</th>
                  <th className="px-4 py-3 font-medium">Situação</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {visible.map((p) => {
                  const low = p.track_stock && p.current_stock <= p.min_stock;
                  return (
                    <tr key={p.id} className="text-zinc-800 dark:text-zinc-200">
                      <td className="px-4 py-3 font-medium">
                        {p.name}
                        {p.sellable === false && <span className="ml-2 rounded bg-zinc-200 dark:bg-zinc-700 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-600 dark:text-zinc-300">Só estoque</span>}
                        {p.sellable !== false && p.show_on_menu === false && <span className="ml-2 rounded bg-zinc-200 dark:bg-zinc-700 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-600 dark:text-zinc-300">Fora do cardápio</span>}
                        {(p.product_options?.length ?? 0) > 0 && (
                          <span className="block text-xs font-normal text-zinc-500 truncate max-w-[16rem]">
                            {p.product_options!.map((o) => o.label).join(' · ')}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell text-zinc-500">{p.product_categories?.name ?? '—'}</td>
                      <td className="px-4 py-3 hidden lg:table-cell text-zinc-500">
                        {p.prep_sector ? PREP_SECTOR_LABELS[p.prep_sector] : '—'}
                        {p.prep_flow && p.prep_flow !== 'none' && (
                          <span className="block text-xs">{PREP_FLOW_LABELS[p.prep_flow]}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {(p.product_variants?.length ?? 0) > 0 ? (
                          <div className="space-y-0.5">
                            {p.product_variants!.map((v) => (
                              <div key={v.id} className="whitespace-nowrap text-xs">
                                <span className="text-zinc-500">{v.name}:</span> <span className="font-semibold">{formatCurrency(v.price)}</span>
                              </div>
                            ))}
                          </div>
                        ) : formatCurrency(p.sale_price)}
                      </td>
                      <td className="px-4 py-3 hidden sm:table-cell">
                        {!p.track_stock ? (
                          <span className="text-zinc-400">Não controla</span>
                        ) : (
                          <span className={low ? 'text-amber-600 font-semibold' : ''}>
                            {p.current_stock} {p.unit}
                            {low && ' ⚠'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${p.active ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400' : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300'}`}>
                          {p.active ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <button onClick={() => setStockProduct(p)} className="p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500" title="Estoque: movimentar e histórico">
                            <Boxes size={16} />
                          </button>
                          <button onClick={() => openEdit(p)} className="p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500" title="Editar">
                            <Pencil size={16} />
                          </button>
                          <button onClick={() => handleDelete(p)} className="p-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/30 text-red-500" title="Remover">
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      <StockModal product={stockProduct} onClose={() => setStockProduct(null)} onChanged={() => { void load(); }} />
      <BulkVariantsModal open={bulkOpen} onClose={() => setBulkOpen(false)} products={products}
        onSaved={(msg) => { setNotice(msg); void load(); window.setTimeout(() => setNotice(null), 4000); }} />
      {notice && (
        <div className="fixed bottom-4 right-4 z-50 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-lg">{notice}</div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Editar produto' : 'Novo produto'} wide>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input label="Nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <Textarea label="O que acompanha / descrição" rows={2} maxLength={300} value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Ex.: mandioca, farofa e vinagrete" hint="Aparece ao lançar na comanda, nos painéis de produção e no cardápio online" />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Select label="Categoria" value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                hint="A categoria define quais configurações o produto usa">
                <option value="">Sem categoria</option>
                {categories.filter((c) => c.active !== false || c.id === form.category_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              {cat && (
                <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 px-2.5 py-2 text-xs text-zinc-600 dark:text-zinc-300">
                  <Info size={13} className="mt-0.5 shrink-0 text-orange-500" />
                  <span>{cat.name} usa: {[feat.variants && 'faixas de preço', feat.sides && 'acompanhamentos', feat.group && 'ponto da carne', feat.itemOptions && 'opções do item', feat.grill && 'churrasqueira', feat.kitchen && 'cozinha'].filter(Boolean).join(', ') || 'só o básico'}.
                    Ajuste em <b>Configurar produtos → Categorias</b>.</span>
                </p>
              )}
            </div>
            <div className="space-y-4">
              <Select label="Unidade de medida" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </Select>
              <Select label="Setor de direcionamento *" value={form.prep_sector} required
                onChange={(e) => setForm({ ...form, prep_sector: e.target.value as PrepSector })}
                hint="Para onde o item vai ao ser lançado na comanda">
                <option value="" disabled>Selecione…</option>
                {(Object.keys(PREP_SECTOR_LABELS) as PrepSector[]).map((k) => (
                  <option key={k} value={k}>{PREP_SECTOR_LABELS[k]}</option>
                ))}
              </Select>
              <Select label="Fluxo de produção *" value={form.prep_flow}
                onChange={(e) => setForm({ ...form, prep_flow: e.target.value as PrepFlow })}
                hint="Quais setores preparam o item. Sem produção = só identificação (ex.: bebidas)">
                {flows.map((k) => (
                  <option key={k} value={k}>{PREP_FLOW_LABELS[k]}</option>
                ))}
                {!flows.includes(form.prep_flow) && <option value={form.prep_flow} disabled>{PREP_FLOW_LABELS[form.prep_flow]} (não permitido)</option>}
              </Select>
              {form.prep_flow !== 'none' && (
                <div className="grid grid-cols-2 gap-3">
                  {feat.grill && ['grill', 'grill_kitchen'].includes(form.prep_flow) && (
                    <Input label="Tempo na churrasqueira (min)" type="number" min="1" max="240" inputMode="numeric" value={form.min_grill}
                      onChange={(e) => setForm({ ...form, min_grill: e.target.value })} placeholder="ex.: 8" />
                  )}
                  {feat.kitchen && ['kitchen', 'grill_kitchen'].includes(form.prep_flow) && (
                    <Input label="Tempo na cozinha (min)" type="number" min="1" max="240" inputMode="numeric" value={form.min_kitchen}
                      onChange={(e) => setForm({ ...form, min_kitchen: e.target.value })} placeholder="ex.: 5" />
                  )}
                  <p className="col-span-2 -mt-1 text-xs text-zinc-500">Tempo estimado de cada etapa, contado a partir de "Iniciar". As variações podem ter tempos próprios.</p>
                </div>
              )}
              <label className={`flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300 ${form.prep_flow === 'none' ? 'opacity-50' : ''}`}>
                <input type="checkbox" checked={form.prep_flow !== 'none' && form.lock_after_production} disabled={form.prep_flow === 'none'}
                  onChange={(e) => setForm({ ...form, lock_after_production: e.target.checked })} className="mt-0.5 accent-orange-600" />
                <span>Não permitir cancelar depois que a produção começar
                  <span className="block text-xs text-zinc-500">Após "Iniciar" na churrasqueira/cozinha, o item não pode ser removido da comanda.</span>
                </span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Input label={form.variants.length > 0 ? 'Preço de venda (definido pelas variações)' : 'Preço de venda (R$)'}
              type="number" step="0.01" min="0"
              value={form.variants.length > 0 ? (form.variants[0]?.price ?? '') : form.sale_price}
              onChange={(e) => setForm({ ...form, sale_price: e.target.value })}
              required={form.variants.length === 0} disabled={form.variants.length > 0} />
            <Input label="Custo (opcional, R$)" type="number" step="0.01" min="0" value={form.cost_price}
              onChange={(e) => setForm({ ...form, cost_price: e.target.value })} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            {editing ? (
              <div>
                <Input label="Saldo atual (somente leitura)" value={`${form.current_stock} ${form.unit}`} disabled
                  hint="Altere pelo botão Estoque, com entrada, saída ou ajuste" />
                <button type="button" onClick={() => { const p = editing; setModalOpen(false); setStockProduct(p); }}
                  className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline">
                  <Boxes size={13} /> Movimentar estoque
                </button>
              </div>
            ) : (
              <Input label="Estoque inicial" type="number" step="0.001" min="0" value={form.current_stock}
                onChange={(e) => setForm({ ...form, current_stock: e.target.value })} disabled={!form.track_stock}
                hint="Registrado como entrada no histórico" />
            )}
            <Input label="Estoque mínimo" type="number" step="0.001" value={form.min_stock}
              onChange={(e) => setForm({ ...form, min_stock: e.target.value })} disabled={!form.track_stock} />
          </div>

          {(feat.group || (feat.sides && form.variants.length === 0)) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {feat.group && (
                <div>
                  <Select label="Grupo de opções (ponto da carne)" value={form.option_group_id} onChange={(e) => setForm({ ...form, option_group_id: e.target.value })}>
                    <option value="">Sem ponto da carne</option>
                    {catGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </Select>
                  {(() => {
                    const g = catGroups.find((x) => x.id === form.option_group_id);
                    if (form.option_group_id && !g) return <p className="mt-1 text-xs text-red-600">O grupo vinculado está inativo ou não é compatível — escolha outro.</p>;
                    return g ? <p className="mt-1 flex items-center gap-1 text-xs text-zinc-500"><Beef size={12} /> {g.items.join(' / ')}{g.required ? ' · obrigatório' : ' · opcional'}{g.default_option ? ` · padrão: ${g.default_option}` : ''}</p> : null;
                  })()}
                </div>
              )}
              {feat.sides && form.variants.length === 0 && (
                <div>
                  <Select label="Variação (acompanhamentos)" value={form.template_id} onChange={(e) => setForm({ ...form, template_id: e.target.value })}>
                    <option value="">Sem acompanhamentos</option>
                    {catTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </Select>
                  {form.template_id && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-zinc-500"><Salad size={12} />
                      {templateSummary(catTemplates.find((t) => t.id === form.template_id), catalog) || 'Variação inativa ou incompatível — escolha outra.'}</p>
                  )}
                </div>
              )}
            </div>
          )}

          {(feat.variants || form.variants.length > 0) && (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 p-3 space-y-2.5">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                <Tags size={15} className="text-orange-500" /> Faixas de preço
              </p>
              <p className="text-xs text-zinc-500 mt-0.5">
                Cada faixa tem preço, produção e tempo próprios e é escolhida ao lançar na comanda (ex.: Avulso / Simples / Completo).{feat.sides && ' Os acompanhamentos vêm da variação escolhida em cada faixa.'} Deixe vazio se o produto tem preço único.
              </p>
            </div>
            {form.variants.map((v, idx) => (
              <VariantEditor key={idx} variant={v} productFlow={form.prep_flow} flows={flows} usesGrill={feat.grill} usesKitchen={feat.kitchen}
                templates={feat.sides ? catTemplates : null} catalog={catalog}
                onChange={(patch) => setForm((f) => ({ ...f, variants: f.variants.map((x, i) => (i === idx ? { ...x, ...patch } : x)) }))}
                onRemove={() => setForm((f) => ({ ...f, variants: f.variants.filter((_, i) => i !== idx) }))} />
            ))}
            <div className="flex flex-wrap items-center gap-1.5">
              <Button type="button" variant="secondary" size="sm"
                onClick={() => setForm((f) => ({ ...f, variants: [...f.variants, { name: '', price: '', prep_flow: '', description: '', min_grill: '', min_kitchen: '', template_id: '' }] }))}>
                <Plus size={14} /> Faixa de preço
              </Button>
              {form.variants.length === 0 && (
                <button type="button"
                  onClick={() => setForm((f) => ({ ...f, variants: VARIANT_PRESET.map((name, i) => ({ name, price: i === 0 ? f.sale_price : '', prep_flow: name === 'Simples' ? 'grill_kitchen' : '', description: '', min_grill: '', min_kitchen: '', template_id: '' })) }))}
                  className="rounded-full border border-dashed border-zinc-300 dark:border-zinc-600 px-2 py-0.5 text-xs text-zinc-500 hover:border-orange-400 hover:text-orange-600">
                  + Avulso / Simples / Completo
                </button>
              )}
            </div>
          </div>

          )}

          {(feat.itemOptions || form.options.length > 0) && (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 p-3 space-y-2.5">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                <ListChecks size={15} className="text-orange-500" /> Opções do item
              </p>
              <p className="text-xs text-zinc-500 mt-0.5">
                Escolhidas ao lançar na comanda (ex.: sabor, marca, com gás / sem gás). Ponto da carne é configurado em grupos de opções. Deixe vazio se não houver.
              </p>
            </div>
            {form.options.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {form.options.map((o) => (
                  <span key={o} className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 text-orange-700 dark:text-orange-300 pl-2.5 pr-1 py-0.5 text-xs font-medium">
                    {o}
                    <button type="button" onClick={() => setForm((f) => ({ ...f, options: f.options.filter((x) => x !== o) }))}
                      className="p-0.5 rounded-full hover:bg-orange-500/20" aria-label={`Remover ${o}`}>
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <input
                value={optionDraft}
                onChange={(e) => setOptionDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addOptions([optionDraft]); setOptionDraft(''); }
                }}
                placeholder="Digite uma opção e tecle Enter"
                className="flex-1 rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-1.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
              <Button type="button" variant="secondary" size="sm" onClick={() => { addOptions([optionDraft]); setOptionDraft(''); }} disabled={!optionDraft.trim()}>
                Adicionar
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-zinc-400">Modelos:</span>
              {OPTION_PRESETS.map((p) => (
                <button key={p.name} type="button" onClick={() => addOptions(p.options)}
                  className="rounded-full border border-dashed border-zinc-300 dark:border-zinc-600 px-2 py-0.5 text-xs text-zinc-500 hover:border-orange-400 hover:text-orange-600">
                  + {p.name}
                </button>
              ))}
            </div>
          </div>

          )}

          <div className="flex flex-col gap-2 pt-1">
            <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
              <input type="checkbox" checked={form.track_stock} onChange={(e) => setForm({ ...form, track_stock: e.target.checked })} className="accent-orange-600" />
              Controlar estoque deste produto
            </label>
            <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="accent-orange-600" />
              Produto ativo
            </label>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 p-3 space-y-2">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Onde o produto aparece</p>
            <label className="flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300">
              <input type="checkbox" checked={form.sellable} onChange={(e) => setForm({ ...form, sellable: e.target.checked })} className="mt-0.5 accent-orange-600" />
              <span>Vender este produto <span className="block text-xs text-zinc-500">Aparece na mesa para lançar. Desmarque para itens só de controle de estoque (insumos).</span></span>
            </label>
            <label className={`flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300 ${form.sellable ? '' : 'opacity-50'}`}>
              <input type="checkbox" checked={form.sellable && form.show_on_menu} disabled={!form.sellable}
                onChange={(e) => setForm({ ...form, show_on_menu: e.target.checked })} className="mt-0.5 accent-orange-600" />
              <span>Mostrar no cardápio online
                <span className="block text-xs text-zinc-500">Sem estoque, continua aparecendo como "Indisponível".</span>
              </span>
            </label>
          </div>

          {error && <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400 px-3 py-2 text-sm">{error}</div>}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancelar</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 size={16} className="animate-spin" />}
              {editing ? 'Salvar alterações' : 'Cadastrar produto'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
