import { useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Switch } from '../ui/Switch';
import type { CategoryFlags } from '../../services/configService';
import type { Product, ProductCategory } from '../../lib/types';
import { describeFlags, FLAGS, flagBlocker, flagsOf } from './categoryFlags';

/** Uma categoria: nome, situação e os recursos que seus produtos podem usar. */
export function CategoryCard({ category, products, onRename, onToggleActive, onSetFlag, onBlocked }: {
  category: ProductCategory;
  products: Product[];
  onRename: (name: string) => Promise<boolean>;
  onToggleActive: (active: boolean) => void;
  onSetFlag: (flags: CategoryFlags) => void;
  onBlocked: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const flags = flagsOf(category);

  async function commitRename() {
    if (name.trim() && name.trim() !== category.name) await onRename(name.trim());
    setEditing(false);
  }

  function toggle(key: keyof CategoryFlags) {
    if (flags[key]) {
      const blocker = flagBlocker(products, key);
      if (blocker) return onBlocked(`Não dá para desligar "${FLAGS.find((f) => f.key === key)?.label}": em uso por ${blocker}. Ajuste esses produtos antes.`);
    }
    onSetFlag({ ...flags, [key]: !flags[key] });
  }

  return (
    <div className={`rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 space-y-3 ${category.active === false ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        {editing ? (
          <div className="flex items-center gap-1">
            <Input autoFocus value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className="!h-9 !py-1 max-w-[14rem]"
              onKeyDown={(e) => { if (e.key === 'Enter') void commitRename(); if (e.key === 'Escape') setEditing(false); }} />
            <Button size="sm" variant="ghost" ariaLabel="Salvar nome" onClick={() => void commitRename()}><Check size={16} /></Button>
            <Button size="sm" variant="ghost" ariaLabel="Cancelar" onClick={() => setEditing(false)}><X size={16} /></Button>
          </div>
        ) : (
          <>
            <p className="font-semibold text-zinc-900 dark:text-white">{category.name}</p>
            <Button size="sm" variant="ghost" ariaLabel={`Renomear ${category.name}`} onClick={() => { setName(category.name); setEditing(true); }}><Pencil size={14} /></Button>
          </>
        )}
        <span className="text-xs text-zinc-500">{products.length} produto(s)</span>
        <div className="ml-auto">
          <Switch checked={category.active !== false} onChange={onToggleActive} title={category.active === false ? 'Inativa' : 'Ativa'} />
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {FLAGS.map((f) => {
          const on = flags[f.key];
          return (
            <button key={f.key} type="button" title={f.hint} aria-pressed={on} onClick={() => toggle(f.key)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${on
                ? 'border-orange-500 bg-orange-500/10 text-orange-700 dark:text-orange-300'
                : 'border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 line-through hover:border-orange-400'}`}>
              {f.label}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-zinc-500">No cadastro, os produtos desta categoria terão: {describeFlags(category)}.</p>
    </div>
  );
}