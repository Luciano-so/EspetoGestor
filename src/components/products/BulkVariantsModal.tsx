import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { updateVariantGroup } from '../../services/productService';
import { PREP_FLOW_LABELS, type PrepFlow, type Product } from '../../lib/types';

interface Group {
  key: string;
  category: string;
  variant: string;
  productIds: string[];
  productNames: string[];
  description: string;
  mixedDescription: boolean;
  flow: PrepFlow | '';
  mixedFlow: boolean;
}

/** Agrupa as variações por categoria + nome (ex.: Espetinho / Simples). */
function buildGroups(products: Product[]): Group[] {
  const map = new Map<string, Group & { descs: Set<string>; flows: Set<string> }>();
  for (const p of products) {
    if (p.deleted_at) continue;
    const category = p.product_categories?.name ?? 'Sem categoria';
    for (const v of p.product_variants ?? []) {
      const key = `${p.category_id ?? '-'}|${v.name}`;
      let g = map.get(key);
      if (!g) {
        g = { key, category, variant: v.name, productIds: [], productNames: [], description: '', mixedDescription: false,
          flow: '', mixedFlow: false, descs: new Set(), flows: new Set() };
        map.set(key, g);
      }
      g.productIds.push(p.id);
      g.productNames.push(p.name);
      g.descs.add(v.description ?? '');
      g.flows.add(v.prep_flow ?? '');
    }
  }
  return [...map.values()]
    .map((g) => ({
      ...g,
      description: [...g.descs][0] ?? '',
      mixedDescription: g.descs.size > 1,
      flow: ([...g.flows][0] ?? '') as PrepFlow | '',
      mixedFlow: g.flows.size > 1,
    }))
    .sort((a, b) => a.category.localeCompare(b.category) || a.variant.localeCompare(b.variant));
}

/**
 * Edita de uma vez o "o que acompanha" e o fluxo de produção de uma variação
 * em todos os produtos da categoria (ex.: "Simples" de todos os espetinhos).
 */
export function BulkVariantsModal({ open, onClose, products, onSaved }: {
  open: boolean;
  onClose: () => void;
  products: Product[];
  onSaved: (message: string) => void;
}) {
  const groups = useMemo(() => buildGroups(products), [products]);
  const [draft, setDraft] = useState<Record<string, { description: string; flow: PrepFlow | '' | 'keep' }>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDraft(Object.fromEntries(groups.map((g) => [g.key, { description: g.description, flow: g.mixedFlow ? 'keep' : g.flow }])));
  }, [open, groups]);

  const descChanged = (g: Group) => (draft[g.key]?.description ?? g.description) !== g.description;
  const flowChanged = (g: Group) => {
    const f = draft[g.key]?.flow ?? g.flow;
    return f !== 'keep' && (g.mixedFlow || f !== g.flow);
  };
  const changedKeys = new Set(groups.filter((g) => descChanged(g) || flowChanged(g)).map((g) => g.key));

  async function save() {
    setSaving(true);
    setError(null);
    try {
      for (const g of groups) {
        if (!changedKeys.has(g.key)) continue;
        const d = draft[g.key];
        const changes: { description?: string | null; prep_flow?: string | null } = {};
        if (descChanged(g)) changes.description = d.description.trim() || null;
        if (flowChanged(g) && d.flow !== 'keep') changes.prep_flow = d.flow || null;
        if (Object.keys(changes).length) await updateVariantGroup(g.productIds, g.variant, changes);
      }
      onSaved(`${changedKeys.size} ${changedKeys.size === 1 ? 'variação atualizada' : 'variações atualizadas'}`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Editar variações em massa" wide>
      <div className="space-y-4">
        <p className="text-sm text-zinc-500">
          Altere uma vez e vale para todos os produtos da categoria que têm essa variação.
          O texto aparece ao lançar na comanda, no painel da cozinha e no cardápio online.
        </p>
        {groups.length === 0 ? (
          <p className="py-8 text-center text-sm text-zinc-500">Nenhum produto com variações.</p>
        ) : (
          <div className="space-y-3 max-h-[60vh] overflow-y-auto thin-scroll pr-1">
            {groups.map((g) => {
              const d = draft[g.key] ?? { description: g.description, flow: g.flow };
              return (
                <div key={g.key}
                  className={`rounded-xl border p-3 space-y-2 ${changedKeys.has(g.key) ? 'border-orange-400 bg-orange-50/60 dark:bg-orange-500/5' : 'border-zinc-200 dark:border-zinc-700'}`}>
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-sm font-bold text-zinc-900 dark:text-white">{g.category} · {g.variant}</span>
                    <span className="text-xs text-zinc-500" title={g.productNames.join(', ')}>
                      em {g.productIds.length} {g.productIds.length === 1 ? 'produto' : 'produtos'}
                    </span>
                    {g.mixedDescription && <span className="text-xs font-semibold text-amber-600">textos diferentes entre os produtos</span>}
                  </div>
                  <input
                    value={d.description}
                    onChange={(e) => setDraft((all) => ({ ...all, [g.key]: { ...d, description: e.target.value } }))}
                    placeholder="O que acompanha (ex.: mandioca, salada, farofa de soja e molho)"
                    maxLength={200}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                  <select
                    value={d.flow}
                    onChange={(e) => setDraft((all) => ({ ...all, [g.key]: { ...d, flow: e.target.value as PrepFlow | '' | 'keep' } }))}
                    className="rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-2 py-1.5 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    {g.mixedFlow && <option value="keep">Fluxo: manter como está em cada produto</option>}
                    <option value="">Fluxo: igual ao produto</option>
                    {(Object.keys(PREP_FLOW_LABELS) as PrepFlow[]).map((k) => (
                      <option key={k} value={k}>Fluxo: {PREP_FLOW_LABELS[k]}</option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        )}
        {error && <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400 px-3 py-2 text-sm">{error}</div>}
        <div className="flex items-center justify-end gap-2">
          <span className="mr-auto text-xs text-zinc-500">{changedKeys.size > 0 ? `${changedKeys.size} alteração(ões) para salvar` : 'Nenhuma alteração'}</span>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button onClick={save} disabled={saving || changedKeys.size === 0}>
            {saving && <Loader2 size={16} className="animate-spin" />} Salvar
          </Button>
        </div>
      </div>
    </Modal>
  );
}
