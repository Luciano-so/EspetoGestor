import { useEffect, useState } from 'react';
import { Loader2, Save, BookOpen, Copy, ExternalLink } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Toast, type ToastState } from '../components/ui/Toast';
import { useAuth } from '../context/AuthContext';
import { getSettings, updateSetting } from '../services/settingsService';
import { updateOwnPassword } from '../services/authService';
import { DEFAULT_LOYALTY } from '../services/customerService';
import type { LoyaltyConfig } from '../lib/types';

export function SettingsPage() {
  const { user, isAdmin, refreshUser } = useAuth();
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [establishmentName, setEstablishmentName] = useState('');
  const [serviceFee, setServiceFee] = useState('10');
  const [loyalty, setLoyalty] = useState<LoyaltyConfig>(DEFAULT_LOYALTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const menuUrl = `${window.location.origin}/cardapio`;

  useEffect(() => {
    getSettings()
      .then((s) => {
        setSettings(s);
        if (typeof s.establishment_name === 'string') setEstablishmentName(s.establishment_name);
        if (s.service_fee_percent != null) setServiceFee(String(s.service_fee_percent));
        if (s.loyalty && typeof s.loyalty === 'object') setLoyalty({ ...DEFAULT_LOYALTY, ...(s.loyalty as LoyaltyConfig) });
      })
      .catch((err) => setToast({ type: 'error', message: err.message }))
      .finally(() => setLoading(false));
  }, []);

  async function handleSave() {
    setSaving(true);
    try {
      const fee = parseFloat(serviceFee.replace(',', '.'));
      if (isNaN(fee) || fee < 0 || fee > 30) throw new Error('Taxa de serviço deve ficar entre 0 e 30%');
      await updateSetting('establishment_name', establishmentName.trim() || 'Espetaria');
      await updateSetting('service_fee_percent', fee);
      await updateSetting('loyalty', { ...loyalty, stamps_needed: Math.max(1, Math.round(loyalty.stamps_needed)) });
      setToast({ type: 'success', message: 'Configurações salvas' });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao salvar' });
    } finally {
      setSaving(false);
    }
  }

  async function handleChangePassword() {
    if (newPassword.length < 6) return setToast({ type: 'error', message: 'A nova senha deve ter pelo menos 6 caracteres' });
    if (newPassword !== confirmPassword) return setToast({ type: 'error', message: 'As senhas não conferem' });
    setChangingPassword(true);
    try {
      await updateOwnPassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setToast({ type: 'success', message: 'Senha alterada com sucesso' });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao alterar senha' });
    } finally {
      setChangingPassword(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-zinc-500">
        <Loader2 className="animate-spin mr-2" size={20} /> Carregando…
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-2xl">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-5 shadow-sm space-y-3">
        <h2 className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-white">
          <BookOpen size={18} className="text-orange-500" /> Cardápio online
        </h2>
        <p className="text-sm text-zinc-500">
          Página pública (sem login) com os produtos ativos, preços e o que acompanha. É atualizada sozinha quando você altera os produtos.
          Use o link num QR Code nas mesas ou envie pelo WhatsApp.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="flex-1 min-w-0 truncate rounded-lg bg-zinc-100 dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-800 dark:text-zinc-200">{menuUrl}</code>
          <Button variant="secondary" size="sm" onClick={async () => {
            try { await navigator.clipboard.writeText(menuUrl); setToast({ type: 'success', message: 'Link copiado' }); }
            catch { setToast({ type: 'error', message: 'Não foi possível copiar. Selecione o link e copie manualmente.' }); }
          }}>
            <Copy size={14} /> Copiar
          </Button>
          <a href={menuUrl} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 px-3 py-1.5 text-sm font-medium text-white">
            <ExternalLink size={14} /> Abrir
          </a>
        </div>
      </div>

      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-5 shadow-sm space-y-4">
        <h2 className="font-semibold text-zinc-900 dark:text-white">Estabelecimento</h2>
        <Input label="Nome do estabelecimento" value={establishmentName} onChange={(e) => setEstablishmentName(e.target.value)} />
        <Input label="Taxa de serviço das mesas (%)" inputMode="decimal" value={serviceFee} onChange={(e) => setServiceFee(e.target.value)} />
        <p className="-mt-2 text-xs text-zinc-500">Entra automaticamente nas comandas de mesa; pode ser retirada na conta. Balcão, viagem e delivery saem sem taxa.</p>
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 p-4 space-y-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-white">
            <input type="checkbox" checked={loyalty.enabled} onChange={(e) => setLoyalty({ ...loyalty, enabled: e.target.checked })}
              className="rounded border-zinc-300 text-orange-600 focus:ring-orange-500" />
            Programa de fidelidade (cartão de selos)
          </label>
          {loyalty.enabled && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input label="Categoria que dá selo" value={loyalty.category} onChange={(e) => setLoyalty({ ...loyalty, category: e.target.value })} />
              <Input label="Selos para o brinde" inputMode="numeric" value={String(loyalty.stamps_needed)}
                onChange={(e) => setLoyalty({ ...loyalty, stamps_needed: parseInt(e.target.value.replace(/\D/g, ''), 10) || 0 })} />
              <Input label="Variação do brinde" value={loyalty.reward_variant} onChange={(e) => setLoyalty({ ...loyalty, reward_variant: e.target.value })} />
            </div>
          )}
          <p className="text-xs text-zinc-500">Ex.: a cada 10 espetinhos comprados, o 11º (Avulso) é grátis. Os selos entram quando a conta do cliente cadastrado é fechada.</p>
        </div>
        {isAdmin ? (
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Salvar
          </Button>
        ) : (
          <p className="text-xs text-zinc-500">Somente administradores podem alterar as configurações.</p>
        )}
      </div>

      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-5 shadow-sm space-y-4">
        <h2 className="font-semibold text-zinc-900 dark:text-white">Minha conta</h2>
        <p className="text-sm text-zinc-500">
          Usuário: <strong className="text-zinc-800 dark:text-zinc-200">{user?.name}</strong> ({user?.role === 'admin' ? 'Administrador' : 'Operador'})
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input label="Nova senha" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} hint="Mínimo 6 caracteres" />
          <Input label="Confirmar nova senha" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
        </div>
        <Button variant="secondary" onClick={handleChangePassword} disabled={changingPassword}>
          {changingPassword && <Loader2 size={16} className="animate-spin" />} Alterar minha senha
        </Button>
      </div>

      <p className="text-xs text-zinc-400">EspetoGestor — dados de demonstração podem existir nas tabelas de produtos e mesas.</p>
    </div>
  );
}
