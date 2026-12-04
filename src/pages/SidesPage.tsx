import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Pencil, Plus, Salad, Trash2, X } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { Toast, type ToastState } from '../components/ui/Toast';
import { listProducts } from '../services/productService';
import { createSide, listSides, removeSide, updateSide } from '../services/sidesService';
import type { Product, Side } from '../lib/types';

const inputCls = 'rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500';

/** Catálogo de acompanhamentos: cadastra uma vez e vincula nos produtos. Disponibilidade vale para todos. */
export function SidesPage() {
  const [sides, setSides] = useState<Side[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [name, setName] = useState('');
  const [stock, setStock] = useState('');
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [removing, setRemoving] = useState<Side | null>(null);

  async function load() {
    try {
      const [s, p] = await Promise.all([listSides(), listProducts(true)]);
      setSides(s);
      setProducts(p);
    } catch (e) {
      setToast({ type: 'error', message: e instanceof Error ? e.message : 'Erro ao carregar' });
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, []);

  const stockProducts = products.filter((p) => p.track_stock && !p.deleted_at);
  // Em quais produtos/variações cada acompanhamento está vinculado
  const usage = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of products) {
      if (p.deleted_at) continue;
      for (const s of p.product_sides ?? []) {
        if (!s.side_id) continue;
        const label = s.variant_name ? `${p.name} (${s.variant_name})` : p.name;
        m.set(s.side_id, [...(m.get(s.side_id) ?? []), label]);
      }
    }
    return m;
  }, [products]);

  async function run(fn: () => Promise<void>, ok?: string) {
    try {
      await fn();
      if (ok) setToast({ type: 'success', message: ok });
      await load();
    } catch (e) {
      setToast({ type: 'error', message: e instanceof Error ? e.message : 'Erro' });
    }
  }

  async function add() {
    if (!name.trim()) return;
    setSaving(true);
    await run(() => createSide({ name, stock_product_id: stock || null }), 'Acompanhamento cadastrado');
    setName(''); setStock(''); setSaving(false);
  }

  return (
    <div className="space-y-4 max-w-3xl">
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        Cadastre cada acompanhamento uma vez e use nos pacotes (aba Pacotes).
        Marcar como <b>indisponível</b> aqui vale na hora para todos os produtos.
      </p>

      <div className="flex flex-wrap gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3">
        <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()}
          placeholder="Novo acompanhamento (ex.: Vinagrete)" maxLength={60} className={`${inputCls} flex-1 min-w-[12rem]`} />
        <select value={stock} onChange={(e) => setStock(e.target.value)} className={`${inputCls} w-56`}
          title="Opcional: produto de estoque usado. Quando acabar, fica indisponível na escolha e a venda dá baixa.">
          <option value="">Sem controle de estoque</option>
          {stockProducts.map((p) => <option key={p.id} value={p.id}>Estoque: {p.name}</option>)}
        </select>
        <Button onClick={() => void add()} disabled={saving || !name.trim()}>
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Adicionar
        </Button>
      </div>

      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-zinc-500"><Loader2 className="animate-spin mr-2" size={18} /> Carregando…</div>
        ) : sides.length === 0 ? (
          <p className="py-16 text-center text-sm text-zinc-500"><Salad className="mx-auto mb-2 text-zinc-300" size={32} />Nenhum acompanhamento cadastrado.</p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {sides.map((s) => {
              const used = usage.get(s.id) ?? [];
              const sp = s.stock_product_id ? products.find((p) => p.id === s.stock_product_id) : null;
              const noStock = !!sp && sp.track_stock && Number(sp.current_stock) <= 0;
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                    {editId === s.id ? (
                      <div className="flex gap-1.5">
                        <input autoFocus value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={60} className={`${inputCls} py-1 flex-1`}
                          onKeyDown={(e) => { if (e.key === 'Enter') { void run(() => updateSide(s.id, { name: editName.trim() })); setEditId(null); } if (e.key === 'Escape') setEditId(null); }} />
                        <button type="button" onClick={() => { void run(() => updateSide(s.id, { name: editName.trim() })); setEditId(null); }} className="p-1.5 text-emerald-600" aria-label="Salvar"><Check size={16} /></button>
                        <button type="button" onClick={() => setEditId(null)} className="p-1.5 text-zinc-500 dark:text-zinc-400" aria-label="Cancelar"><X size={16} /></button>
                      </div>
                    ) : (
                      <p className={`font-semibold ${s.available ? 'text-zinc-900 dark:text-white' : 'text-zinc-500 dark:text-zinc-400 line-through'}`}>{s.name}</p>
                    )}
                    <p className="text-xs text-zinc-500 truncate" title={used.join(', ')}>
                      {used.length === 0 ? 'Não vinculado a nenhum produto' : `Em ${used.length} ${used.length === 1 ? 'produto' : 'produtos'}: ${used.slice(0, 3).join(', ')}${used.length > 3 ? '…' : ''}`}
                    </p>
                  </div>
                  <select value={s.stock_product_id ?? ''} onChange={(e) => void run(() => updateSide(s.id, { stock_product_id: e.target.value || null }))}
                    className={`${inputCls} py-2 text-xs min-w-0 flex-1 sm:flex-none sm:w-44`} aria-label="Produto de estoque">
                    <option value="">Sem controle de estoque</option>
                    {stockProducts.map((p) => <option key={p.id} value={p.id}>Estoque: {p.name}</option>)}
                  </select>
                  {noStock && <span className="rounded-full bg-red-100 dark:bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-300">sem estoque</span>}
                  <Button variant={s.available ? 'success' : 'danger'} onClick={() => void run(() => updateSide(s.id, { available: !s.available }), s.available ? ` marcado como indisponível` : ` disponível`)}
                    title="Toque para alternar" pressed={s.available}>
                    {s.available ? 'Disponível' : 'Indisponível'}
                  </Button>
                  <Button variant="ghost" ariaLabel={`Renomear ${s.name}`} onClick={() => { setEditId(s.id); setEditName(s.name); }}><Pencil size={16} /></Button>
                  <Button variant="danger-ghost" ariaLabel={`Remover ${s.name}`} onClick={() => setRemoving(s)}><Trash2 size={16} /></Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}
      <ConfirmModal open={!!removing} title="Remover acompanhamento" danger confirmLabel="Remover" onCancel={() => setRemoving(null)}
        onConfirm={() => { const s = removing; setRemoving(null); if (s) void run(() => removeSide(s.id), 'Acompanhamento removido'); }}>
        Remover <b>{removing?.name}</b>?
        {removing && (usage.get(removing.id) ?? []).length > 0 && <> Ele será desvinculado de: {(usage.get(removing.id) ?? []).join(', ')}.</>}
        {' '}Pedidos já lançados não mudam.
      </ConfirmModal>
    </div>
  );
}
