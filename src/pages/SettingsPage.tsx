import { useState } from 'react';
import { Loader2, Save, BookOpen, Copy, ExternalLink } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Toast, type ToastState } from '../components/ui/Toast';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { ALL_PAYMENT_METHODS, type AppSettings } from '../lib/appSettings';
import { updateOwnPassword } from '../services/authService';
import { ORDER_TYPE_LABELS, PAYMENT_METHOD_LABELS, type OrderType, type PaymentMethod } from '../lib/types';

function NumField({ label, value, onChange, integer = false }: { label: string; value: number; onChange: (v: number) => void; integer?: boolean }) {
  const [text, setText] = useState(String(value ?? '').replace('.', ','));
  return (
    <Input
      label={label}
      inputMode={integer ? 'numeric' : 'decimal'}
      value={text}
      onChange={(e) => {
        const raw = e.target.value.replace(integer ? /[^\d]/g : /[^\d.,]/g, '');
        setText(raw);
        const n = parseFloat(raw.replace(',', '.'));
        onChange(isNaN(n) ? 0 : integer ? Math.round(n) : n);
      }}
    />
  );
}

export function SettingsPage() {
  const { user, isAdmin, refreshUser } = useAuth();
  const { settings, loading, save } = useSettings();
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const menuUrl = `${window.location.origin}/cardapio`;

  if (!loading && !loaded) {
    setDraft(settings);
    setLoaded(true);
  }

  const patch = <K extends keyof AppSettings>(key: K, value: Partial<AppSettings[K]> | AppSettings[K]) =>
    setDraft((d) => ({ ...d, [key]: typeof value === 'object' && value !== null && !Array.isArray(value) ? { ...(d[key] as object), ...value } : value }));
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  const numText = (v: string) => parseFloat(v.replace(',', '.'));

  async function handleSave() {
    setSaving(true);
    try {
      if (isNaN(draft.service_fee_percent) || draft.service_fee_percent < 0 || draft.service_fee_percent > 30) throw new Error('Taxa de serviço deve ficar entre 0 e 30%');
      if (draft.payment.enabled.length === 0) throw new Error('Mantenha ao menos uma forma de pagamento');
      const payment = {
        enabled: draft.payment.enabled,
        default: draft.payment.enabled.includes(draft.payment.default) ? draft.payment.default : draft.payment.enabled[0],
      };
      await save({
        establishment_name: draft.establishment_name.trim() || 'EspetoGestor',
        service_fee_percent: draft.service_fee_percent,
        service_fee_types: draft.service_fee_types,
        delivery_fee_default: Math.max(0, draft.delivery_fee_default || 0),
        discount: { ...draft.discount, presets: draft.discount.presets.filter((p) => p > 0 && p <= 100) },
        payment,
        receipt: draft.receipt,
        qr_ordering: draft.qr_ordering,
        loyalty: { ...draft.loyalty, stamps_needed: Math.max(1, Math.round(draft.loyalty.stamps_needed)) },
      });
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
        <Input label="Nome do estabelecimento" value={draft.establishment_name} onChange={(e) => patch('establishment_name', e.target.value)} />

        <h3 className="pt-2 text-sm font-semibold text-zinc-900 dark:text-white">Taxas e descontos</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <NumField label="Taxa de serviço (%)" value={draft.service_fee_percent} onChange={(v) => patch('service_fee_percent', v)} />
          <NumField label="Taxa de entrega padrão (R$)" value={draft.delivery_fee_default} onChange={(v) => patch('delivery_fee_default', v)} />
        </div>
        <div>
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">Taxa de serviço já marcada em:</p>
          <div className="flex flex-wrap gap-3">
            {(Object.keys(ORDER_TYPE_LABELS) as OrderType[]).map((t) => (
              <label key={t} className="flex items-center gap-1.5 text-sm text-zinc-700 dark:text-zinc-300">
                <input type="checkbox" checked={draft.service_fee_types.includes(t)} onChange={() => patch('service_fee_types', toggle(draft.service_fee_types, t))}
                  className="rounded border-zinc-300 text-orange-600 focus:ring-orange-500" />
                {ORDER_TYPE_LABELS[t]}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-zinc-500">Vale para comandas novas; pode ser retirada na conta. A entrega padrão só entra em pedidos delivery.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="Atalhos de desconto (%)" value={draft.discount.presets.join(', ')}
            onChange={(e) => patch('discount', { presets: e.target.value.split(/[,\s;]+/).map((x) => parseFloat(x.replace(',', '.'))).filter((n) => !isNaN(n)) })}
            hint="Separe por vírgula. Ex.: 5, 10, 15" />
          <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300 sm:mt-7">
            <input type="checkbox" checked={draft.discount.require_reason} onChange={(e) => patch('discount', { require_reason: e.target.checked })}
              className="rounded border-zinc-300 text-orange-600 focus:ring-orange-500" />
            Exigir motivo no desconto
          </label>
        </div>

        <h3 className="pt-2 text-sm font-semibold text-zinc-900 dark:text-white">Formas de pagamento</h3>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {ALL_PAYMENT_METHODS.map((m: PaymentMethod) => (
            <label key={m} className="flex items-center gap-1.5 text-sm text-zinc-700 dark:text-zinc-300">
              <input type="checkbox" checked={draft.payment.enabled.includes(m)} onChange={() => patch('payment', { enabled: toggle(draft.payment.enabled, m) })}
                className="rounded border-zinc-300 text-orange-600 focus:ring-orange-500" />
              {PAYMENT_METHOD_LABELS[m]}
            </label>
          ))}
          <label className="flex items-center gap-1.5 text-sm text-zinc-700 dark:text-zinc-300 sm:ml-auto">
            Padrão
            <select value={draft.payment.default} onChange={(e) => patch('payment', { default: e.target.value as PaymentMethod })}
              className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 py-1 text-sm">
              {draft.payment.enabled.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
            </select>
          </label>
        </div>

        <h3 className="pt-2 text-sm font-semibold text-zinc-900 dark:text-white">Recibo e impressão</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="Cabeçalho (ex.: slogan)" value={draft.receipt.header} onChange={(e) => patch('receipt', { header: e.target.value })} />
          <Input label="CNPJ / documento" value={draft.receipt.document} onChange={(e) => patch('receipt', { document: e.target.value })} />
          <Input label="Endereço" value={draft.receipt.address} onChange={(e) => patch('receipt', { address: e.target.value })} />
          <Input label="Telefone" value={draft.receipt.phone} onChange={(e) => patch('receipt', { phone: e.target.value })} />
          <Input label="Mensagem final" value={draft.receipt.footer} onChange={(e) => patch('receipt', { footer: e.target.value })} />
          <label className="block">
            <span className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">Largura da bobina</span>
            <select value={draft.receipt.paper_width_mm} onChange={(e) => patch('receipt', { paper_width_mm: Number(e.target.value) as 58 | 80 })}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm">
              <option value={80}>80 mm</option>
              <option value={58}>58 mm</option>
            </select>
          </label>
        </div>

        <h3 className="pt-2 text-sm font-semibold text-zinc-900 dark:text-white">Pedido pelo QR Code da mesa</h3>
        <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          <input type="checkbox" checked={draft.qr_ordering.enabled} onChange={(e) => patch('qr_ordering', { enabled: e.target.checked })}
            className="rounded border-zinc-300 text-orange-600 focus:ring-orange-500" />
          Aceitar pedidos pelo celular do cliente
        </label>
        {draft.qr_ordering.enabled && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <NumField label="Itens por pedido (máx.)" value={draft.qr_ordering.max_items} integer onChange={(v) => patch('qr_ordering', { max_items: v })} />
            <NumField label="Quantidade por item (máx.)" value={draft.qr_ordering.max_qty} integer onChange={(v) => patch('qr_ordering', { max_qty: v })} />
            <NumField label="Intervalo entre pedidos (s)" value={draft.qr_ordering.cooldown_seconds} integer onChange={(v) => patch('qr_ordering', { cooldown_seconds: v })} />
          </div>
        )}

        <h3 className="pt-2 text-sm font-semibold text-zinc-900 dark:text-white">Fidelidade</h3>
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 p-4 space-y-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-white">
            <input type="checkbox" checked={draft.loyalty.enabled} onChange={(e) => patch('loyalty', { enabled: e.target.checked })}
              className="rounded border-zinc-300 text-orange-600 focus:ring-orange-500" />
            Programa de fidelidade (cartão de selos)
          </label>
          {draft.loyalty.enabled && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input label="Categoria que dá selo" value={draft.loyalty.category} onChange={(e) => patch('loyalty', { category: e.target.value })} />
              <NumField label="Selos para o brinde" value={draft.loyalty.stamps_needed} integer onChange={(v) => patch('loyalty', { stamps_needed: v })} />
              <Input label="Variação do brinde" value={draft.loyalty.reward_variant} onChange={(e) => patch('loyalty', { reward_variant: e.target.value })} />
            </div>
          )}
          <p className="text-xs text-zinc-500">Ex.: a cada 10 espetinhos comprados, o 11º (Avulso) é grátis. Os selos entram quando a conta do cliente cadastrado é fechada.</p>
        </div>        {isAdmin ? (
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
