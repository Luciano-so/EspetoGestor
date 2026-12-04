import { useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { AccountSection } from '../components/settings/AccountSection';
import { ClientErrorsPanel } from '../components/settings/ClientErrorsPanel';
import { LoyaltySection } from '../components/settings/LoyaltySection';
import { MenuLinkCard } from '../components/settings/MenuLinkCard';
import { CustomerAccountSection } from '../components/settings/CustomerAccountSection';
import { SoundPanel } from '../components/settings/SoundPanel';
import { MigrationStatusCard } from '../components/settings/MigrationStatusCard';
import { PaymentMethodsEditor } from '../components/settings/PaymentMethodsEditor';
import { QrOrderingSection } from '../components/settings/QrOrderingSection';
import { ReceiptSection } from '../components/settings/ReceiptSection';
import { SectionTitle, SettingsCard } from '../components/settings/SettingsCard';
import { TaxesSection } from '../components/settings/TaxesSection';
import type { PatchSettings } from '../components/settings/types';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Toast, type ToastState } from '../components/ui/Toast';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import type { AppSettings } from '../lib/appSettings';

/** Configurações do estabelecimento. Cada bloco é um componente em components/settings. */
export function SettingsPage() {
  const { isAdmin } = useAuth();
  const { settings, loading, save } = useSettings();
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  if (!loading && !loaded) {
    setDraft(settings);
    setLoaded(true);
  }

  const notify = (type: 'success' | 'error', message: string) => setToast({ type, message });
  const patch: PatchSettings = (key, value) =>
    setDraft((d) => ({ ...d, [key]: typeof value === 'object' && value !== null && !Array.isArray(value) ? { ...(d[key] as object), ...value } : value }));

  async function handleSave() {
    setSaving(true);
    try {
      if (isNaN(draft.service_fee_percent) || draft.service_fee_percent < 0 || draft.service_fee_percent > 30) throw new Error('Taxa de serviço deve ficar entre 0 e 30%');
      await save({
        establishment_name: draft.establishment_name.trim() || 'EspetoGestor',
        service_fee_percent: draft.service_fee_percent,
        service_fee_types: draft.service_fee_types,
        delivery_fee_default: Math.max(0, draft.delivery_fee_default || 0),
        discount: { ...draft.discount, presets: draft.discount.presets.filter((p) => p > 0 && p <= 100) },
        payment: draft.payment,
        receipt: draft.receipt,
        qr_ordering: draft.qr_ordering,
        customer_account: draft.customer_account,
        loyalty: { ...draft.loyalty, stamps_needed: Math.max(1, Math.round(draft.loyalty.stamps_needed)) },
      });
      notify('success', 'Configurações salvas');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erro ao salvar');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="flex items-center justify-center py-20 text-zinc-500 dark:text-zinc-400"><Loader2 className="animate-spin mr-2" size={20} /> Carregando…</div>;
  }

  return (
    <div className="space-y-4 max-w-2xl">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <MenuLinkCard onNotify={notify} />
      <SettingsCard title="Sons deste aparelho"><SoundPanel /></SettingsCard>

      <SettingsCard title="Estabelecimento">
        <Input label="Nome do estabelecimento" value={draft.establishment_name} onChange={(e) => patch('establishment_name', e.target.value)} />
        <TaxesSection draft={draft} patch={patch} />
        <SectionTitle>Formas de pagamento</SectionTitle>
        <PaymentMethodsEditor defaultMethod={draft.payment.default} onDefaultChange={(code) => patch('payment', { default: code })} onError={(m) => notify('error', m)} />
        <ReceiptSection draft={draft} patch={patch} />
        <QrOrderingSection draft={draft} patch={patch} />
        <CustomerAccountSection draft={draft} patch={patch} />
        <LoyaltySection draft={draft} patch={patch} />
        {isAdmin ? (
          <Button onClick={() => void handleSave()} disabled={saving}>
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Salvar
          </Button>
        ) : (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Somente administradores podem alterar as configurações.</p>
        )}
      </SettingsCard>

      <AccountSection onNotify={notify} />
      {isAdmin && <MigrationStatusCard />}
      {isAdmin && <ClientErrorsPanel onNotify={notify} />}

      <p className="text-xs text-zinc-500 dark:text-zinc-400">EspetoGestor — dados de demonstração podem existir nas tabelas de produtos e mesas.</p>
    </div>
  );
}
