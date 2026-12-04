import { Cake, Gift, Users } from 'lucide-react';

export type CustomerFilter = 'all' | 'reward' | 'birthday';

/** Resumo e filtro em uma linha: cada número é também um botão de filtro. */
export function CustomerFilters({ value, onChange, counts, loyaltyOn }: {
  value: CustomerFilter;
  onChange: (f: CustomerFilter) => void;
  counts: { all: number; reward: number; birthday: number };
  loyaltyOn: boolean;
}) {
  const items: { key: CustomerFilter; label: string; icon: typeof Users; show: boolean }[] = [
    { key: 'all', label: 'Clientes', icon: Users, show: true },
    { key: 'reward', label: 'Com brinde', icon: Gift, show: loyaltyOn },
    { key: 'birthday', label: 'Aniversariantes do mês', icon: Cake, show: true },
  ];
  return (
    <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Filtrar clientes">
      {items.filter((i) => i.show).map(({ key, label, icon: Icon }) => (
        <button key={key} type="button" role="tab" aria-selected={value === key} onClick={() => onChange(key)}
          className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${value === key
            ? 'border-orange-500 bg-orange-500/10'
            : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-orange-300'}`}>
          <Icon size={18} className={value === key ? 'text-orange-600' : 'text-zinc-400'} />
          <span className="min-w-0">
            <span className="block text-lg font-extrabold leading-none tabular-nums text-zinc-900 dark:text-white">{counts[key]}</span>
            <span className="block truncate text-[11px] text-zinc-500 dark:text-zinc-400">{label}</span>
          </span>
        </button>
      ))}
    </div>
  );
}