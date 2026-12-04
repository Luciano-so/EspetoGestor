import { ChefHat, Clock, Flame, Salad, X } from 'lucide-react';
import { PREP_FLOW_LABELS, type PrepFlow, type Side, type VariationTemplate } from '../../lib/types';

export interface VariantDraft {
  name: string;
  price: string;
  prep_flow: PrepFlow | '';
  description: string;
  min_grill: string;
  min_kitchen: string;
  /** Variação compartilhada (acompanhamentos). */
  template_id: string;
}

const field = 'w-full rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-1.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500';
const label = 'block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1';

/** Resumo dos acompanhamentos padrão de uma variação compartilhada. */
export function templateSummary(t: VariationTemplate | undefined, catalog: Side[]): string {
  if (!t) return '';
  const name = (id: string) => catalog.find((c) => c.id === id)?.name ?? '?';
  const defs = t.sides.filter((s) => s.is_default).map((s) => name(s.side_id));
  const opts = t.sides.filter((s) => !s.is_default).length;
  return `${defs.length ? defs.join(', ') : 'sem acompanhamento padrão'}${opts ? ` · ${opts} opções de troca/extra` : ''}`;
}

/** Faixa de preço do produto (ex.: Simples): preço, produção, tempos e a variação compartilhada que define os acompanhamentos. */
export function VariantEditor({ variant, productFlow, flows, usesGrill: catGrill, usesKitchen: catKitchen, templates, catalog, onChange, onRemove }: {
  variant: VariantDraft;
  productFlow: PrepFlow;
  /** Fluxos permitidos pela categoria. */
  flows: PrepFlow[];
  usesGrill: boolean;
  usesKitchen: boolean;
  /** Variações compartilhadas compatíveis com a categoria; vazio = categoria não usa acompanhamentos. */
  templates: VariationTemplate[] | null;
  catalog: Side[];
  onChange: (patch: Partial<VariantDraft>) => void;
  onRemove: () => void;
}) {
  const flow = variant.prep_flow || productFlow;
  const usesGrill = catGrill && (flow === 'grill' || flow === 'grill_kitchen');
  const usesKitchen = catKitchen && (flow === 'kitchen' || flow === 'grill_kitchen');
  const selected = templates?.find((t) => t.id === variant.template_id);

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/40 p-3 space-y-3">
      <div className="flex items-end gap-2">
        <div className="flex-1 min-w-0">
          <span className={label}>Nome</span>
          <input value={variant.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="ex.: Simples" className={field} />
        </div>
        <div className="w-28">
          <span className={label}>Preço</span>
          <div className="relative">
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-500 dark:text-zinc-400">R$</span>
            <input inputMode="decimal" value={variant.price} onChange={(e) => onChange({ price: e.target.value.replace(/[^\d,.]/g, '') })}
              placeholder="0,00" className={`${field} pl-8`} />
          </div>
        </div>
        <button type="button" onClick={onRemove} className="mb-1 p-1.5 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10"
          aria-label={`Remover ${variant.name}`}><X size={16} /></button>
      </div>

      {templates && (
        <div>
          <span className={label}><Salad size={11} className="inline -mt-0.5 text-orange-500" /> Variação (acompanhamentos)</span>
          <select value={variant.template_id} onChange={(e) => onChange({ template_id: e.target.value })} className={`${field} text-xs`}>
            <option value="">Sem acompanhamentos</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          {selected && <p className="mt-1 text-xs text-zinc-500">{templateSummary(selected, catalog)}</p>}
          {variant.template_id && !selected && <p className="mt-1 text-xs text-red-600">A variação vinculada está inativa ou não é compatível com a categoria — escolha outra.</p>}
        </div>
      )}

      {flows.length > 1 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <span className={label}>Produção</span>
            <select value={variant.prep_flow} onChange={(e) => onChange({ prep_flow: e.target.value as PrepFlow | '' })} className={`${field} px-2 text-xs`}>
              <option value="">Igual ao produto ({PREP_FLOW_LABELS[productFlow]})</option>
              {flows.map((k) => <option key={k} value={k}>{PREP_FLOW_LABELS[k]}</option>)}
            </select>
          </div>
          {usesGrill && (
            <div>
              <span className={label}><Flame size={11} className="inline -mt-0.5 text-orange-500" /> Tempo na churrasqueira</span>
              <div className="relative">
                <input type="number" min="1" max="240" inputMode="numeric" value={variant.min_grill} onChange={(e) => onChange({ min_grill: e.target.value })}
                  placeholder="igual ao produto" className={`${field} pr-12`} />
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-500 dark:text-zinc-400">min</span>
              </div>
            </div>
          )}
          {usesKitchen && (
            <div>
              <span className={label}><ChefHat size={11} className="inline -mt-0.5 text-orange-500" /> Tempo na cozinha</span>
              <div className="relative">
                <input type="number" min="1" max="240" inputMode="numeric" value={variant.min_kitchen} onChange={(e) => onChange({ min_kitchen: e.target.value })}
                  placeholder="igual ao produto" className={`${field} pr-12`} />
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-500 dark:text-zinc-400">min</span>
              </div>
            </div>
          )}
          {!usesGrill && !usesKitchen && (
            <p className="sm:col-span-2 self-end pb-2 flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400"><Clock size={12} /> Sem produção, sem tempo de preparo.</p>
          )}
        </div>
      )}

      <div>
        <span className={label}>Descrição (opcional)</span>
        <input value={variant.description} onChange={(e) => onChange({ description: e.target.value })} maxLength={200}
          placeholder={selected?.description || 'ex.: pode servir uma vez no buffet'} className={`${field} text-xs`} />
      </div>
    </div>
  );
}
