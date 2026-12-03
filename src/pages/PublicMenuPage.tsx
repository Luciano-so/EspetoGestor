import { useEffect, useMemo, useRef, useState } from 'react';
import { Flame, Search, Loader2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatCurrency } from '../lib/format';

interface MenuVariant { name: string; price: number; description: string | null }
interface MenuProduct {
  id: string;
  name: string;
  description: string | null;
  price: number;
  out_of_stock?: boolean;
  variants: MenuVariant[];
  options: string[];
}
interface MenuCategory { name: string; products: MenuProduct[] }
interface Menu { establishment: string; categories: MenuCategory[] }

const CATEGORY_TITLES: Record<string, string> = {
  Espetinho: 'Espetinhos',
  Bebida: 'Bebidas',
  Suco: 'Sucos',
  Sobremesa: 'Sobremesas',
};

function slug(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

/** Nome sem o prefixo da categoria: em "Espetinhos", "Espetinho Frango" vira "Frango". */
function displayName(product: string, category: string): string {
  if (category === 'Espetinho' && /^espetinho\s+/i.test(product)) return product.replace(/^espetinho\s+/i, '');
  return product;
}

function Unavailable() {
  return (
    <span className="ml-1.5 inline-block rounded-full bg-zinc-200 dark:bg-zinc-700 px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-zinc-600 dark:text-zinc-300">
      Indisponível
    </span>
  );
}

/**
 * Quando todos os produtos da categoria têm as mesmas variações (nome + descrição),
 * a explicação aparece uma vez só e cada produto vira uma linha com os preços — como no cardápio impresso.
 */
function sharedVariants(products: MenuProduct[]): MenuVariant[] | null {
  if (products.length < 2) return null;
  const key = (p: MenuProduct) => p.variants.map((v) => `${v.name}|${v.description ?? ''}`).join('#');
  const first = key(products[0]);
  if (!products[0].variants.length || products.some((p) => key(p) !== first)) return null;
  return products[0].variants;
}

/**
 * Cardápio online público (sem login). Os dados vêm da função public_menu(),
 * que expõe apenas produtos ativos, preços, variações, opções e descrições.
 */
export function PublicMenuPage() {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<string | null>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    supabase.rpc('public_menu').then(({ data, error: err }) => {
      if (err || !data) setError('Não foi possível carregar o cardápio. Tente novamente em instantes.');
      else {
        const m = data as Menu;
        setMenu(m);
        document.title = `Cardápio — ${m.establishment}`;
      }
    });
  }, []);

  const categories = useMemo(() => {
    if (!menu) return [];
    const q = query.trim().toLowerCase();
    return menu.categories
      .map((c) => ({
        ...c,
        products: c.products.filter((p) => !q
          || p.name.toLowerCase().includes(q)
          || (p.description ?? '').toLowerCase().includes(q)
          || p.options.some((o) => o.toLowerCase().includes(q))),
      }))
      .filter((c) => c.products.length > 0);
  }, [menu, query]);

  // Destaca a categoria visível ao rolar
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (visible) setActive(visible.target.id);
    }, { rootMargin: '-120px 0px -60% 0px' });
    Object.values(sectionRefs.current).forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [categories]);

  function goTo(name: string) {
    sectionRefs.current[slug(name)]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (error) {
    return (
      <div className="min-h-screen bg-stone-100 dark:bg-zinc-950 flex items-center justify-center p-6 text-center text-zinc-600 dark:text-zinc-400">
        {error}
      </div>
    );
  }
  if (!menu) {
    return (
      <div className="min-h-screen bg-stone-100 dark:bg-zinc-950 flex items-center justify-center text-zinc-500">
        <Loader2 className="animate-spin mr-2" size={20} /> Carregando cardápio…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-100 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {/* Cabeçalho */}
      <header className="relative overflow-hidden bg-zinc-950 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(234,88,12,0.45),transparent_65%)]" aria-hidden />
        <div className="relative mx-auto max-w-2xl px-4 pt-10 pb-6 text-center">
          <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-600 shadow-lg shadow-orange-900/40">
            <Flame size={26} />
          </span>
          <h1 className="text-3xl font-bold tracking-tight" style={{ fontFamily: "'Barlow Condensed', 'Barlow', sans-serif" }}>
            {menu.establishment}
          </h1>
          <p className="mt-1 text-sm text-zinc-400">Cardápio</p>
        </div>
      </header>

      {/* Busca + categorias */}
      <nav className="sticky top-0 z-20 border-b border-zinc-200 dark:border-zinc-800 bg-stone-100/95 dark:bg-zinc-950/95 backdrop-blur">
        <div className="mx-auto max-w-2xl px-4 pt-3 pb-2 space-y-2">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar no cardápio…"
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 pl-9 pr-9 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
            {query && (
              <button onClick={() => setQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400" aria-label="Limpar busca">
                <X size={16} />
              </button>
            )}
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {categories.map((c) => {
              const id = slug(c.name);
              return (
                <button key={c.name} type="button" onClick={() => goTo(c.name)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                    active === id ? 'bg-orange-600 text-white' : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800'}`}>
                  {CATEGORY_TITLES[c.name] ?? c.name}
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-2xl px-4 pb-16">
        {categories.length === 0 && (
          <p className="py-16 text-center text-sm text-zinc-500">Nada encontrado para "{query}".</p>
        )}
        {categories.map((c) => (
          <section key={c.name} id={slug(c.name)} ref={(el) => { sectionRefs.current[slug(c.name)] = el; }}
            className="scroll-mt-32 pt-6">
            <h2 className="mb-3 text-xl font-bold text-orange-600 dark:text-orange-500" style={{ fontFamily: "'Barlow Condensed', 'Barlow', sans-serif" }}>
              {CATEGORY_TITLES[c.name] ?? c.name}
            </h2>
            {(() => {
              const shared = sharedVariants(c.products);
              // Categoria só com itens de preço único (ex.: bebidas): uma lista enxuta
              if (!shared && c.products.every((p) => p.variants.length === 0)) return (
                <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-sm divide-y divide-zinc-100 dark:divide-zinc-800">
                  {c.products.map((p) => (
                    <div key={p.id} className={`flex items-start justify-between gap-3 px-4 py-2.5 ${p.out_of_stock ? 'opacity-50' : ''}`}>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold leading-snug">{displayName(p.name, c.name)}{p.out_of_stock && <Unavailable />}</p>
                        {(p.description || p.options.length > 0) && (
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">
                            {p.description}
                            {p.description && p.options.length > 0 && ' · '}
                            {p.options.length > 0 && <>Opções: {p.options.join(', ')}</>}
                          </p>
                        )}
                      </div>
                      <span className={`shrink-0 whitespace-nowrap text-sm font-bold tabular-nums ${p.out_of_stock ? 'text-zinc-400 line-through' : 'text-orange-600 dark:text-orange-500'}`}>{formatCurrency(p.price)}</span>
                    </div>
                  ))}
                </div>
              );
              if (!shared) return (
            <div className="space-y-3">
                {c.products.map((p) => (
                  <article key={p.id} className={`rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 shadow-sm ${p.out_of_stock ? 'opacity-50' : ''}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold leading-snug">{displayName(p.name, c.name)}{p.out_of_stock && <Unavailable />}</h3>
                        {p.description && <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">{p.description}</p>}
                      </div>
                      {p.variants.length === 0 && (
                        <span className="shrink-0 text-base font-bold tabular-nums text-orange-600 dark:text-orange-500">{formatCurrency(p.price)}</span>
                      )}
                    </div>
  
                    {p.variants.length > 0 && (
                      <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800 border-t border-zinc-100 dark:border-zinc-800">
                        {p.variants.map((v) => (
                          <li key={v.name} className="flex items-start justify-between gap-3 py-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold">{v.name}</p>
                              {v.description && <p className="text-xs text-zinc-500 dark:text-zinc-400">{v.description}</p>}
                            </div>
                            <span className="shrink-0 text-sm font-bold tabular-nums text-orange-600 dark:text-orange-500">{formatCurrency(v.price)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
  
                    {p.options.length > 0 && (
                      <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                        <span className="font-semibold text-zinc-600 dark:text-zinc-300">Opções:</span> {p.options.join(' · ')}
                      </p>
                    )}
                  </article>
                ))}
              </div>
              );
              return (
                <div className="space-y-3">
                  <div className="rounded-2xl bg-orange-50 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/20 p-3 space-y-1">
                    {shared.map((v) => (
                      <p key={v.name} className="text-xs text-zinc-700 dark:text-zinc-300">
                        <span className="font-bold text-orange-700 dark:text-orange-400">{v.name}:</span> {v.description ?? '—'}
                      </p>
                    ))}
                  </div>
                  <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
                    <div className="grid items-center gap-x-2 px-4 py-2 text-[11px] font-bold uppercase tracking-wide text-zinc-500 border-b border-zinc-100 dark:border-zinc-800"
                      style={{ gridTemplateColumns: `minmax(0,1fr) repeat(${shared.length}, 4.25rem)` }}>
                      <span />
                      {shared.map((v) => <span key={v.name} className="text-right">{v.name}</span>)}
                    </div>
                    {c.products.map((p) => (
                      <div key={p.id} className={`border-b last:border-0 border-zinc-100 dark:border-zinc-800 px-4 py-2.5 ${p.out_of_stock ? 'opacity-50' : ''}`}>
                        <div className="grid items-center gap-x-2"
                          style={{ gridTemplateColumns: `minmax(0,1fr) repeat(${shared.length}, 4.25rem)` }}>
                          <span className="text-sm font-semibold leading-snug">{displayName(p.name, c.name)}{p.out_of_stock && <Unavailable />}</span>
                          {shared.map((sv) => {
                            const v = p.variants.find((x) => x.name === sv.name);
                            return (
                              <span key={sv.name} className="text-right text-sm font-bold tabular-nums text-orange-600 dark:text-orange-500">
                                {v ? <span className="whitespace-nowrap">{formatCurrency(v.price)}</span> : '—'}
                              </span>
                            );
                          })}
                        </div>
                        {(p.description || p.options.length > 0) && (
                          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                            {p.description}
                            {p.description && p.options.length > 0 && ' · '}
                            {p.options.length > 0 && <>Opções: {p.options.join(', ')}</>}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </section>
        ))}
        <p className="pt-10 text-center text-xs text-zinc-400">Preços sujeitos a alteração sem aviso prévio.</p>
      </main>
    </div>
  );
}
