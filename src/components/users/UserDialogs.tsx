import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Switch } from '../ui/Switch';
import { useAuth } from '../../context/AuthContext';
import type { AppUser, UserRole } from '../../lib/types';
import { createAppUser, setUserPassword, updateUser } from '../../services/authService';
import { USERNAME_RE, suggestUsername } from './userUtils';

const errorBox = 'rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400 px-3 py-2 text-sm';

/** Cadastro e edição de usuário (nome, login, perfil e, no cadastro, e-mail e senha). */
export function UserFormModal({ user: editing, onSaved, onClose }: { user: AppUser | null; onSaved: (message: string) => void; onClose: () => void }) {
  const { user: current } = useAuth();
  const [form, setForm] = useState({
    name: editing?.name ?? '', username: editing?.username ?? '', email: '', password: '', confirm: '',
    role: (editing?.role ?? 'operator') as UserRole, active: editing?.active ?? true,
  });
  const [usernameTouched, setUsernameTouched] = useState(!!editing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const name = form.name.trim();
    const username = form.username.trim().toLowerCase();
    const email = form.email.trim().toLowerCase();
    if (!name) return setError('Informe o nome');
    if (!USERNAME_RE.test(username)) return setError('Usuário: 3 a 30 caracteres, só letras minúsculas, números, ponto, hífen ou _');
    if (!editing) {
      if (email && !email.includes('@')) return setError('E-mail inválido');
      if (form.password.length < 6) return setError('A senha deve ter pelo menos 6 caracteres');
      if (form.password !== form.confirm) return setError('As senhas não conferem');
    }
    setSaving(true);
    try {
      if (editing) await updateUser(editing.id, { name, username, role: form.role });
      else await createAppUser({ name, username, email: email || undefined, password: form.password, role: form.role, active: form.active });
      onSaved(editing ? 'Usuário atualizado' : `Usuário "${username}" cadastrado`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar usuário');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={editing ? `Editar ${editing.name}` : 'Novo usuário'}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Nome *" value={form.name} autoFocus
          onChange={(e) => { const name = e.target.value; set({ name, username: usernameTouched ? form.username : suggestUsername(name) }); }} />
        <Input label="Usuário (login) *" value={form.username} autoComplete="off" hint="Usado para entrar no sistema. Ex.: joao.silva"
          onChange={(e) => { setUsernameTouched(true); set({ username: e.target.value.toLowerCase() }); }} />
        {!editing && (
          <>
            <Input label="E-mail (opcional)" type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Senha *" type="password" autoComplete="new-password" value={form.password} onChange={(e) => set({ password: e.target.value })} hint="Mínimo de 6 caracteres" />
              <Input label="Confirmar senha *" type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => set({ confirm: e.target.value })} />
            </div>
          </>
        )}
        <Select label="Perfil de acesso *" value={form.role} disabled={editing?.id === current?.id} onChange={(e) => set({ role: e.target.value as UserRole })}>
          <option value="admin">Administrador — acesso completo</option>
          <option value="operator">Operador — comandas e caixa</option>
        </Select>
        {!editing && <Switch checked={form.active} onChange={(active) => set({ active })} title="Usuário ativo" />}
        {error && <div role="alert" className={errorBox}>{error}</div>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={saving}>{saving && <Loader2 size={16} className="animate-spin" />} {editing ? 'Salvar' : 'Cadastrar'}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Troca a senha de outro usuário (administrador). */
export function PasswordModal({ user, onSaved, onClose }: { user: AppUser; onSaved: (message: string) => void; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 6) return setError('A senha deve ter pelo menos 6 caracteres');
    if (password !== confirm) return setError('As senhas não conferem');
    setSaving(true);
    try {
      await setUserPassword(user.id, password);
      onSaved(`Senha de ${user.name} alterada`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao alterar senha');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Alterar senha — ${user.name}`}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Nova senha *" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint="Mínimo de 6 caracteres" autoFocus />
        <Input label="Confirmar nova senha *" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        {error && <div role="alert" className={errorBox}>{error}</div>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={saving}>{saving && <Loader2 size={16} className="animate-spin" />} Salvar senha</Button>
        </div>
      </form>
    </Modal>
  );
}
