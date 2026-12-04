import { KeyRound, Pencil, ShieldCheck, User as UserIcon } from 'lucide-react';
import { Button } from '../ui/Button';
import { Select } from '../ui/Input';
import { Switch } from '../ui/Switch';
import type { AppUser, UserRole } from '../../lib/types';
import { formatDateTime } from '../../lib/format';

/** Lista de usuários (um só layout para celular e computador): perfil, situação e ações. */
export function UsersList({ users, currentId, onRole, onActive, onEdit, onPassword }: {
  users: AppUser[];
  currentId: string | undefined;
  onRole: (user: AppUser, role: UserRole) => void;
  onActive: (user: AppUser) => void;
  onEdit: (user: AppUser) => void;
  onPassword: (user: AppUser) => void;
}) {
  return (
    <ul className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm divide-y divide-zinc-100 dark:divide-zinc-800">
      {users.map((u) => {
        const self = u.id === currentId;
        return (
          <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-zinc-800 dark:text-zinc-200">
            <div className="flex items-center gap-2 min-w-0 flex-1 basis-56">
              {u.role === 'admin' ? <ShieldCheck size={18} className="shrink-0 text-orange-600" /> : <UserIcon size={18} className="shrink-0 text-zinc-500 dark:text-zinc-400" />}
              <div className="min-w-0">
                <p className="font-medium truncate">{u.name}{self && ' (você)'}</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">login: <span className="font-mono">{u.username ?? '—'}</span> · desde {formatDateTime(u.created_at)}</p>
              </div>
            </div>
            <div className="w-44">
              <Select aria-label={`Perfil de ${u.name}`} value={u.role} disabled={self} onChange={(e) => onRole(u, e.target.value as UserRole)} className="!h-9 !py-1">
                <option value="admin">Administrador</option>
                <option value="operator">Operador</option>
              </Select>
            </div>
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
