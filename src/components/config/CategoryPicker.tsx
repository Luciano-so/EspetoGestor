import type { ProductCategory } from '../../lib/types';

/** Seleção de categorias em forma de etiquetas. */
export function CategoryPicker({ categories, value, onChange }: { categories: ProductCategory[]; value: string[]; onChange: (v: string[]) => void }) {
  if (categories.length === 0) return <p className="text-xs text-zinc-500">Nenhuma categoria habilitada.</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {categories.map((c) => {
        const on = value.includes(c.id);
        return (
          <button key={c.id} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== c.id) : [...value, c.id])}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${on
              ? 'border-orange-500 bg-orange-500/10 text-orange-700 dark:text-orange-300'
              : 'border-zinc-300 dark:border-zinc-700 text-zinc-500 hover:border-orange-400'}`}>
            {c.name}
          </button>
        );
      })}
    </div>
  );
}