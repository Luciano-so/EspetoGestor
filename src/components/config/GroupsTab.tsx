import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '../ui/Button';
import { ConfirmModal } from '../ui/ConfirmModal';
import { deleteOptionGroup, saveOptionGroup } from '../../services/configService';
import { ConfigListItem } from './ConfigListItem';
import { ConfigToolbar } from './ConfigToolbar';
import { GroupEditorModal, type GroupDraft } from './GroupEditorModal';
import type { ProductConfig } from './useProductConfig';
import type { OptionGroup } from '../../lib/types';

const DEFAULT_ITEMS = ['Malpassada', 'Ao ponto para mal', 'Ao ponto', 'Ao ponto para bem', 'Bem passada'];

export function GroupsTab({ config }: { config: ProductConfig }) {
  const { groups, categories, groupUse, run, fail } = config;
  const [editing, setEditing] = useState<GroupDraft | null>(null);
  const [removing, setRemoving] = useState<OptionGroup | null>(null);
  const [search, setSearch] = useState('');

  const eligible = categories.filter((c) => c.uses_option_group);
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? '?';
  const q = search.trim().toLowerCase();
  const list = groups.filter((g) => !q || g.name.toLowerCase().includes(q));

  const blank = (): GroupDraft => ({
    id: null, name: 'Ponto da carne', required: true, default_option: null, active: true, items: DEFAULT_ITEMS, category_ids: eligible.map((c) => c.id),
  });

  async function save(d: GroupDraft): Promise<boolean> {
    if (!d.name.trim()) { fail('Informe o nome do grupo'); return false; }
    const used = d.id ? groupUse.get(d.id) ?? [] : [];
    const broken = used.filter((p) => !p.category_id || !d.category_ids.includes(p.category_id));
    if (broken.length) { fail(`Em uso por produtos de outra categoria: ${broken.slice(0, 3).map((p) => p.name).join(', ')}. Mantenha a categoria marcada.`); return false; }
    if (!d.active && used.length) { fail(`Em uso por ${used.length} produto(s). Troque o grupo nesses produtos antes de desativar.`); return false; }
    return run(() => saveOptionGroup(d.id, d), 'Grupo salvo');
  }

  const removingUse = removing ? groupUse.get(removing.id) ?? [] : [];

  return (
    <div className="space-y-3">
      <ConfigToolbar
        description="Grupos de opções servem só para o ponto da carne. Acompanhamentos ficam nos pacotes; sabores e marcas, nas opções do item."
        search={search} onSearch={setSearch} searchPlaceholder="Buscar grupo…"
        action={<Button onClick={() => setEditing(blank())}><Plus size={16} /> Novo grupo</Button>} />
      {eligible.length === 0 && (
        <p className="rounded-lg bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">Nenhuma categoria usa ponto da carne. Ligue "Ponto da carne" na aba Categorias.</p>
      )}
      {list.length === 0 && <p className="py-12 text-center text-sm text-zinc-500">{groups.length === 0 ? 'Nenhum grupo cadastrado.' : 'Nenhum grupo encontrado.'}</p>}
      {list.map((g) => (
        <ConfigListItem key={g.id} title={g.name} inactive={!g.active}
          onEdit={() => setEditing({ ...g })} onDuplicate={() => setEditing({ ...g, id: null, name: `${g.name} (cópia)`, active: true })} onDelete={() => setRemoving(g)}>
          <p className="text-xs text-zinc-600 dark:text-zinc-300">{g.items.join(' / ')}</p>
          <p className="text-xs text-zinc-500">
            {g.required ? 'Obrigatório' : 'Opcional'}{g.default_option ? ` · padrão: ${g.default_option}` : ''} · categorias: {g.category_ids.map(catName).join(', ') || 'nenhuma'} · usado em {(groupUse.get(g.id) ?? []).length} produto(s)
          </p>
        </ConfigListItem>
      ))}

      {editing && <GroupEditorModal key={editing.id ?? editing.name} initial={editing} categories={eligible} onSave={save} onClose={() => setEditing(null)} />}
      <ConfirmModal open={!!removing} title="Remover grupo" danger confirmLabel="Remover" onCancel={() => setRemoving(null)}
        onConfirm={() => { const g = removing; setRemoving(null); if (g) void run(() => deleteOptionGroup(g.id), 'Grupo removido'); }}>
        Remover o grupo <b>{removing?.name}</b>?
        {removingUse.length > 0 && <> {removingUse.length} produto(s) ficarão sem ponto da carne: {removingUse.slice(0, 5).map((p) => p.name).join(', ')}{removingUse.length > 5 && '…'}.</>}
        {' '}Pedidos já lançados não mudam.
      </ConfirmModal>
    </div>
  );
}
