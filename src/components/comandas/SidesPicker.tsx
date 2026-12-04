import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Minus, Plus, Repeat } from 'lucide-react';
import { formatCurrency } from '../../lib/format';
import { sideAvailable } from '../../lib/sides';
import type { ItemSide, Product, ProductSide } from '../../lib/types';

type Choice = { action: 'keep' } | { action: 'remove' } | { action: 'swap'; to: string | null };

/** Personalização dos acompanhamentos ao lançar: manter, retirar ou trocar cada um, e extras. */
export function SidesPicker({ product, variantName, products, quantity, onChange }: {
  product: Product;
  /** Variação escolhida: usa os acompanhamentos dela. */
  variantName?: string | null;
  products: Product[];
  quantity: number;
  /** sides = composição final; valid = false enquanto falta decidir algo (ex.: padrão indisponível). */
  onChange: (sides: ItemSide[] | null, valid: boolean) => void;
}) {
  const all = useMemo(() => (product.product_sides ?? []).filter((s) => (s.variant_name ?? null) === (variantName ?? null)), [product, variantName]);
  const defaults = all.filter((s) => s.is_default);
  const substitutes = all.filter((s) => !s.is_default && s.as_substitute);
  const extrasList = product.allow_extra_sides ? all.filter((s) => s.as_extra) : [];

  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [extras, setExtras] = useState<string[]>([]);
  useEffect(() => { setChoices({}); setExtras([]); }, [product.id, variantName]);

  const ok = (s: ProductSide) => sideAvailable(s, products, quantity);
  const choiceOf = (s: ProductSide): Choice => choices[s.id] ?? { action: 'keep' };

  const result = useMemo(() => {
    const out: ItemSide[] = [];
    let valid = true;
    for (const d of defaults) {
      const c = choiceOf(d);
      if (c.action === 'keep') {
        if (!ok(d)) valid = false;
        out.push({ name: d.name, action: 'keep', price: 0, stock_product_id: d.stock_product_id });
      } else if (c.action === 'remove') {
        out.push({ name: d.name, action: 'remove', price: 0 });
      } else {
        const sub = substitutes.find((s) => s.name === c.to);
        if (!sub || !ok(sub)) { valid = false; continue; }
        out.push({ name: sub.name, action: 'swap', from: d.name, price: Number(sub.swap_price) || 0, stock_product_id: sub.stock_product_id });
      }
    }
    for (const name of extras) {
      const e = extrasList.find((s) => s.name === name);
      if (e && ok(e)) out.push({ name: e.name, action: 'extra', price: Number(e.extra_price) || 0, stock_product_id: e.stock_product_id });
    }
    return { sides: out.length ? out : null, valid };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choices, extras, all, products, quantity]);

  useEffect(() => { onChange(result.sides, result.valid); }, [result, onChange]);

  if (all.length === 0) return null;
  const set = (id: string, c: Choice) => setChoices((m) => ({ ...m, [id]: c }));
  const btn = (active: boolean, tone: 'zinc' | 'red' | 'orange') =>
    `inline-flex items-center gap-1 rounded-lg border-2 px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-30 ${active
      ? tone === 'red' ? 'border-red-500 bg-red-500/10 text-red-700 dark:text-red-300'
        : tone === 'orange' ? 'border-orange-500 bg-orange-500/10 text-orange-700 dark:text-orange-300'
          : 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
      : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-orange-300'}`;

  return (
    <div className="space-y-3">
      {defaults.length > 0 && (
        <div>
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Acompanhamentos</p>
          <div className="space-y-2">
            {defaults.map((d) => {
              const c = choiceOf(d);
              const unavailable = !ok(d);
              return (
                <div key={d.id} className={`rounded-xl border p-2.5 ${unavailable && c.action === 'keep' ? 'border-amber-400 bg-amber-50 dark:bg-amber-500/10' : 'border-zinc-200 dark:border-zinc-700'}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`flex-1 min-w-[6rem] text-sm font-semibold ${c.action === 'remove' ? 'line-through text-zinc-500 dark:text-zinc-400' : 'text-zinc-900 dark:text-white'}`}>{d.name}</span>
                    <button type="button" className={btn(c.action === 'keep', 'zinc')} disabled={unavailable} onClick={() => set(d.id, { action: 'keep' })}>
                      <Check size={13} /> Manter
                    </button>
                    {d.can_remove && (
                      <button type="button" className={btn(c.action === 'remove', 'red')} onClick={() => set(d.id, { action: 'remove' })}>
                        <Minus size={13} /> Retirar
                      </button>
                    )}
                    {d.can_swap && substitutes.length > 0 && (
                      <button type="button" className={btn(c.action === 'swap', 'orange')} onClick={() => set(d.id, { action: 'swap', to: c.action === 'swap' ? c.to : null })}>
                        <Repeat size={13} /> Trocar
                      </button>
                    )}
                  </div>
                  {unavailable && c.action === 'keep' && (
                    <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                      <AlertTriangle size={13} /> {d.name} está indisponível — escolha trocar ou retirar.
                    </p>
                  )}
                  {c.action === 'swap' && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <span className="self-center text-xs text-zinc-500">trocar por:</span>
                      {substitutes.map((s) => {
                        const can = ok(s);
                        return (
                          <button key={s.id} type="button" disabled={!can} onClick={() => set(d.id, { action: 'swap', to: s.name })}
                            title={can ? undefined : 'Indisponível'}
                            className={btn(c.to === s.name, 'orange')}>
                            {s.name}{Number(s.swap_price) > 0 && <span className="font-normal opacity-80">+{formatCurrency(Number(s.swap_price))}</span>}
                            {!can && <span className="font-normal">(indisp.)</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {extrasList.length > 0 && (
        <div>
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Extras</p>
          <div className="flex flex-wrap gap-1.5">
            {extrasList.map((e) => {
              const active = extras.includes(e.name);
              const can = ok(e);
              return (
                <button key={e.id} type="button" disabled={!can && !active}
                  onClick={() => setExtras((x) => (active ? x.filter((n) => n !== e.name) : [...x, e.name]))}
                  className={btn(active, 'orange')}>
                  <Plus size={13} /> {e.name}
                  {Number(e.extra_price) > 0 && <span className="font-normal opacity-80">{formatCurrency(Number(e.extra_price))}</span>}
                  {!can && <span className="font-normal">(indisp.)</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {result.sides && (
        <div className="rounded-lg bg-zinc-100 dark:bg-zinc-800 px-3 py-2 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-1">Composição final</p>
          <SidesSummary sides={result.sides} />
        </div>
      )}
    </div>
  );
}

/** Lista a composição: o que vai no prato, trocas, retiradas e extras. */
export function SidesSummary({ sides, compact = false }: { sides: ItemSide[] | null | undefined; compact?: boolean }) {
  if (!sides || sides.length === 0) return null;
  const shown = compact ? sides.filter((s) => s.action !== 'keep') : sides;
  if (shown.length === 0) return null;
  return (
    <ul className={compact ? 'flex flex-wrap gap-x-2 gap-y-0.5 text-xs' : 'space-y-0.5'}>
      {shown.map((s, i) => (
        <li key={i} className={
          s.action === 'remove' ? 'font-semibold text-red-600 dark:text-red-400'
            : s.action === 'swap' ? 'font-semibold text-orange-600 dark:text-orange-400'
              : s.action === 'extra' ? 'font-semibold text-sky-600 dark:text-sky-400'
                : 'text-zinc-700 dark:text-zinc-200'}>
          {s.action === 'remove' ? `SEM ${s.name}`
            : s.action === 'swap' ? `${s.name} (no lugar de ${s.from})`
              : s.action === 'extra' ? `+ ${s.name} (extra)`
                : (compact ? s.name : `• ${s.name}`)}
          {!compact && s.price > 0 && <span className="ml-1 font-normal text-zinc-500">+{formatCurrency(s.price)}</span>}
        </li>
      ))}
    </ul>
  );
}
