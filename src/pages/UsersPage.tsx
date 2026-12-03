import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Loader2, ShieldCheck, User as UserIcon } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Toast, type ToastState } from '../components/ui/Toast';
import { formatDateTime } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { listUsers, createAppUser, updateUser } from '../services/authService';
import type { AppUser, UserRole } from '../lib/types';

interface FormState {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  active: boolean;
}

const emptyForm: FormState = { name: '', email: '', password: '', role: 'operator', active: true };

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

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
    const email = form.email.trim().toLowerCase();
    if (!name) return setError('Informe o nome');
    if (!email.includes('@')) return setError('Informe um e-mail válido');
    if (form.password.length < 6) return setError('A senha deve ter pelo menos 6 caracteres');

    setSaving(true);
    try {
      await createAppUser({ name, email, password: form.password, role: form.role, active: form.active });
      setModalOpen(false);
      setForm(emptyForm);
      await load();
      setToast({ type: 'success', message: 'Usuário cadastrado com sucesso' });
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

      <div className="flex justify-end">
        <Button onClick={() => { setForm(emptyForm); setError(null); setModalOpen(true); }}>
          <Plus size={16} /> Novo usuário
        </Button>
      </div>

      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-zinc-500">
            <Loader2 className="animate-spin mr-2" size={18} /> Carregando…
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-left text-zinc-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Nome</th>
                  <th className="px-4 py-3 font-medium hidden md:table-cell">Cadastro</th>
                  <th className="px-4 py-3 font-medium">Perfil de acesso</th>
                  <th className="px-4 py-3 font-medium">Situação</th>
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
                          <p className="text-xs text-zinc-500">{u.username ?? '—'}</p>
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
                          u.active ? 'bg-emerald-100 text-emerald-700 hover:opacity-80' : 'bg-zinc-200 text-zinc-600 hover:opacity-80'}`}
                      >
                        {u.active ? 'Ativo' : 'Inativo'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Novo usuário">
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input label="Nome *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label="E-mail *" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Input label="Senha *" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} hint="Mínimo de 6 caracteres" />
          <Select label="Perfil de acesso *" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}>
            <option value="admin">Administrador — acesso completo</option>
            <option value="operator">Operador — comandas e caixa</option>
          </Select>
          <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="accent-orange-600" />
            Usuário ativo
          </label>

          {error && <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 px-3 py-2 text-sm">{error}</div>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancelar</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 size={16} className="animate-spin" />} Cadastrar
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
