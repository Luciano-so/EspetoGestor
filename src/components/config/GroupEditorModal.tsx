import { useState } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Switch } from '../ui/Switch';
import { CategoryPicker } from './CategoryPicker';
import type { OptionGroup, ProductCategory } from '../../lib/types';

export type GroupDraft = Omit<OptionGroup, 'id'> & { id: string | null };

/** Criação e edição de um grupo de opções (ponto da carne). */
export function GroupEditorModal({ initial, categories, onSave, onClose }: {
  initial: GroupDraft;
  /** Categorias que usam ponto da carne. */
  categories: ProductCategory[];
  onSave: (draft: GroupDraft) => Promise<boolean>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [newItem, setNewItem] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<GroupDraft>) => setDraft((d) => ({ ...d, ...patch }));

  function addItem() {
    const label = newItem.trim();
    if (!label || draft.items.some((x) => x.toLowerCase() === label.toLowerCase())) return;
    set({ items: [...draft.items, label] });
    setNewItem('');
  }

  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= draft.items.length) return;
    const items = [...draft.items];
    [items[i], items[j]] = [items[j], items[i]];
    set({ items });
  }

  async function submit() {
    setSaving(true);
    try {
      const items = newItem.trim() ? [...draft.items, newItem.trim()] : draft.items;
      if (await onSave({ ...draft, items })) onClose();
    } finally { setSaving(false); }
  }

  return (
    <Modal open onClose={onClose} title={draft.id ? 'Editar grupo de opções' : 'Novo grupo de opções'}>
      <div className="space-y-4">
        <Input label="Nome" value={draft.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} autoFocus />

        <div>
          <p className="mb-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">Opções</p>
          <ul className="space-y-1">
            {draft.items.map((it, i) => (
              <li key={it} className="flex items-center gap-2 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 px-2.5 py-1.5 text-sm">
                <span className="flex-1 text-zinc-900 dark:text-white">{it}</span>
                <label className="flex items-center gap-1 text-xs text-zinc-500">
                  <input type="radio" name="default-option" checked={draft.default_option === it} onChange={() => set({ default_option: it })} className="accent-orange-600" /> padrão
                </label>
                <button type="button" onClick={() => move(i, -1)} className="p-0.5 text-zinc-500 dark:text-zinc-400 hover:text-orange-600" aria-label="Subir"><ArrowUp size={14} /></button>
                <button type="button" onClick={() => move(i, 1)} className="p-0.5 text-zinc-500 dark:text-zinc-400 hover:text-orange-600" aria-label="Descer"><ArrowDown size={14} /></button>
                <button type="button" aria-label={`Remover ${it}`} className="p-0.5 text-zinc-500 dark:text-zinc-400 hover:text-red-600"
                  onClick={() => set({ items: draft.items.filter((x) => x !== it), default_option: draft.default_option === it ? null : draft.default_option })}><X size={14} /></button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex gap-2">
            <Input value={newItem} maxLength={40} placeholder="Nova opção e Enter" onChange={(e) => setNewItem(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } }} />
            <Button variant="outline" onClick={addItem} disabled={!newItem.trim()}>Adicionar</Button>
          </div>
          {draft.default_option && (
            <button type="button" onClick={() => set({ default_option: null })} className="mt-1 text-xs text-zinc-500 hover:underline">Sem opção padrão</button>
          )}
        </div>

        <Switch checked={draft.required} onChange={(required) => set({ required })} title="Escolha obrigatória"
          hint="Sem escolha, o item não é lançado (a não ser que exista uma opção padrão)." />

        <div>
          <p className="mb-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">Categorias compatíveis</p>
          <CategoryPicker categories={categories} value={draft.category_ids} onChange={(category_ids) => set({ category_ids })} />
        </div>

        <Switch checked={draft.active} onChange={(active) => set({ active })} title="Grupo ativo" />

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button onClick={() => void submit()} disabled={saving}>Salvar</Button>
        </div>
      </div>
    </Modal>
  );
}
