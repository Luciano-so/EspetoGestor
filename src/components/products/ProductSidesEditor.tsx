import { ArrowDown, ArrowUp, Plus, Salad, X } from 'lucide-react';
import { Button } from '../ui/Button';
import type { Product } from '../../lib/types';

export interface SideDraft {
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

export const newSide = (isDefault: boolean): SideDraft => ({
  name: '', is_default: isDefault, can_remove: true, can_swap: true, as_substitute: true, as_extra: false,
  swap_price: '', extra_price: '', stock_product_id: '', available: true,
});

const PRESET_DEFAULTS = ['Mandioca', 'Salada', 'Farofa de soja', 'Molho'];
const PRESET_OPTIONS = ['Vinagrete', 'Arroz', 'Feijão tropeiro', 'Batata frita'];

const inputCls = 'rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-2.5 py-1.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500';

function Check({ checked, onChange, label, title }: { checked: boolean; onChange: (v: boolean) => void; label: string; title?: string }) {
  return (
    <label className="inline-flex items-center gap-1 text-xs text-zinc-600 dark:text-zinc-300" title={title}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-orange-600" />
      {label}
    </label>
  );
}

/** Cadastro dos acompanhamentos do produto: padrão (vem no prato) e opções (substitutas/extras). */
export function ProductSidesEditor({ sides, onChange, allowExtra, onAllowExtra, stockProducts, embedded = false }: {
  sides: SideDraft[];
  onChange: (next: SideDraft[]) => void;
  allowExtra?: boolean;
  onAllowExtra?: (v: boolean) => void;
  stockProducts: Product[];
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
  const addPreset = (names: string[], isDefault: boolean) => {
    const have = new Set(sides.map((s) => s.name.trim().toLowerCase()));
    onChange([...sides, ...names.filter((n) => !have.has(n.toLowerCase())).map((name) => ({ ...newSide(isDefault), name }))]);
  };

  const groups: { title: string; hint: string; isDefault: boolean }[] = [
    { title: 'Acompanhamentos padrão', hint: 'Vêm no produto. Marque se podem ser retirados e/ou trocados.', isDefault: true },
    { title: 'Opções de troca e extras', hint: 'Não vêm no produto: podem entrar no lugar de um padrão e/ou ser adicionadas como extra.', isDefault: false },
  ];

  return (
    <div className={embedded ? 'space-y-3' : 'rounded-xl border border-zinc-200 dark:border-zinc-700 p-3 space-y-3'}>
      {!embedded && <div>
        <p className="flex items-center gap-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">
          <Salad size={15} className="text-orange-500" /> Acompanhamentos
        </p>
        <p className="text-xs text-zinc-500 mt-0.5">
          Ao lançar, o funcionário pode manter, retirar ou trocar cada acompanhamento (quantos quiser) e adicionar extras.
          Pedidos já lançados guardam a própria composição e não mudam se você alterar aqui.
        </p>
      </div>}

      {groups.map((g) => (
        <div key={g.title} className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{g.title}</p>
          <p className="text-[11px] text-zinc-400 -mt-1">{g.hint}</p>
          {sides.map((s, idx) => s.is_default !== g.isDefault ? null : (
            <div key={idx} className={`space-y-1.5 rounded-lg p-2 ${s.available ? 'bg-zinc-50 dark:bg-zinc-800/40' : 'bg-red-50 dark:bg-red-500/10'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <input value={s.name} onChange={(e) => update(idx, { name: e.target.value })} placeholder="Nome (ex.: Mandioca)" maxLength={60}
                  className={`${inputCls} flex-1 min-w-[8rem]`} />
                <select value={s.stock_product_id} onChange={(e) => update(idx, { stock_product_id: e.target.value })}
                  title="Produto de estoque usado por este acompanhamento (opcional): bloqueia quando acabar e dá baixa na venda"
                  className={`${inputCls} w-40 text-xs`}>
                  <option value="">Sem controle de estoque</option>
                  {stockProducts.map((p) => <option key={p.id} value={p.id}>Estoque: {p.name}</option>)}
                </select>
                <div className="flex">
                  <button type="button" onClick={() => move(idx, -1)} className="p-1 text-zinc-400 hover:text-orange-600" aria-label="Subir"><ArrowUp size={14} /></button>
                  <button type="button" onClick={() => move(idx, 1)} className="p-1 text-zinc-400 hover:text-orange-600" aria-label="Descer"><ArrowDown size={14} /></button>
                  <button type="button" onClick={() => onChange(sides.filter((_, i) => i !== idx))}
                    className="p-1 rounded-lg text-zinc-400 hover:text-red-600" aria-label={`Remover ${s.name}`}><X size={16} /></button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Check checked={s.available} onChange={(v) => update(idx, { available: v })} label="Disponível" title="Desmarque quando acabar" />
                {g.isDefault ? (
                  <>
                    <Check checked={s.can_remove} onChange={(v) => update(idx, { can_remove: v })} label="Pode retirar" />
                    <Check checked={s.can_swap} onChange={(v) => update(idx, { can_swap: v })} label="Pode trocar" />
                  </>
                ) : (
                  <>
                    <Check checked={s.as_substitute} onChange={(v) => update(idx, { as_substitute: v })} label="Substituto" />
                    {s.as_substitute && (
                      <label className="inline-flex items-center gap-1 text-xs text-zinc-500">
                        + R$
                        <input type="number" min="0" step="0.01" inputMode="decimal" value={s.swap_price} onChange={(e) => update(idx, { swap_price: e.target.value })}
                          placeholder="0,00" className={`${inputCls} w-20 py-1 text-xs`} title="Valor adicional ao usar como substituto" />
                      </label>
                    )}
                  </>
                )}
                <Check checked={s.as_extra} onChange={(v) => update(idx, { as_extra: v })} label="Extra" title="Pode ser adicionado a mais" />
                {s.as_extra && (
                  <label className="inline-flex items-center gap-1 text-xs text-zinc-500">
                    + R$
                    <input type="number" min="0" step="0.01" inputMode="decimal" value={s.extra_price} onChange={(e) => update(idx, { extra_price: e.target.value })}
                      placeholder="0,00" className={`${inputCls} w-20 py-1 text-xs`} title="Valor do extra" />
                  </label>
                )}
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" variant="secondary" size="sm" onClick={() => onChange([...sides, newSide(g.isDefault)])}>
              <Plus size={14} /> {g.isDefault ? 'Padrão' : 'Opção'}
            </Button>
            <button type="button" onClick={() => addPreset(g.isDefault ? PRESET_DEFAULTS : PRESET_OPTIONS, g.isDefault)}
              className="rounded-full border border-dashed border-zinc-300 dark:border-zinc-600 px-2 py-0.5 text-xs text-zinc-500 hover:border-orange-400 hover:text-orange-600">
              + {(g.isDefault ? PRESET_DEFAULTS : PRESET_OPTIONS).join(' / ')}
            </button>
          </div>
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
