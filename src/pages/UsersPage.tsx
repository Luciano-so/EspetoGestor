import { useCallback, useEffect, useState } from 'react';
import { History, Loader2, Plus, Users as UsersIcon } from 'lucide-react';
import { AccessLogPanel } from '../components/users/AccessLogPanel';
import { PasswordModal, UserFormModal } from '../components/users/UserDialogs';
import { UsersList } from '../components/users/UsersList';
import { Button } from '../components/ui/Button';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { Pagination } from '../components/ui/Pagination';
import { Toast, type ToastState } from '../components/ui/Toast';
import { useAuth } from '../context/AuthContext';
import type { AppUser } from '../lib/types';
import { usePagination } from '../lib/usePagination';
import { listUsers, updateUser } from '../services/authService';

type Dialog = { kind: 'form'; user: AppUser | null } | { kind: 'password'; user: AppUser } | null;

/** Usuários do sistema e log de acessos (somente administrador). */
export function UsersPage() {
  const { user: current } = useAuth();
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'users' | 'log'>('users');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [toggling, setToggling] = useState<AppUser | null>(null);
  const pg = usePagination(users, { storageKey: 'espeto.users.pageSize' });

  const notify = (type: 'success' | 'error', message: string) => setToast({ type, message });

  const load = useCallback(async () => {
    try { setUsers(await listUsers()); }
    catch (err) { setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao carregar usuários' }); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function change(action: () => Promise<void>, success: string) {
    try { await action(); await load(); notify('success', success); }
    catch (err) { notify('error', err instanceof Error ? err.message : 'Erro ao atualizar'); }
  }

  function toggleActive(u: AppUser) {
    if (u.id === current?.id) return notify('error', 'Você não pode desativar seu próprio usuário');
    setToggling(u);
  }
  async function confirmToggle() {
    const u = toggling;
    setToggling(null);
    if (u) await change(() => updateUser(u.id, { active: !u.active }), u.active ? 'Usuário desativado' : 'Usuário ativado');
  }

  const saved = (message: string) => { setDialog(null); notify('success', message); void load(); };

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" className="flex rounded-lg bg-zinc-200/70 dark:bg-zinc-800 p-1">
          {([['users', 'Usuários', UsersIcon], ['log', 'Log de acessos', History]] as const).map(([k, label, Icon]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${view === k ? 'bg-white dark:bg-zinc-900 text-orange-600 shadow-sm' : 'text-zinc-600 dark:text-zinc-300'}`}>
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        {view === 'users' && <Button onClick={() => setDialog({ kind: 'form', user: null })}><Plus size={16} /> Novo usuário</Button>}
      </div>

      {view === 'log' ? <AccessLogPanel users={users} /> : loading ? (
        <div className="flex items-center justify-center py-16 text-zinc-500 dark:text-zinc-400"><Loader2 className="animate-spin mr-2" size={18} /> Carregando…</div>
      ) : (
        <>
          <UsersList users={pg.pageItems} currentId={current?.id} onActive={toggleActive}
            onEdit={(u) => setDialog({ kind: 'form', user: u })} onPassword={(u) => setDialog({ kind: 'password', user: u })} />
          {users.length > 0 && <Pagination page={pg.page} pageSize={pg.pageSize} total={pg.total} onPage={pg.setPage} onPageSize={pg.setPageSize} sizes={[10, 25, 50]} itemLabel="usuários" />}
        </>
      )}

      {dialog?.kind === 'form' && <UserFormModal user={dialog.user} onSaved={saved} onClose={() => setDialog(null)} />}
      <ConfirmModal open={!!toggling} title={toggling?.active ? 'Desativar usuário' : 'Ativar usuário'} danger={!!toggling?.active} confirmLabel={toggling?.active ? 'Desativar' : 'Ativar'}
        onCancel={() => setToggling(null)} onConfirm={() => void confirmToggle()}>
        {toggling?.active ? <><b>{toggling?.name}</b> não conseguirá mais entrar no sistema.</> : <><b>{toggling?.name}</b> poderá entrar no sistema novamente.</>}
      </ConfirmModal>
      <ConfirmModal open={!!toggling} title={toggling?.active ? 'Desativar usuário' : 'Ativar usuário'} danger={!!toggling?.active} confirmLabel={toggling?.active ? 'Desativar' : 'Ativar'}
        onCancel={() => setToggling(null)} onConfirm={() => void confirmToggle()}>
        {toggling?.active ? <><b>{toggling?.name}</b> não conseguirá mais entrar no sistema.</> : <><b>{toggling?.name}</b> poderá entrar no sistema novamente.</>}
      </ConfirmModal>
      {dialog?.kind === 'password' && <PasswordModal user={dialog.user} onSaved={saved} onClose={() => setDialog(null)} />}
    </div>
  );
}
