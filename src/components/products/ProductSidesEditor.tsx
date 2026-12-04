import { ArrowDown, ArrowUp, Salad, X } from 'lucide-react';
import type { Side } from '../../lib/types';

export interface SideDraft {
  side_id: string;
  name: string;
  is_default: boolean;
  can_remove: boolean;
  can_swap: boolean;
  as_substitute: boolean;
  as_extra: boolean;
  swap_price: string;
  extra_price: string;
  stock_product_id: string;
  available: boolean;
}

const fromCatalog = (s: Side, isDefault: boolean): SideDraft => ({
  side_id: s.id, name: s.name, is_default: isDefault, can_remove: true, can_swap: true, as_substitute: !isDefault, as_extra: false,
  swap_price: '', extra_price: '', stock_product_id: s.stock_product_id ?? '', available: true,
});

const inputCls = 'rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-2.5 py-1.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500';

function Check({ checked, onChange, label, title }: { checked: boolean; onChange: (v: boolean) => void; label: string; title?: string }) {
  return (
    <label className="inline-flex items-center gap-1 text-xs text-zinc-600 dark:text-zinc-300" title={title}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-orange-600" />
      {label}
    </label>
  );
}

/** Vincula acompanhamentos do catálogo ao produto/variação: padrão (vem no prato) e opções (substitutas/extras). */
export function ProductSidesEditor({ sides, onChange, allowExtra, onAllowExtra, catalog, embedded = false }: {
  sides: SideDraft[];
  onChange: (next: SideDraft[]) => void;
  allowExtra?: boolean;
  onAllowExtra?: (v: boolean) => void;
  catalog: Side[];
  /** Dentro do cartão da variação: sem moldura e sem cabeçalho. */
  embedded?: boolean;
}) {
  const update = (idx: number, patch: Partial<SideDraft>) => onChange(sides.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  const move = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= sides.length) return;
    const next = [...sides];
    [next[idx], next[j]] = [next[j], next[idx]];
    onChange(next);
  };
  const used = new Set(sides.map((s) => s.side_id));
  const free = catalog.filter((c) => !used.has(c.id));
  const catOf = (id: string) => catalog.find((c) => c.id === id);

  const groups: { title: string; hint: string; isDefault: boolean }[] = [
    { title: 'Acompanhamentos padrão', hint: 'Vêm no produto. Marque se podem ser retirados e/ou trocados.', isDefault: true },
    { title: 'Opções de troca e extras', hint: 'Não vêm no produto: podem entrar no lugar de um padrão e/ou ser adicionadas como extra.', isDefault: false },
  ];

  return (
    <div className={embedded ? 'space-y-3' : 'rounded-xl border border-zinc-200 dark:border-zinc-700 p-3 space-y-3'}>
      {!embedded && (
        <div>
          <p className="flex items-center gap-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">
            <Salad size={15} className="text-orange-500" /> Acompanhamentos
          </p>
          <p className="text-xs text-zinc-500 mt-0.5">
            Escolha do catálogo (menu Acompanhamentos). Ao lançar, o funcionário pode manter, retirar ou trocar cada um e adicionar extras.
          </p>
        </div>
      )}
      {catalog.length === 0 && (
        <p className="rounded-lg bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          Nenhum acompanhamento cadastrado. Cadastre no menu <b>Acompanhamentos</b>.
        </p>
      )}

      {groups.map((g) => (
        <div key={g.title} className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{g.title}</p>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 -mt-1">{g.hint}</p>
          {sides.map((s, idx) => {
            if (s.is_default !== g.isDefault) return null;
            const cat = catOf(s.side_id);
            return (
              <div key={s.side_id} className="rounded-lg bg-zinc-50 dark:bg-zinc-800/40 p-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="min-w-[7rem] flex-1 text-sm font-semibold text-zinc-900 dark:text-white">
                    {cat?.name ?? s.name}
                    {cat && !cat.available && <span className="ml-1.5 rounded bg-red-100 dark:bg-red-500/15 px-1.5 text-[10px] font-bold text-red-700 dark:text-red-300">indisponível</span>}
                  </span>
                  {g.isDefault ? (
                    <>
                      <Check checked={s.can_remove} onChange={(v) => update(idx, { can_remove: v })} label="Pode retirar" />
                      <Check checked={s.can_swap} onChange={(v) => update(idx, { can_swap: v })} label="Pode trocar" />
                    </>
                  ) : (
                    <>
                      <Check checked={s.as_substitute} onChange={(v) => update(idx, { as_substitute: v })} label="Substituto" />
                      {s.as_substitute && (
                        <label className="inline-flex items-center gap-1 text-xs text-zinc-500" title="Valor adicional ao usar como substituto">
                          troca + R$
                          <input type="number" min="0" step="0.01" inputMode="decimal" value={s.swap_price} onChange={(e) => update(idx, { swap_price: e.target.value })}
                            placeholder="0,00" className={`${inputCls} w-20 py-1 text-xs`} />
                        </label>
                      )}
                    </>
                  )}
                  <Check checked={s.as_extra} onChange={(v) => update(idx, { as_extra: v })} label="Extra" title="Pode ser adicionado a mais" />
                  {s.as_extra && (
                    <label className="inline-flex items-center gap-1 text-xs text-zinc-500" title="Valor do extra">
                      extra R$
                      <input type="number" min="0" step="0.01" inputMode="decimal" value={s.extra_price} onChange={(e) => update(idx, { extra_price: e.target.value })}
                        placeholder="0,00" className={`${inputCls} w-20 py-1 text-xs`} />
                    </label>
                  )}
                  <div className="ml-auto flex">
                    <button type="button" onClick={() => move(idx, -1)} className="p-1 text-zinc-500 dark:text-zinc-400 hover:text-orange-600" aria-label="Subir"><ArrowUp size={14} /></button>
                    <button type="button" onClick={() => move(idx, 1)} className="p-1 text-zinc-500 dark:text-zinc-400 hover:text-orange-600" aria-label="Descer"><ArrowDown size={14} /></button>
                    <button type="button" onClick={() => onChange(sides.filter((_, i) => i !== idx))}
                      className="p-1 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-red-600" aria-label={`Desvincular ${s.name}`}><X size={16} /></button>
                  </div>
                </div>
              </div>
            );
          })}
          {free.length > 0 && (
            <select value="" onChange={(e) => { const c = catOf(e.target.value); if (c) onChange([...sides, fromCatalog(c, g.isDefault)]); }}
              className={`${inputCls} w-full text-xs text-zinc-500`}>
              <option value="">+ Vincular {g.isDefault ? 'acompanhamento padrão' : 'opção de troca/extra'}…</option>
              {free.map((c) => <option key={c.id} value={c.id}>{c.name}{c.available ? '' : ' (indisponível)'}</option>)}
            </select>
          )}
        </div>
      ))}

      {onAllowExtra && (
        <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          <input type="checkbox" checked={!!allowExtra} onChange={(e) => onAllowExtra(e.target.checked)} className="accent-orange-600" />
          Permitir adicionar acompanhamentos extras
        </label>
      )}
    </div>
  );
}
