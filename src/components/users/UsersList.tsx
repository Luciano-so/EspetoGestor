import { KeyRound, Pencil, ShieldCheck, User as UserIcon } from 'lucide-react';
import { Button } from '../ui/Button';
import { Switch } from '../ui/Switch';
import type { AppUser } from '../../lib/types';
import { formatDateTime } from '../../lib/format';

/** Lista de usuários (um só layout para celular e computador). Perfil e dados mudam na janela de edição. */
export function UsersList({ users, currentId, onActive, onEdit, onPassword }: {
  users: AppUser[];
  currentId: string | undefined;
  onActive: (user: AppUser) => void;
  onEdit: (user: AppUser) => void;
  onPassword: (user: AppUser) => void;
}) {
  if (users.length === 0) return <p className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 py-12 text-center text-sm text-zinc-500">Nenhum usuário cadastrado.</p>;
  return (
    <ul className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm divide-y divide-zinc-100 dark:divide-zinc-800">
      {users.map((u) => {
        const self = u.id === currentId;
        return (
          <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-zinc-800 dark:text-zinc-200">
            <div className="flex items-center gap-3 min-w-0 flex-1 basis-56">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${u.role === 'admin' ? 'bg-orange-500/15 text-orange-600' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'}`}>
                {u.role === 'admin' ? <ShieldCheck size={18} /> : <UserIcon size={18} />}
              </span>
              <div className="min-w-0">
                <p className="font-medium truncate">{u.name}{self && ' (você)'}</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">login: <span className="font-mono">{u.username ?? '—'}</span> · desde {formatDateTime(u.created_at)}</p>
              </div>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${u.role === 'admin' ? 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300' : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'}`}>
              {u.role === 'admin' ? 'Administrador' : 'Operador'}
            </span>
            <Switch checked={u.active} disabled={self} onChange={() => onActive(u)} title={u.active ? 'Ativo' : 'Inativo'} />
            <div className="flex gap-1 ml-auto">
              <Button size="sm" variant="outline" onClick={() => onEdit(u)}><Pencil size={14} /> Editar</Button>
              <Button size="sm" variant="ghost" title="Alterar senha" ariaLabel={`Alterar senha de ${u.name}`} onClick={() => onPassword(u)}><KeyRound size={16} /></Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}