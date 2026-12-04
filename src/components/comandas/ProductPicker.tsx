import { useMemo, useState } from 'react';
import { Loader2, Plus, Search } from 'lucide-react';
import { formatCurrency } from '../../lib/format';
import type { Product } from '../../lib/types';
import { CATEGORY_ORDER, CATEGORY_PLURAL } from './constants';

const categoryOf = (p: Product) => p.product_categories?.name ?? 'Outros';

/** Busca, categorias e grade de produtos para lançar na comanda. */
export function ProductPicker({ products, addingId, onPick }: {
  products: Product[];
  addingId: string | null;
  onPick: (product: Product) => void;
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');

  const categories = useMemo(
    () => [...new Set(products.map(categoryOf))]
      .sort((x, y) => (CATEGORY_ORDER.indexOf(x) + 1 || 99) - (CATEGORY_ORDER.indexOf(y) + 1 || 99) || x.localeCompare(y)),
    [products],
  );
  const q = search.trim().toLowerCase();
  const filtered = products
    .filter((p) => category === 'all' || categoryOf(p) === category)
    .filter((p) => !q || p.name.toLowerCase().includes(q));

  return (
    <section className="flex flex-col min-h-0 min-w-0" aria-label="Produtos">
      <div className="relative mb-2">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar produto…" aria-label="Buscar produto"
          className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 pl-9 pr-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500" />
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {['all', ...categories].map((c) => (
          <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${category === c
              ? 'bg-orange-600 text-white'
              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'}`}>
            {c === 'all' ? 'Todos' : CATEGORY_PLURAL[c] ?? c}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 overflow-y-auto max-h-[42vh] pr-1 thin-scroll content-start">
        {filtered.length === 0 && <p className="col-span-2 py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">Nenhum produto encontrado.</p>}
        {filtered.map((p) => {
          const out = p.track_stock && p.current_stock <= 0;
          const tiers = p.product_variants ?? [];
          return (
            <button key={p.id} type="button" onClick={() => onPick(p)} disabled={addingId !== null || out}
              className="relative text-left rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/40 p-3 hover:border-orange-400 hover:bg-orange-50 dark:hover:bg-orange-500/10 active:scale-[0.98] transition disabled:opacity-40 disabled:cursor-not-allowed">
              <p className="text-sm font-medium leading-snug text-zinc-900 dark:text-white break-words pr-5">{p.name}</p>
              <p className="text-sm font-semibold text-orange-600 dark:text-orange-400 mt-1">
                {tiers.length > 0 ? `a partir de ${formatCurrency(Math.min(...tiers.map((v) => v.price)))}` : formatCurrency(p.sale_price)}
              </p>
              {out && <p className="text-[10px] uppercase text-red-500 mt-0.5">Sem estoque</p>}
              <span className="absolute top-2.5 right-2.5 text-zinc-500 dark:text-zinc-400">
                {addingId === p.id ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
