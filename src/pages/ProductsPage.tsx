import { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Search, Loader2, Tags, Boxes, Copy, MoreHorizontal, Check, X } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { moneyText, parseMoney } from '../lib/money';
import { Select } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Toast, type ToastState } from '../components/ui/Toast';
import { formatCurrency } from '../lib/format';
import { BulkVariantsModal } from '../components/products/BulkVariantsModal';
import { ProductForm } from '../components/products/ProductForm';
import { StockModal } from '../components/products/StockModal';
import { listProducts, listCategories, updateProduct, softDeleteProduct } from '../services/productService';
import { PREP_FLOW_LABELS, type Product, type ProductCategory } from '../lib/types';

type StatusFilter = 'all' | 'active' | 'inactive' | 'low';

function Badge({ children }: { children: string }) {
  return <span className="rounded bg-zinc-200 dark:bg-zinc-700 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-600 dark:text-zinc-300">{children}</span>;
}

/** Preço do produto sem faixas: clique para editar na própria linha. */
function InlinePrice({ product, onSave }: { product: Product; onSave: (price: number) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  async function commit() {
    const n = parseMoney(text);
    if (isNaN(n) || n < 0) return;
    if (n === Number(product.sale_price)) return setEditing(false);
    setBusy(true);
    try { await onSave(n); setEditing(false); } finally { setBusy(false); }
  }

  if (!editing) {
    return (
      <button type="button" title="Clique para editar o preço" aria-label="Editar preço"
        onClick={() => { setText(moneyText(product.sale_price)); setEditing(true); }}
        className="rounded px-1.5 py-0.5 -mx-1.5 font-semibold tabular-nums hover:bg-zinc-100 dark:hover:bg-zinc-800">
        {formatCurrency(product.sale_price)}
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <input autoFocus inputMode="decimal" value={text} disabled={busy}
        onChange={(e) => setText(e.target.value.replace(/[^\d,.]/g, ''))}
        onKeyDown={(e) => { if (e.key === 'Enter') void commit(); if (e.key === 'Escape') setEditing(false); }}
        className="w-20 rounded border border-orange-400 bg-white dark:bg-zinc-800 px-1.5 py-0.5 text-right text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-500" />
      <button type="button" onClick={() => void commit()} disabled={busy} aria-label="Salvar preço" className="p-1 rounded text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"><Check size={14} /></button>
      <button type="button" onClick={() => setEditing(false)} aria-label="Cancelar" className="p-1 rounded text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"><X size={14} /></button>
    </span>
  );
}

export function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [toast, setToast] = useState<ToastState | null>(null);

  const [form, setForm] = useState<{ product: Product | null; copy: boolean } | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [stockProduct, setStockProduct] = useState<Product | null>(null);
  const [toDelete, setToDelete] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);

  const showError = (err: unknown, fallback: string) => setToast({ type: 'error', message: err instanceof Error ? err.message : fallback });

  async function load() {
    try {
      const [ps, cs] = await Promise.all([listProducts(true), listCategories()]);
      setProducts(ps);
      setCategories(cs);
    } catch (err) {
      showError(err, 'Erro ao carregar produtos');
    } finally {
      setLoading(false);
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => !p.deleted_at)
      .filter((p) => !categoryFilter || (categoryFilter === 'none' ? !p.category_id : p.category_id === categoryFilter))
      .filter((p) => status === 'all' || (status === 'active' && p.active) || (status === 'inactive' && !p.active)
        || (status === 'low' && p.track_stock && p.current_stock <= p.min_stock))
      .filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [products, search, categoryFilter, status]);

  async function toggleActive(p: Product) {
    try {
      await updateProduct(p.id, { active: !p.active });
      setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, active: !p.active } : x)));
    } catch (err) { showError(err, 'Erro ao atualizar produto'); }
  }

  async function savePrice(p: Product, price: number) {
    try {
      await updateProduct(p.id, { sale_price: price });
      setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, sale_price: price } : x)));
    } catch (err) { showError(err, 'Erro ao atualizar preço'); throw err; }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await softDeleteProduct(toDelete.id);
      setToDelete(null);
      setToast({ type: 'success', message: 'Produto removido' });
      await load();
    } catch (err) { showError(err, 'Erro ao remover produto'); } finally { setDeleting(false); }
  }

  const filtered = search || categoryFilter || status !== 'all';

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar produto…"
            className="w-full h-10 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 pl-9 pr-3 text-sm text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-orange-500" />
        </div>
        <div className="flex gap-2">
          <Select aria-label="Categoria" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="!h-10 !py-0">
            <option value="">Todas as categorias</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="none">Sem categoria</option>
          </Select>
          <Select aria-label="Situação" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} className="!h-10 !py-0">
            <option value="all">Todos</option>
            <option value="active">Ativos</option>
            <option value="inactive">Inativos</option>
            <option value="low">Estoque baixo</option>
          </Select>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setBulkOpen(true)}><Tags size={16} /> Faixas de preço em massa</Button>
          <Button onClick={() => setForm({ product: null, copy: false })}><Plus size={16} /> Novo produto</Button>
        </div>
      </div>

      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-zinc-500"><Loader2 className="animate-spin mr-2" size={18} /> Carregando…</div>
        ) : visible.length === 0 ? (
          <div className="text-center py-16 space-y-3">
            <p className="text-sm text-zinc-500">{filtered ? 'Nenhum produto com esses filtros.' : 'Nenhum produto cadastrado.'}</p>
            {filtered
              ? <Button variant="outline" size="sm" onClick={() => { setSearch(''); setCategoryFilter(''); setStatus('all'); }}>Limpar filtros</Button>
              : <Button size="sm" onClick={() => setForm({ product: null, copy: false })}><Plus size={14} /> Cadastrar o primeiro produto</Button>}
          </div>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {visible.map((p) => {
              const low = p.track_stock && p.current_stock <= p.min_stock;
              const variants = p.product_variants ?? [];
              return (
                <li key={p.id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-zinc-800 dark:text-zinc-200 ${p.active ? '' : 'opacity-60'}`}>
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-semibold leading-snug">
                      {p.name}
                      {p.sellable === false && <span className="ml-2"><Badge>Só estoque</Badge></span>}
                      {p.sellable !== false && p.show_on_menu === false && <span className="ml-2"><Badge>Fora do cardápio</Badge></span>}
                    </p>
                    <p className="text-xs text-zinc-500 truncate">
                      {p.product_categories?.name ?? 'Sem categoria'}
                      {p.prep_flow && p.prep_flow !== 'none' && <> · {PREP_FLOW_LABELS[p.prep_flow]}</>}
                      {(p.product_options?.length ?? 0) > 0 && <> · {p.product_options!.map((o) => o.label).join(' / ')}</>}
                    </p>
                  </div>

                  <div className="basis-44 text-sm">
                    {variants.length > 0 ? (
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                        {variants.map((v) => (
                          <span key={v.id} className="whitespace-nowrap"><span className="text-zinc-500">{v.name}:</span> <b>{formatCurrency(v.price)}</b></span>
                        ))}
                      </div>
                    ) : <InlinePrice product={p} onSave={(n) => savePrice(p, n)} />}
                  </div>

                  <div className={`basis-28 text-sm ${low ? 'font-semibold text-amber-600' : 'text-zinc-600 dark:text-zinc-400'}`}>
                    {p.track_stock ? <>{p.current_stock} {p.unit}{low && ' ⚠'}</> : <span className="text-zinc-500 dark:text-zinc-400">Sem controle</span>}
                  </div>

                  <label className="flex items-center gap-2 text-xs text-zinc-500 cursor-pointer select-none" title={p.active ? 'Desativar produto' : 'Ativar produto'}>
                    <input type="checkbox" role="switch" checked={p.active} onChange={() => void toggleActive(p)} className="peer sr-only" />
                    <span aria-hidden className="relative h-5 w-9 rounded-full bg-zinc-300 dark:bg-zinc-600 transition-colors peer-checked:bg-emerald-600 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500 peer-focus-visible:ring-offset-2 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4" />
                    <span className="w-12">{p.active ? 'Ativo' : 'Inativo'}</span>
                  </label>

                  <div className="relative flex items-center gap-1 ml-auto">
                    <Button size="sm" variant="outline" onClick={() => setForm({ product: p, copy: false })}><Pencil size={14} /> Editar</Button>
                    <Button size="sm" variant="ghost" title="Estoque" ariaLabel="Estoque" onClick={() => setStockProduct(p)}><Boxes size={16} /></Button>
                    <Button size="sm" variant="ghost" title="Mais ações" ariaLabel="Mais ações" onClick={() => setMenuFor(menuFor === p.id ? null : p.id)}><MoreHorizontal size={16} /></Button>
                    {menuFor === p.id && (
                      <>
                        <div className="fixed inset-0 z-10" onClick={() => setMenuFor(null)} />
                        <div className="absolute right-0 top-full z-20 mt-1 w-44 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-1 shadow-lg">
                          <button type="button" onClick={() => { setMenuFor(null); setForm({ product: p, copy: true }); }}
                            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"><Copy size={15} /> Duplicar</button>
                          <button type="button" onClick={() => { setMenuFor(null); setToDelete(p); }}
                            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"><Trash2 size={15} /> Remover</button>
                        </div>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {form && (
        <ProductForm
          key={`${form.product?.id ?? 'new'}-${form.copy}`}
          product={form.product}
          copy={form.copy}
          categories={categories}
          onClose={() => setForm(null)}
          onSaved={() => { setForm(null); setToast({ type: 'success', message: 'Produto salvo' }); void load(); }}
          onOpenStock={(p) => { setForm(null); setStockProduct(p); }}
        />
      )}

      <StockModal product={stockProduct} onClose={() => setStockProduct(null)} onChanged={() => { void load(); }} />
      <BulkVariantsModal open={bulkOpen} onClose={() => setBulkOpen(false)} products={products}
        onSaved={(msg) => { setToast({ type: 'success', message: msg }); void load(); }} />

      <Modal open={!!toDelete} onClose={() => !deleting && setToDelete(null)} title="Remover produto">
        {toDelete && (
          <div className="space-y-4">
            <p className="text-sm text-zinc-600 dark:text-zinc-300">
              Remover <b>{toDelete.name}</b>? Ele some das listas e das comandas novas. O histórico de vendas é preservado.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setToDelete(null)} disabled={deleting}>Cancelar</Button>
              <Button variant="danger" onClick={confirmDelete} disabled={deleting}>
                {deleting ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />} Remover
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
