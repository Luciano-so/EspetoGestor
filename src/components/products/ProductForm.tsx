import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Plus, Loader2, X, ListChecks, Tags, Boxes, Salad, Beef, Info, ChefHat, Package, Store } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input, MoneyInput, Select, Textarea } from '../ui/Input';
import { moneyText, parseMoney } from '../../lib/money';
import { Modal } from '../ui/Modal';
import { Switch } from '../ui/Switch';
import { VariantEditor, templateSummary, type VariantDraft } from './VariantEditor';
import { listOptionGroups, listTemplates } from '../../services/configService';
import { saveProduct } from '../../services/productService';
import { listSides } from '../../services/sidesService';
import {
  PREP_FLOW_LABELS, type OptionGroup, type PrepFlow, type PrepSector, type Product, type ProductCategory, type Side, type VariationTemplate,
} from '../../lib/types';

type Tab = 'basic' | 'prep' | 'stock';

interface FormState {
  name: string;
  category_id: string;
  unit: string;
  price_mode: 'single' | 'tiers';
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
  prep_flow: PrepFlow;
}

const UNITS = ['un', 'kg', 'porção', 'litro', 'dose'];
const OPTION_PRESETS: { name: string; options: string[] }[] = [
  { name: 'Água', options: ['Com gás', 'Sem gás'] },
  { name: 'Temperatura', options: ['Gelada', 'Natural'] },
];
const VARIANT_PRESET = ['Avulso', 'Simples', 'Completo'];
const emptyVariant: VariantDraft = { name: '', price: '', prep_flow: '', description: '', min_grill: '', min_kitchen: '', template_id: '' };

const emptyForm: FormState = {
  name: '', category_id: '', unit: 'un', price_mode: 'single', sale_price: '', cost_price: '', current_stock: '0', min_stock: '0',
  track_stock: true, active: true, sellable: true, show_on_menu: true, lock_after_production: false, options: [], variants: [],
  min_grill: '', min_kitchen: '', template_id: '', option_group_id: '', description: '', prep_flow: 'none',
};

function formFromProduct(p: Product, copy: boolean): FormState {
  const variants = (p.product_variants ?? []).map((v): VariantDraft => ({
    name: v.name, price: moneyText(v.price), prep_flow: v.prep_flow ?? '', description: v.description ?? '',
    min_grill: v.prep_minutes_grill ? String(v.prep_minutes_grill) : '', min_kitchen: v.prep_minutes_kitchen ? String(v.prep_minutes_kitchen) : '',
    template_id: v.template_id ?? '',
  }));
  return {
    name: copy ? `${p.name} (cópia)` : p.name,
    category_id: p.category_id ?? '',
    unit: p.unit,
    price_mode: variants.length > 0 ? 'tiers' : 'single',
    sale_price: moneyText(p.sale_price),
    cost_price: moneyText(p.cost_price),
    current_stock: copy ? '0' : String(p.current_stock),
    min_stock: String(p.min_stock),
    track_stock: p.track_stock,
    active: p.active,
    sellable: p.sellable ?? true,
    show_on_menu: p.show_on_menu ?? true,
    lock_after_production: p.lock_after_production ?? false,
    options: p.option_group_id ? [] : (p.product_options ?? []).map((o) => o.label),
    variants,
    min_grill: p.prep_minutes_grill ? String(p.prep_minutes_grill) : '',
    min_kitchen: p.prep_minutes_kitchen ? String(p.prep_minutes_kitchen) : '',
    template_id: p.template_id ?? '',
    option_group_id: p.option_group_id ?? '',
    description: p.description ?? '',
    prep_flow: p.prep_flow ?? 'none',
  };
}

export function ProductForm({ product, copy = false, categories, onClose, onSaved, onOpenStock }: {
  /** Produto em edição, ou o produto de origem quando for cópia. */
  product: Product | null;
  copy?: boolean;
  categories: ProductCategory[];
  onClose: () => void;
  onSaved: () => void;
  onOpenStock: (p: Product) => void;
}) {
  const editing = product && !copy ? product : null;
  const initial = useMemo(() => (product ? formFromProduct(product, copy) : emptyForm), [product, copy]);
  const [form, setForm] = useState<FormState>(initial);
  const [tab, setTab] = useState<Tab>('basic');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discardAsk, setDiscardAsk] = useState(false);
  const [optionDraft, setOptionDraft] = useState('');

  const [catalog, setCatalog] = useState<Side[]>([]);
  const [templates, setTemplates] = useState<VariationTemplate[]>([]);
  const [groups, setGroups] = useState<OptionGroup[]>([]);
  useEffect(() => {
    listSides().then(setCatalog).catch(() => setCatalog([]));
    listTemplates(false).then(setTemplates).catch(() => setTemplates([]));
    listOptionGroups(false).then(setGroups).catch(() => setGroups([]));
  }, []);

  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));
  const dirty = JSON.stringify(form) !== JSON.stringify(initial) || optionDraft.trim() !== '';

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
  const showPrepTab = flows.length > 1 || form.prep_flow !== 'none';
  const tiers = form.price_mode === 'tiers';
  const catTemplates = feat.sides ? templates.filter((t) => t.category_ids.includes(form.category_id)) : [];
  const catGroups = feat.group ? groups.filter((g) => g.category_ids.includes(form.category_id)) : [];

  function requestClose() {
    if (saving) return;
    if (dirty) setDiscardAsk(true);
    else onClose();
  }

  function fail(message: string, onTab: Tab): void {
    setError(message);
    setTab(onTab);
  }

  function addOptions(labels: string[]) {
    setForm((f) => {
      const next = [...f.options];
      for (const l of labels.map((x) => x.trim()).filter(Boolean)) {
        if (!next.some((o) => o.toLowerCase() === l.toLowerCase())) next.push(l);
      }
      return { ...f, options: next };
    });
  }

  function setPriceMode(mode: 'single' | 'tiers') {
    if (mode === form.price_mode) return;
    if (mode === 'tiers') set({ price_mode: 'tiers', variants: form.variants.length ? form.variants : [{ ...emptyVariant, price: form.sale_price }] });
    else set({ price_mode: 'single', sale_price: form.variants[0]?.price || form.sale_price, variants: [] });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const name = form.name.trim();
    if (!name) return fail('Informe o nome do produto', 'basic');
    if (!flows.includes(form.prep_flow)) return fail(`A categoria "${cat?.name}" não permite o preparo "${PREP_FLOW_LABELS[form.prep_flow]}"`, 'prep');
    if (feat.group && form.option_group_id && !catGroups.some((g) => g.id === form.option_group_id)) return fail('O grupo de opções escolhido não é compatível com a categoria', 'basic');
    const mins = (t: string) => { const n = parseInt(t, 10); return Number.isFinite(n) && n > 0 ? Math.min(240, n) : null; };
    const variants = tiers
      ? form.variants
        .map((v) => ({ name: v.name.trim(), price: parseMoney(v.price), prep_flow: v.prep_flow || null, template_id: (feat.sides && v.template_id) || null, description: v.description.trim() || null, prep_minutes_grill: mins(v.min_grill), prep_minutes_kitchen: mins(v.min_kitchen) }))
        .filter((v) => v.name || !isNaN(v.price))
      : [];
    if (tiers && variants.length === 0) return fail('Adicione ao menos uma faixa de preço ou volte para preço único', 'basic');
    for (const v of variants) {
      if (!v.name) return fail('Informe o nome de todas as faixas de preço', 'basic');
      if (isNaN(v.price) || v.price < 0) return fail(`Preço inválido na faixa "${v.name}"`, 'basic');
      if (v.template_id && !catTemplates.some((t) => t.id === v.template_id)) return fail(`Os acompanhamentos de "${v.name}" não são compatíveis com a categoria`, 'basic');
      if (v.prep_flow && !flows.includes(v.prep_flow as PrepFlow)) return fail(`A categoria não permite o preparo escolhido em "${v.name}"`, 'basic');
    }
    if (new Set(variants.map((v) => v.name.toLowerCase())).size !== variants.length) return fail('Há faixas de preço com o mesmo nome', 'basic');
    // Com faixas, o preço base do produto é o da primeira faixa.
    const salePrice = variants.length > 0 ? variants[0].price : parseMoney(form.sale_price);
    if (isNaN(salePrice) || salePrice < 0) return fail('Informe um preço de venda válido', 'basic');
    const costPrice = form.cost_price.trim() ? parseMoney(form.cost_price) : null;
    if (costPrice != null && (isNaN(costPrice) || costPrice < 0)) return fail('Custo inválido', 'stock');
    const stock = parseFloat(form.current_stock.replace(',', '.')) || 0;
    const minStock = parseFloat(form.min_stock.replace(',', '.')) || 0;

    // O setor é só identificação: produtos com preparo ficam na cozinha, os demais em "outros".
    const keep = editing?.prep_sector;
    const prepSector: PrepSector = keep && !(keep === 'other' && form.prep_flow !== 'none') ? keep : form.prep_flow !== 'none' ? 'kitchen' : 'other';

    const payload = {
      name,
      template_id: feat.sides && !tiers && form.template_id ? form.template_id : null,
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
      prep_sector: prepSector,
      prep_flow: form.prep_flow,
      description: form.description.trim() || null,
      prep_minutes_grill: feat.grill && ['grill', 'grill_kitchen'].includes(form.prep_flow) ? mins(form.min_grill) : null,
      prep_minutes_kitchen: feat.kitchen && ['kitchen', 'grill_kitchen'].includes(form.prep_flow) ? mins(form.min_kitchen) : null,
    };
    const options = !feat.itemOptions ? [] : optionDraft.trim() ? [...form.options, optionDraft.trim()] : form.options;

    setSaving(true);
    try {
      await saveProduct({ id: editing?.id ?? null, product: payload, options, variants, initialStock: editing ? 0 : form.track_stock ? stock : 0 });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar produto');
    } finally {
      setSaving(false);
    }
  }

  const tabs: { key: Tab; label: string; icon: ReactNode }[] = [
    { key: 'basic', label: 'Básico', icon: <Package size={15} /> },
    ...(showPrepTab ? [{ key: 'prep' as Tab, label: 'Preparo', icon: <ChefHat size={15} /> }] : []),
    { key: 'stock', label: 'Estoque e cardápio', icon: <Store size={15} /> },
  ];

  return (
    <Modal open onClose={requestClose} wide title={editing ? 'Editar produto' : copy ? 'Duplicar produto' : 'Novo produto'}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div role="tablist" className="flex gap-1 border-b border-zinc-200 dark:border-zinc-700 -mt-1">
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
              className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors ${tab === t.key
                ? 'border-orange-600 text-orange-700 dark:text-orange-400'
                : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'}`}>
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {error && <div role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400 px-3 py-2 text-sm">{error}</div>}

        {tab === 'basic' && (
          <div className="space-y-4">
            <div>
              <Select label="Categoria" value={form.category_id} onChange={(e) => set({ category_id: e.target.value })}>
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

            <Input label="Nome" value={form.name} onChange={(e) => set({ name: e.target.value })} required autoFocus={!editing} />
            <Textarea label="O que acompanha / descrição" rows={2} maxLength={300} value={form.description}
              onChange={(e) => set({ description: e.target.value })}
              placeholder="Ex.: mandioca, farofa e vinagrete" hint="Aparece ao lançar na comanda, nos painéis de produção e no cardápio online" />

            {(feat.variants || tiers) && (
              <div className="inline-flex rounded-lg bg-zinc-100 dark:bg-zinc-800 p-0.5 text-sm" role="group" aria-label="Tipo de preço">
                {(['single', 'tiers'] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setPriceMode(m)}
                    className={`rounded-md px-3 py-1.5 font-medium transition-colors ${form.price_mode === m ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-sm' : 'text-zinc-500'}`}>
                    {m === 'single' ? 'Preço único' : 'Faixas de preço'}
                  </button>
                ))}
              </div>
            )}

            {!tiers && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <MoneyInput label="Preço de venda" value={form.sale_price} onChange={(v) => set({ sale_price: v })} required />
                <Select label="Unidade de medida" value={form.unit} onChange={(e) => set({ unit: e.target.value })}>
                  {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </Select>
              </div>
            )}

            {tiers && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 p-3 space-y-2.5">
                <p className="flex items-center gap-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300"><Tags size={15} className="text-orange-500" /> Faixas de preço</p>
                <p className="text-xs text-zinc-500">
                  Cada faixa tem preço, preparo e tempo próprios e é escolhida ao lançar na comanda (ex.: Avulso / Simples / Completo).{feat.sides && ' Os acompanhamentos vêm do pacote escolhido em cada faixa.'}
                </p>
                {form.variants.map((v, idx) => (
                  <VariantEditor key={idx} variant={v} productFlow={form.prep_flow} flows={flows} usesGrill={feat.grill} usesKitchen={feat.kitchen}
                    templates={feat.sides ? catTemplates : null} catalog={catalog}
                    onChange={(patch) => setForm((f) => ({ ...f, variants: f.variants.map((x, i) => (i === idx ? { ...x, ...patch } : x)) }))}
                    onRemove={() => setForm((f) => ({ ...f, variants: f.variants.filter((_, i) => i !== idx) }))} />
                ))}
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setForm((f) => ({ ...f, variants: [...f.variants, { ...emptyVariant }] }))}>
                    <Plus size={14} /> Faixa de preço
                  </Button>
                  {form.variants.length <= 1 && (
                    <Button type="button" variant="ghost" size="sm"
                      onClick={() => setForm((f) => ({ ...f, variants: VARIANT_PRESET.map((n, i) => ({ ...emptyVariant, name: n, price: i === 0 ? f.variants[0]?.price ?? f.sale_price : '' })) }))}>
                      Usar Avulso / Simples / Completo
                    </Button>
                  )}
                </div>
              </div>
            )}

            {(feat.group || (feat.sides && !tiers)) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {feat.group && (
                  <div>
                    <Select label="Ponto da carne" value={form.option_group_id} onChange={(e) => set({ option_group_id: e.target.value })}>
                      <option value="">Sem ponto da carne</option>
                      {catGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </Select>
                    {(() => {
                      const g = catGroups.find((x) => x.id === form.option_group_id);
                      if (form.option_group_id && !g) return <p className="mt-1 text-xs text-red-600">O grupo vinculado está inativo ou não é compatível. Escolha outro.</p>;
                      return g ? <p className="mt-1 flex items-center gap-1 text-xs text-zinc-500"><Beef size={12} /> {g.items.join(' / ')}{g.required ? ' · obrigatório' : ' · opcional'}{g.default_option ? ` · padrão: ${g.default_option}` : ''}</p> : null;
                    })()}
                  </div>
                )}
                {feat.sides && !tiers && (
                  <div>
                    <Select label="Pacote de acompanhamentos" value={form.template_id} onChange={(e) => set({ template_id: e.target.value })}>
                      <option value="">Sem acompanhamentos</option>
                      {catTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </Select>
                    {form.template_id && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-zinc-500"><Salad size={12} />
                        {templateSummary(catTemplates.find((t) => t.id === form.template_id), catalog) || 'Pacote inativo ou incompatível. Escolha outro.'}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {(feat.itemOptions || form.options.length > 0) && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 p-3 space-y-2.5">
                <p className="flex items-center gap-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300"><ListChecks size={15} className="text-orange-500" /> Opções do item</p>
                <p className="text-xs text-zinc-500">Escolhidas ao lançar na comanda (ex.: sabor, marca, com gás / sem gás). Deixe vazio se não houver.</p>
                {form.options.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {form.options.map((o) => (
                      <span key={o} className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 text-orange-700 dark:text-orange-300 pl-2.5 pr-1 py-0.5 text-xs font-medium">
                        {o}
                        <button type="button" onClick={() => setForm((f) => ({ ...f, options: f.options.filter((x) => x !== o) }))}
                          className="p-0.5 rounded-full hover:bg-orange-500/20" aria-label={`Remover ${o}`}><X size={12} /></button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <Input value={optionDraft} onChange={(e) => setOptionDraft(e.target.value)} placeholder="Digite uma opção e tecle Enter"
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addOptions([optionDraft]); setOptionDraft(''); } }} />
                  <Button type="button" variant="outline" onClick={() => { addOptions([optionDraft]); setOptionDraft(''); }} disabled={!optionDraft.trim()}>Adicionar</Button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">Modelos:</span>
                  {OPTION_PRESETS.map((p) => (
                    <button key={p.name} type="button" onClick={() => addOptions(p.options)}
                      className="rounded-full border border-dashed border-zinc-300 dark:border-zinc-600 px-2 py-0.5 text-xs text-zinc-500 hover:border-orange-400 hover:text-orange-600">+ {p.name}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'prep' && (
          <div className="space-y-4">
            <Select label="Onde é preparado" value={form.prep_flow} onChange={(e) => set({ prep_flow: e.target.value as PrepFlow })}
              hint="Define para quais painéis o item vai ao ser enviado. Sem produção = só identificação (ex.: bebidas)">
              {flows.map((k) => <option key={k} value={k}>{PREP_FLOW_LABELS[k]}</option>)}
              {!flows.includes(form.prep_flow) && <option value={form.prep_flow} disabled>{PREP_FLOW_LABELS[form.prep_flow]} (não permitido)</option>}
            </Select>
            {form.prep_flow !== 'none' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {feat.grill && ['grill', 'grill_kitchen'].includes(form.prep_flow) && (
                    <Input label="Tempo na churrasqueira (min)" type="number" min="1" max="240" inputMode="numeric" value={form.min_grill}
                      onChange={(e) => set({ min_grill: e.target.value })} placeholder="ex.: 8" />
                  )}
                  {feat.kitchen && ['kitchen', 'grill_kitchen'].includes(form.prep_flow) && (
                    <Input label="Tempo na cozinha (min)" type="number" min="1" max="240" inputMode="numeric" value={form.min_kitchen}
                      onChange={(e) => set({ min_kitchen: e.target.value })} placeholder="ex.: 5" />
                  )}
                </div>
                <p className="-mt-2 text-xs text-zinc-500">Tempo estimado de cada etapa, contado a partir de "Iniciar". As faixas de preço podem ter tempos próprios.</p>
                <Switch checked={form.lock_after_production} onChange={(v) => set({ lock_after_production: v })}
                  title="Não permitir cancelar depois que a produção começar"
                  hint='Após "Iniciar" na churrasqueira ou cozinha, o item não pode ser removido da comanda.' />
              </>
            )}
          </div>
        )}

        {tab === 'stock' && (
          <div className="space-y-5">
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">Situação</h3>
              <Switch checked={form.active} onChange={(v) => set({ active: v })} title="Produto ativo" hint="Inativo some das telas de lançamento, mas o histórico continua." />
              <Switch checked={form.sellable} onChange={(v) => set({ sellable: v })} title="Vender este produto"
                hint="Aparece na mesa para lançar. Desligue para itens só de controle de estoque (insumos)." />
              <Switch checked={form.sellable && form.show_on_menu} disabled={!form.sellable} onChange={(v) => set({ show_on_menu: v })}
                title="Mostrar no cardápio online" hint='Sem estoque, continua aparecendo como "Indisponível".' />
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">Estoque</h3>
              <Switch checked={form.track_stock} onChange={(v) => set({ track_stock: v })} title="Controlar estoque deste produto" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {editing ? (
                  <div>
                    <Input label="Saldo atual" value={`${form.current_stock} ${form.unit}`} disabled hint="Altere com entrada, saída ou ajuste" />
                    <button type="button" onClick={() => onOpenStock(editing)}
                      className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline"><Boxes size={13} /> Movimentar estoque</button>
                  </div>
                ) : (
                  <Input label="Estoque inicial" inputMode="decimal" value={form.current_stock} onChange={(e) => set({ current_stock: e.target.value.replace(/[^\d,.]/g, '') })}
                    disabled={!form.track_stock} hint="Registrado como entrada no histórico" />
                )}
                <Input label="Estoque mínimo" inputMode="decimal" value={form.min_stock} onChange={(e) => set({ min_stock: e.target.value.replace(/[^\d,.]/g, '') })} disabled={!form.track_stock}
                  hint="Avisa quando o saldo chegar neste valor" />
                <MoneyInput label="Custo (opcional)" value={form.cost_price} onChange={(v) => set({ cost_price: v })} />
              </div>
            </section>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-zinc-200 dark:border-zinc-800 pt-3">
          {discardAsk ? (
            <>
              <span className="mr-auto text-sm text-amber-700 dark:text-amber-400">Descartar as alterações?</span>
              <Button type="button" variant="outline" onClick={() => setDiscardAsk(false)}>Continuar editando</Button>
              <Button type="button" variant="danger" onClick={onClose}>Descartar</Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={requestClose}>Cancelar</Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 size={16} className="animate-spin" />}
                {editing ? 'Salvar alterações' : 'Cadastrar produto'}
              </Button>
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}
