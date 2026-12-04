import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Loader2, ShieldCheck, User as UserIcon, Pencil, KeyRound, Users as UsersIcon, History } from 'lucide-react';
import { AccessLogPanel } from '../components/users/AccessLogPanel';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Toast, type ToastState } from '../components/ui/Toast';
import { formatDateTime } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { listUsers, createAppUser, updateUser, setUserPassword } from '../services/authService';
import type { AppUser, UserRole } from '../lib/types';

interface FormState {
  name: string;
  username: string;
  email: string;
  password: string;
  confirm: string;
  role: UserRole;
  active: boolean;
}

const emptyForm: FormState = { name: '', username: '', email: '', password: '', confirm: '', role: 'operator', active: true };

const USERNAME_RE = /^[a-z0-9._-]{3,30}$/;

/** Sugere um login a partir do nome: "João Silva" -> "joao.silva". */
function suggestUsername(name: string): string {
  return name
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '')
    .slice(0, 30);
}

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'users' | 'log'>('users');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [pwdUser, setPwdUser] = useState<AppUser | null>(null);
  const [pwd, setPwd] = useState({ password: '', confirm: '' });
  const [pwdError, setPwdError] = useState<string | null>(null);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setUsernameTouched(false);
    setError(null);
    setModalOpen(true);
  }

  function openEdit(u: AppUser) {
    setEditing(u);
    setForm({ ...emptyForm, name: u.name, username: u.username ?? '', role: u.role, active: u.active });
    setUsernameTouched(true);
    setError(null);
    setModalOpen(true);
  }

  async function handlePassword(e: FormEvent) {
    e.preventDefault();
    if (!pwdUser) return;
    setPwdError(null);
    if (pwd.password.length < 6) return setPwdError('A senha deve ter pelo menos 6 caracteres');
    if (pwd.password !== pwd.confirm) return setPwdError('As senhas não conferem');
    setSaving(true);
    try {
      await setUserPassword(pwdUser.id, pwd.password);
      setPwdUser(null);
      setToast({ type: 'success', message: `Senha de ${pwdUser.name} alterada` });
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : 'Erro ao alterar senha');
    } finally {
      setSaving(false);
    }
  }

  async function load() {
    try {
      setUsers(await listUsers());
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao carregar usuários' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const name = form.name.trim();
    const username = form.username.trim().toLowerCase();
    const email = form.email.trim().toLowerCase();
    if (!name) return setError('Informe o nome');
    if (!USERNAME_RE.test(username)) {
      return setError('Usuário: 3 a 30 caracteres, só letras minúsculas, números, ponto, hífen ou _');
    }
    if (!editing) {
      if (email && !email.includes('@')) return setError('E-mail inválido');
      if (form.password.length < 6) return setError('A senha deve ter pelo menos 6 caracteres');
      if (form.password !== form.confirm) return setError('As senhas não conferem');
    }

    setSaving(true);
    try {
      if (editing) {
        await updateUser(editing.id, { name, username, role: form.role });
      } else {
        await createAppUser({ name, username, email: email || undefined, password: form.password, role: form.role, active: form.active });
      }
      setModalOpen(false);
      setForm(emptyForm);
      await load();
      setToast({ type: 'success', message: editing ? 'Usuário atualizado' : `Usuário "${username}" cadastrado` });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar usuário');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(u: AppUser) {
    if (u.id === currentUser?.id) {
      return setToast({ type: 'error', message: 'Você não pode desativar seu próprio usuário' });
    }
    try {
      await updateUser(u.id, { active: !u.active });
      await load();
      setToast({ type: 'success', message: u.active ? 'Usuário desativado' : 'Usuário ativado' });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao atualizar' });
    }
  }

  async function changeRole(u: AppUser, role: UserRole) {
    try {
      await updateUser(u.id, { role });
      await load();
      setToast({ type: 'success', message: 'Perfil de acesso atualizado' });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao atualizar' });
    }
  }

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg bg-zinc-200/70 dark:bg-zinc-800 p-1">
          {([['users', 'Usuários', UsersIcon], ['log', 'Log de acessos', History]] as const).map(([k, label, Icon]) => (
            <button key={k} type="button" onClick={() => setView(k)}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${view === k ? 'bg-white dark:bg-zinc-900 text-orange-600 shadow-sm' : 'text-zinc-600 dark:text-zinc-300'}`}>
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        {view === 'users' && (
          <Button onClick={openCreate}>
            <Plus size={16} /> Novo usuário
          </Button>
        )}
      </div>

      {view === 'log' ? <AccessLogPanel users={users} /> : (
      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-zinc-500">
            <Loader2 className="animate-spin mr-2" size={18} /> Carregando…
          </div>
        ) : (
          <>
          {/* Celular: cartões */}
          <div className="sm:hidden divide-y divide-zinc-100 dark:divide-zinc-800">
            {users.map((u) => (
              <div key={u.id} className="px-4 py-3 space-y-2">
                <div className="flex items-start gap-2">
                  {u.role === 'admin'
                    ? <ShieldCheck size={18} className="mt-0.5 shrink-0 text-orange-600" />
                    : <UserIcon size={18} className="mt-0.5 shrink-0 text-zinc-400" />}
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-zinc-900 dark:text-white">{u.name}{u.id === currentUser?.id && ' (você)'}</p>
                    <p className="text-xs text-zinc-500">login: <span className="font-mono">{u.username ?? '—'}</span></p>
                  </div>
                  <button
                    onClick={() => toggleActive(u)}
                    disabled={u.id === currentUser?.id}
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold disabled:opacity-60 ${
                      u.active ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400' : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300'}`}
                  >
                    {u.active ? 'Ativo' : 'Inativo'}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={u.role}
                    onChange={(e) => changeRole(u, e.target.value as UserRole)}
                    disabled={u.id === currentUser?.id}
                    className="flex-1 min-w-0 rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-2.5 py-1.5 text-sm text-zinc-900 dark:text-white disabled:opacity-60"
                  >
                    <option value="admin">Administrador</option>
                    <option value="operator">Operador</option>
                  </select>
                  <button onClick={() => openEdit(u)} title="Editar"
                    className="p-2 rounded-lg text-zinc-500 hover:text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-500/10">
                    <Pencil size={18} />
                  </button>
                  <button onClick={() => { setPwdUser(u); setPwd({ password: '', confirm: '' }); setPwdError(null); }} title="Alterar senha"
                    className="p-2 rounded-lg text-zinc-500 hover:text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-500/10">
                    <KeyRound size={18} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-left text-zinc-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Nome</th>
                  <th className="px-4 py-3 font-medium hidden md:table-cell">Cadastro</th>
                  <th className="px-4 py-3 font-medium">Perfil de acesso</th>
                  <th className="px-4 py-3 font-medium">Situação</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {u.role === 'admin'
                          ? <ShieldCheck size={16} className="text-orange-600" />
                          : <UserIcon size={16} className="text-zinc-400" />}
                        <div>
                          <p className="font-medium">{u.name}{u.id === currentUser?.id && ' (você)'}</p>
                          <p className="text-xs text-zinc-500">login: <span className="font-mono">{u.username ?? '—'}</span></p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell text-zinc-500">{formatDateTime(u.created_at)}</td>
                    <td className="px-4 py-3">
                      <select
                        value={u.role}
                        onChange={(e) => changeRole(u, e.target.value as UserRole)}
                        disabled={u.id === currentUser?.id}
                        className="rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-2.5 py-1.5 text-sm text-zinc-900 dark:text-white disabled:opacity-60"
                      >
                        <option value="admin">Administrador</option>
                        <option value="operator">Operador</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => toggleActive(u)}
                        disabled={u.id === currentUser?.id}
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition-opacity disabled:opacity-60 ${
                          u.active ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400 hover:opacity-80' : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300 hover:opacity-80'}`}
                      >
                        {u.active ? 'Ativo' : 'Inativo'}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button onClick={() => openEdit(u)} title="Editar"
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-500/10">
                          <Pencil size={15} />
                        </button>
                        <button onClick={() => { setPwdUser(u); setPwd({ password: '', confirm: '' }); setPwdError(null); }} title="Alterar senha"
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-500/10">
                          <KeyRound size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Editar ${editing.name}` : 'Novo usuário'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input label="Nome *" value={form.name}
            onChange={(e) => {
              const name = e.target.value;
              setForm((f) => ({ ...f, name, username: usernameTouched ? f.username : suggestUsername(name) }));
            }} />
          <Input label="Usuário (login) *" value={form.username} autoComplete="off"
            onChange={(e) => { setUsernameTouched(true); setForm({ ...form, username: e.target.value.toLowerCase() }); }}
            hint="Usado para entrar no sistema. Ex.: joao.silva" />
          {!editing && (
            <>
              <Input label="E-mail (opcional)" type="email" value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <div className="grid grid-cols-2 gap-3">
                <Input label="Senha *" type="password" autoComplete="new-password" value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })} hint="Mínimo de 6 caracteres" />
                <Input label="Confirmar senha *" type="password" autoComplete="new-password" value={form.confirm}
                  onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
              </div>
            </>
          )}
          <Select label="Perfil de acesso *" value={form.role} disabled={editing?.id === currentUser?.id}
            onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}>
            <option value="admin">Administrador — acesso completo</option>
            <option value="operator">Operador — comandas e caixa</option>
          </Select>
          {!editing && (
            <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="accent-orange-600" />
              Usuário ativo
            </label>
          )}

          {error && <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400 px-3 py-2 text-sm">{error}</div>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancelar</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 size={16} className="animate-spin" />} {editing ? 'Salvar' : 'Cadastrar'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!pwdUser} onClose={() => setPwdUser(null)} title={`Alterar senha — ${pwdUser?.name ?? ''}`}>
        <form onSubmit={handlePassword} className="space-y-4">
          <Input label="Nova senha *" type="password" autoComplete="new-password" value={pwd.password}
            onChange={(e) => setPwd({ ...pwd, password: e.target.value })} hint="Mínimo de 6 caracteres" />
          <Input label="Confirmar nova senha *" type="password" autoComplete="new-password" value={pwd.confirm}
            onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })} />
          {pwdError && <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400 px-3 py-2 text-sm">{pwdError}</div>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPwdUser(null)}>Cancelar</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 size={16} className="animate-spin" />} Salvar senha
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
