import type { ReactNode } from 'react';
import { Copy, Pencil, Trash2 } from 'lucide-react';
import { Button } from '../ui/Button';

/** Linha de uma lista da configuração: título, detalhes e ações padronizadas. */
export function ConfigListItem({ title, inactive, children, onEdit, onDuplicate, onDelete }: {
  title: string;
  inactive?: boolean;
  children: ReactNode;
  onEdit: () => void;
  onDuplicate?: () => void;
  onDelete: () => void;
}) {
  return (
    <div className={`flex flex-wrap items-center gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 ${inactive ? 'opacity-60' : ''}`}>
      <div className="min-w-0 flex-1 basis-64 space-y-0.5">
        <p className="font-semibold text-zinc-900 dark:text-white">
          {title}{inactive && <span className="ml-2 text-xs font-normal text-red-600">inativo</span>}
        </p>
        {children}
      </div>
      <div className="flex items-center gap-1 ml-auto">
        <Button size="sm" variant="outline" onClick={onEdit}><Pencil size={14} /> Editar</Button>
        {onDuplicate && <Button size="sm" variant="ghost" title="Duplicar" ariaLabel={`Duplicar ${title}`} onClick={onDuplicate}><Copy size={16} /></Button>}
        <Button size="sm" variant="danger-ghost" title="Remover" ariaLabel={`Remover ${title}`} onClick={onDelete}><Trash2 size={16} /></Button>
      </div>
    </div>
  );
}