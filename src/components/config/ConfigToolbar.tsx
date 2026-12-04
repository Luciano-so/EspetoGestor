import type { ReactNode } from 'react';
import { Search } from 'lucide-react';

/** Texto de apoio, busca e botão de criação no topo de cada lista da configuração. */
export function ConfigToolbar({ description, search, onSearch, searchPlaceholder = 'Buscar…', action }: {
  description: string;
  search?: string;
  onSearch?: (value: string) => void;
  searchPlaceholder?: string;
  action?: ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <p className="flex-1 text-sm text-zinc-500">{description}</p>
        {action}
      </div>
      {onSearch && (
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400" />
          <input value={search ?? ''} onChange={(e) => onSearch(e.target.value)} placeholder={searchPlaceholder}
            className="w-full h-10 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 pl-9 pr-3 text-sm text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-orange-500" />
        </div>
      )}
    </div>
  );
}