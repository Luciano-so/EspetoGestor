import { useState } from 'react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Switch } from '../ui/Switch';
import { ProductSidesEditor, type SideDraft } from '../products/ProductSidesEditor';
import { CategoryPicker } from './CategoryPicker';
import type { ProductCategory, Side } from '../../lib/types';

export interface TemplateDraft {
  id: string | null;
  name: string;
  description: string;
  allow_extra: boolean;
  active: boolean;
  category_ids: string[];
  sides: SideDraft[];
}

/** Criação e edição de um pacote de acompanhamentos. */
export function TemplateEditorModal({ initial, categories, catalog, onSave, onClose }: {
  initial: TemplateDraft;
  /** Categorias que usam acompanhamentos. */
  categories: ProductCategory[];
  catalog: Side[];
  onSave: (draft: TemplateDraft) => Promise<boolean>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<TemplateDraft>) => setDraft((d) => ({ ...d, ...patch }));

  async function submit() {
    setSaving(true);
    try { if (await onSave(draft)) onClose(); } finally { setSaving(false); }
  }

  return (
    <Modal open onClose={onClose} wide title={draft.id ? 'Editar pacote de acompanhamentos' : 'Novo pacote de acompanhamentos'}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="Nome" value={draft.name} maxLength={60} placeholder="ex.: Espetinho tradicional" onChange={(e) => set({ name: e.target.value })} autoFocus />
          <Input label="Descrição" value={draft.description} maxLength={200} placeholder="ex.: direito a 2 acompanhamentos + molho" onChange={(e) => set({ description: e.target.value })} />
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">Categorias compatíveis</p>
          <CategoryPicker categories={categories} value={draft.category_ids} onChange={(category_ids) => set({ category_ids })} />
        </div>
        <ProductSidesEditor embedded sides={draft.sides} onChange={(sides) => set({ sides })} catalog={catalog}
          allowExtra={draft.allow_extra} onAllowExtra={(allow_extra) => set({ allow_extra })} />
        <Switch checked={draft.active} onChange={(active) => set({ active })} title="Pacote ativo" />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button onClick={() => void submit()} disabled={saving}>Salvar</Button>
        </div>
      </div>
    </Modal>
  );
}