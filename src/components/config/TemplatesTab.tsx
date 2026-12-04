import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '../ui/Button';
import { ConfirmModal } from '../ui/ConfirmModal';
import { deleteTemplate, saveTemplate } from '../../services/configService';
import { templateSummary } from '../products/VariantEditor';
import type { SideDraft } from '../products/ProductSidesEditor';
import { ConfigListItem } from './ConfigListItem';
import { ConfigToolbar } from './ConfigToolbar';
import { TemplateEditorModal, type TemplateDraft } from './TemplateEditorModal';
import type { ProductConfig } from './useProductConfig';
import type { Side, VariationTemplate } from '../../lib/types';

const toSideDrafts = (t: VariationTemplate, catalog: Side[]): SideDraft[] => t.sides.map((s) => ({
  side_id: s.side_id, name: catalog.find((c) => c.id === s.side_id)?.name ?? '', is_default: s.is_default, can_remove: s.can_remove, can_swap: s.can_swap,
  as_substitute: s.as_substitute, as_extra: s.as_extra, swap_price: s.swap_price ? String(s.swap_price).replace('.', ',') : '',
  extra_price: s.extra_price ? String(s.extra_price).replace('.', ',') : '', stock_product_id: '', available: true,
}));

const money = (v: string) => Math.max(0, parseFloat(v.replace(',', '.')) || 0);

export function TemplatesTab({ config }: { config: ProductConfig }) {
  const { templates, categories, catalog, templateUse, run, fail } = config;
  const [editing, setEditing] = useState<TemplateDraft | null>(null);
  const [removing, setRemoving] = useState<VariationTemplate | null>(null);
  const [search, setSearch] = useState('');

  const eligible = categories.filter((c) => c.uses_sides);
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? '?';
  const q = search.trim().toLowerCase();
  const list = templates.filter((t) => !q || t.name.toLowerCase().includes(q));

  const blank = (): TemplateDraft => ({ id: null, name: '', description: '', allow_extra: false, active: true, category_ids: eligible.map((c) => c.id), sides: [] });
  const fromTemplate = (t: VariationTemplate, copy: boolean): TemplateDraft => ({
    id: copy ? null : t.id, name: copy ? `${t.name} (cópia)` : t.name, description: t.description ?? '', allow_extra: t.allow_extra,
    active: true, category_ids: t.category_ids, sides: toSideDrafts(t, catalog),
  });

  async function save(d: TemplateDraft): Promise<boolean> {
    if (!d.name.trim()) { fail('Informe o nome do pacote'); return false; }
    const used = d.id ? templateUse.get(d.id) ?? [] : [];
    const broken = used.filter((p) => !p.category_id || !d.category_ids.includes(p.category_id));
    if (broken.length) { fail(`Em uso por produtos de outra categoria: ${broken.slice(0, 3).map((p) => p.name).join(', ')}. Mantenha a categoria marcada.`); return false; }
    if (!d.active && used.length) { fail(`Em uso por ${used.length} produto(s). Troque o pacote nesses produtos antes de desativar.`); return false; }
    return run(() => saveTemplate(d.id, {
      name: d.name, description: d.description || null, allow_extra: d.allow_extra, active: d.active, category_ids: d.category_ids,
      sides: d.sides.map((s, i) => ({
        side_id: s.side_id, is_default: s.is_default, can_remove: s.is_default && s.can_remove, can_swap: s.is_default && s.can_swap,
        as_substitute: !s.is_default && s.as_substitute, as_extra: s.as_extra,
        swap_price: !s.is_default && s.as_substitute ? money(s.swap_price) : 0, extra_price: s.as_extra ? money(s.extra_price) : 0, sort_order: i,
      })),
    }), 'Pacote salvo');
  }

  const removingUse = removing ? templateUse.get(removing.id) ?? [] : [];

  return (
    <div className="space-y-3">
      <ConfigToolbar
        description="Cadastre os acompanhamentos uma vez por pacote (ex.: Espetinho tradicional) e só escolha o pacote no produto."
        search={search} onSearch={setSearch} searchPlaceholder="Buscar pacote…"
        action={<Button onClick={() => setEditing(blank())}><Plus size={16} /> Novo pacote</Button>} />
      {eligible.length === 0 && (
        <p className="rounded-lg bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">Nenhuma categoria usa acompanhamentos. Ligue "Acompanhamentos" na aba Categorias.</p>
      )}
      {list.length === 0 && <p className="py-12 text-center text-sm text-zinc-500">{templates.length === 0 ? 'Nenhum pacote cadastrado.' : 'Nenhum pacote encontrado.'}</p>}
      {list.map((t) => (
        <ConfigListItem key={t.id} title={t.name} inactive={!t.active}
          onEdit={() => setEditing(fromTemplate(t, false))} onDuplicate={() => setEditing(fromTemplate(t, true))} onDelete={() => setRemoving(t)}>
          <p className="text-xs text-zinc-600 dark:text-zinc-300">{templateSummary(t, catalog)}</p>
          <p className="text-xs text-zinc-500">Categorias: {t.category_ids.map(catName).join(', ') || 'nenhuma'} · usado em {(templateUse.get(t.id) ?? []).length} produto(s)</p>
        </ConfigListItem>
      ))}

      {editing && (
        <TemplateEditorModal key={editing.id ?? editing.name} initial={editing} categories={eligible} catalog={catalog} onSave={save} onClose={() => setEditing(null)} />
      )}
      <ConfirmModal open={!!removing} title="Remover pacote" danger confirmLabel="Remover" onCancel={() => setRemoving(null)}
        onConfirm={() => { const t = removing; setRemoving(null); if (t) void run(() => deleteTemplate(t.id), 'Pacote removido'); }}>
        Remover o pacote <b>{removing?.name}</b>?
        {removingUse.length > 0 && <> {removingUse.length} produto(s) ficarão sem acompanhamentos: {removingUse.slice(0, 5).map((p) => p.name).join(', ')}{removingUse.length > 5 && '…'}.</>}
        {' '}Pedidos já lançados não mudam.
      </ConfirmModal>
    </div>
  );
}