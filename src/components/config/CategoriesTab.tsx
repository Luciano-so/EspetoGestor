import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { saveCategory, setCategoryActive } from '../../services/configService';
import { CategoryCard } from './CategoryCard';
import { ConfigToolbar } from './ConfigToolbar';
import { flagsOf, noFlags } from './categoryFlags';
import type { ProductConfig } from './useProductConfig';

export function CategoriesTab({ config }: { config: ProductConfig }) {
  const { categories, products, run, fail } = config;
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');

  async function create() {
    if (!name.trim()) return;
    if (await run(() => saveCategory(null, { name, ...noFlags() }), 'Categoria criada')) setName('');
  }

  const q = search.trim().toLowerCase();
  const list = categories.filter((c) => !q || c.name.toLowerCase().includes(q));

  return (
    <div className="space-y-3">
      <ConfigToolbar
        description="A categoria decide quais configurações aparecem no cadastro do produto. Ex.: Espetinho usa acompanhamentos e ponto da carne; Bebida não."
        search={search} onSearch={setSearch} searchPlaceholder="Buscar categoria…" />
      <div className="flex gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nova categoria (ex.: Porções)" maxLength={40}
          onKeyDown={(e) => { if (e.key === 'Enter') void create(); }} />
        <Button disabled={!name.trim()} onClick={() => void create()}><Plus size={16} /> Criar</Button>
      </div>
      {list.length === 0 && <p className="py-8 text-center text-sm text-zinc-500">Nenhuma categoria encontrada.</p>}
      {list.map((c) => (
        <CategoryCard key={c.id} category={c} products={products.filter((p) => p.category_id === c.id)}
          onRename={(n) => run(() => saveCategory(c.id, { name: n, ...flagsOf(c) }), 'Categoria renomeada')}
          onToggleActive={(active) => void run(() => setCategoryActive(c.id, active), active ? 'Categoria ativada' : 'Categoria desativada')}
          onSetFlag={(flags) => void run(() => saveCategory(c.id, { name: c.name, ...flags }), `${c.name}: configuração atualizada`)}
          onBlocked={fail} />
      ))}
    </div>
  );
}