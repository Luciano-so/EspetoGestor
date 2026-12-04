import { useState } from 'react';
import { ChevronDown, Clock, Flame, Salad, ChefHat, X } from 'lucide-react';
import { PREP_FLOW_LABELS, type PrepFlow, type Product } from '../../lib/types';
import { ProductSidesEditor, type SideDraft } from './ProductSidesEditor';

export interface VariantDraft {
  name: string;
  price: string;
  prep_flow: PrepFlow | '';
  description: string;
  min_grill: string;
  min_kitchen: string;
  sides: SideDraft[];
}

const field = 'w-full rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-1.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500';
const label = 'block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1';

/** Uma variação: nome e preço, produção (fluxo e tempos) e acompanhamentos que vêm nela. */
export function VariantEditor({ variant, productFlow, stockProducts, onChange, onRemove }: {
  variant: VariantDraft;
  productFlow: PrepFlow;
  stockProducts: Product[];
  onChange: (patch: Partial<VariantDraft>) => void;
  onRemove: () => void;
}) {
  const [sidesOpen, setSidesOpen] = useState(variant.sides.length > 0);
  const flow = variant.prep_flow || productFlow;
  const usesGrill = flow === 'grill' || flow === 'grill_kitchen';
  const usesKitchen = flow === 'kitchen' || flow === 'grill_kitchen';
  const defaults = variant.sides.filter((s) => s.is_default && s.name.trim()).map((s) => s.name.trim());

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/40 p-3 space-y-3">
      <div className="flex items-end gap-2">
        <div className="flex-1 min-w-0">
          <span className={label}>Variação</span>
          <input value={variant.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="ex.: Simples" className={field} />
        </div>
        <div className="w-28">
          <span className={label}>Preço</span>
          <div className="relative">
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-400">R$</span>
            <input type="number" step="0.01" min="0" inputMode="decimal" value={variant.price} onChange={(e) => onChange({ price: e.target.value })}
              placeholder="0,00" className={`${field} pl-8`} />
          </div>
        </div>
        <button type="button" onClick={onRemove} className="mb-1 p-1.5 rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10"
          aria-label={`Remover variação ${variant.name}`}><X size={16} /></button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="sm:col-span-1">
          <span className={label}>Produção</span>
          <select value={variant.prep_flow} onChange={(e) => onChange({ prep_flow: e.target.value as PrepFlow | '' })} className={`${field} px-2 text-xs`}>
            <option value="">Igual ao produto ({PREP_FLOW_LABELS[productFlow]})</option>
            {(Object.keys(PREP_FLOW_LABELS) as PrepFlow[]).map((k) => <option key={k} value={k}>{PREP_FLOW_LABELS[k]}</option>)}
          </select>
        </div>
        {usesGrill && (
          <div>
            <span className={label}><Flame size={11} className="inline -mt-0.5 text-orange-500" /> Tempo na churrasqueira</span>
            <div className="relative">
              <input type="number" min="1" max="240" inputMode="numeric" value={variant.min_grill} onChange={(e) => onChange({ min_grill: e.target.value })}
                placeholder="igual ao produto" className={`${field} pr-12`} />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-400">min</span>
            </div>
          </div>
        )}
        {usesKitchen && (
          <div>
            <span className={label}><ChefHat size={11} className="inline -mt-0.5 text-orange-500" /> Tempo na cozinha</span>
            <div className="relative">
              <input type="number" min="1" max="240" inputMode="numeric" value={variant.min_kitchen} onChange={(e) => onChange({ min_kitchen: e.target.value })}
                placeholder="igual ao produto" className={`${field} pr-12`} />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-400">min</span>
            </div>
          </div>
        )}
        {!usesGrill && !usesKitchen && (
          <p className="sm:col-span-2 self-end pb-2 flex items-center gap-1 text-xs text-zinc-400"><Clock size={12} /> Sem produção, sem tempo de preparo.</p>
        )}
      </div>

      <div>
        <span className={label}>Descrição (opcional)</span>
        <input value={variant.description} onChange={(e) => onChange({ description: e.target.value })} maxLength={200}
          placeholder={defaults.length ? `Acompanha ${defaults.join(', ')}` : 'ex.: pode servir uma vez no buffet'} className={`${field} text-xs`} />
      </div>

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900">
        <button type="button" onClick={() => setSidesOpen((o) => !o)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-zinc-700 dark:text-zinc-300">
          <Salad size={15} className="text-orange-500" />
          Acompanhamentos
          <span className="text-xs font-normal text-zinc-500 truncate">
            {variant.sides.length === 0 ? '— nenhum' : `— ${defaults.length ? defaults.join(', ') : ''}${variant.sides.length > defaults.length ? ` (+${variant.sides.length - defaults.length} opções)` : ''}`}
          </span>
          <ChevronDown size={16} className={`ml-auto shrink-0 transition-transform ${sidesOpen ? 'rotate-180' : ''}`} />
        </button>
        {sidesOpen && (
          <div className="border-t border-zinc-200 dark:border-zinc-700 p-2">
            <ProductSidesEditor embedded sides={variant.sides} onChange={(sides) => onChange({ sides })} stockProducts={stockProducts} />
          </div>
        )}
      </div>
    </div>
  );
}
