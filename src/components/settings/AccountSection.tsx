import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { useAuth } from '../../context/AuthContext';
import { updateOwnPassword } from '../../services/authService';
import { SettingsCard } from './SettingsCard';

/** Dados do usuário logado e troca da própria senha. */
export function AccountSection({ onNotify }: { onNotify: (type: 'success' | 'error', message: string) => void }) {
  const { user } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);

  async function change() {
    if (password.length < 6) return onNotify('error', 'A nova senha deve ter pelo menos 6 caracteres');
    if (password !== confirm) return onNotify('error', 'As senhas não conferem');
    setBusy(true);
    try {
      await updateOwnPassword(password);
      setPassword('');
      setConfirm('');
      onNotify('success', 'Senha alterada com sucesso');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Erro ao alterar senha');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsCard title="Minha conta">
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        Usuário: <strong className="text-zinc-800 dark:text-zinc-200">{user?.name}</strong> ({user?.role === 'admin' ? 'Administrador' : 'Operador'})
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input label="Nova senha" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint="Mínimo 6 caracteres" />
        <Input label="Confirmar nova senha" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
      <Button variant="outline" onClick={() => void change()} disabled={busy}>
        {busy && <Loader2 size={16} className="animate-spin" />} Alterar minha senha
      </Button>
    </SettingsCard>
  );
}
