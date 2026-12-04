import { useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { AccountSection } from '../components/settings/AccountSection';
import { ClientErrorsPanel } from '../components/settings/ClientErrorsPanel';
import { LinksPanel } from '../components/settings/LinksPanel';
import { LoyaltySection } from '../components/settings/LoyaltySection';
import { CashRulesSection } from '../components/settings/CashRulesSection';
import { CustomerPhoneSection } from '../components/settings/CustomerPhoneSection';
import { SoundPanel } from '../components/settings/SoundPanel';
import { MigrationStatusCard } from '../components/settings/MigrationStatusCard';
import { PaymentMethodsEditor } from '../components/settings/PaymentMethodsEditor';
import { ReceiptSection } from '../components/settings/ReceiptSection';
import { SectionTitle, SettingsCard } from '../components/settings/SettingsCard';
import { TaxesSection } from '../components/settings/TaxesSection';
import type { PatchSettings } from '../components/settings/types';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Tabs } from '../components/ui/Tabs';
import { Toast, type ToastState } from '../components/ui/Toast';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import type { AppSettings } from '../lib/appSettings';

type SettingsTab = 'geral' | 'pagamentos' | 'impressao' | 'clientes' | 'links' | 'aparelho' | 'sistema';
/** Configurações do estabelecimento. Cada bloco é um componente em components/settings. */
export function SettingsPage() {
  const { isAdmin } = useAuth();
  const { settings, loading, save } = useSettings();
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [tab, setTab] = useState<SettingsTab>('geral');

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
        cash_rules: draft.cash_rules,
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

  const tabs: { key: SettingsTab; label: string }[] = [
    { key: 'geral', label: 'Geral' },
    { key: 'pagamentos', label: 'Pagamentos e caixa' },
    { key: 'impressao', label: 'Impressão' },
    { key: 'clientes', label: 'Clientes' },
    { key: 'links', label: 'Links' },
    { key: 'aparelho', label: 'Som e conta' },
    ...(isAdmin ? [{ key: 'sistema' as const, label: 'Sistema' }] : []),
  ];
  // Abas que gravam as configurações do estabelecimento compartilham o mesmo botão Salvar
  const saveable = tab === 'geral' || tab === 'pagamentos' || tab === 'impressao' || tab === 'clientes';

  return (
    <div className="space-y-4 max-w-3xl">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}
      <Tabs label="Configurações" value={tab} onChange={setTab} tabs={tabs} />

      {tab === 'geral' && (
        <SettingsCard title="Estabelecimento">
          <Input label="Nome do estabelecimento" value={draft.establishment_name} onChange={(e) => patch('establishment_name', e.target.value)} />
          <TaxesSection draft={draft} patch={patch} />
        </SettingsCard>
      )}
      {tab === 'pagamentos' && (
        <SettingsCard title="Pagamentos e caixa">
          <SectionTitle>Formas de pagamento</SectionTitle>
          <PaymentMethodsEditor defaultMethod={draft.payment.default} onDefaultChange={(code) => patch('payment', { default: code })} onError={(m) => notify('error', m)} />
          <CashRulesSection draft={draft} patch={patch} />
        </SettingsCard>
      )}
      {tab === 'impressao' && (
        <SettingsCard title="Impressão e cupom"><ReceiptSection draft={draft} patch={patch} /></SettingsCard>
      )}
      {tab === 'clientes' && (
        <SettingsCard title="Clientes">
          <CustomerPhoneSection draft={draft} patch={patch} />
          <LoyaltySection draft={draft} patch={patch} />
        </SettingsCard>
      )}
      {saveable && (
        <div className="sticky bottom-3 z-10 flex items-center gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/95 px-4 py-3 shadow-lg backdrop-blur">
          {isAdmin ? (
            <>
              <Button onClick={() => void handleSave()} disabled={saving}>
                {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Salvar
              </Button>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">Salva as alterações de todas as abas acima.</span>
            </>
          ) : (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Somente administradores podem alterar as configurações.</p>
          )}
        </div>
      )}

      {tab === 'links' && <LinksPanel />}
      {tab === 'aparelho' && (
        <>
          <SettingsCard title="Sons deste aparelho"><SoundPanel /></SettingsCard>
          <AccountSection onNotify={notify} />
        </>
      )}
      {tab === 'sistema' && isAdmin && (
        <>
          <MigrationStatusCard />
          <ClientErrorsPanel onNotify={notify} />
        </>
      )}
    </div>
  );
}