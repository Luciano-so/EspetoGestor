import { useState } from 'react';
import { Check, Loader2, Plus } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { Switch } from '../ui/Switch';
import { useSettings } from '../../context/SettingsContext';
import { savePaymentMethod } from '../../services/paymentService';
import type { PaymentMethodInfo } from '../../lib/payments';

/** Código a partir do nome: "Vale Refeição" vira "vale_refeicao". */
const slug = (name: string) =>
  name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);

function MethodRow({ method, onSaved, onError }: { method: PaymentMethodInfo; onSaved: () => Promise<void>; onError: (m: string) => void }) {
  const [label, setLabel] = useState(method.label);
  const [saving, setSaving] = useState(false);
  const changed = label.trim() !== method.label;

  async function save(patch: Partial<PaymentMethodInfo>) {
    setSaving(true);
    try {
      await savePaymentMethod({ ...method, label: label.trim() || method.label, ...patch });
      await onSaved();
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Erro ao salvar');
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-2">
      <div className="flex flex-1 basis-56 items-center gap-2">
        <Input aria-label={`Nome de ${method.code}`} value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} className="!h-9 !py-1" />
        {changed && (
          <Button size="sm" variant="outline" ariaLabel="Salvar nome" disabled={saving} onClick={() => void save({})}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          </Button>
        )}
      </div>
      <span className="text-xs text-zinc-500 dark:text-zinc-400">{method.is_cash ? 'Dinheiro (dá troco)' : 'Sem troco'}</span>
      <Switch checked={method.active} disabled={saving || method.code === 'cash'} onChange={(active) => void save({ active })} title={method.active ? 'Ativa' : 'Inativa'} />
    </li>
  );
}

/** Cadastro das formas de pagamento aceitas e da que já vem selecionada no fechamento da conta. */
export function PaymentMethodsEditor({ defaultMethod, onDefaultChange, onError }: {
  defaultMethod: string;
  onDefaultChange: (code: string) => void;
  onError: (message: string) => void;
}) {
  const { paymentMethods, activePaymentMethods, reload } = useSettings();
  const [name, setName] = useState('');
  const [isCash, setIsCash] = useState(false);
  const [adding, setAdding] = useState(false);

  async function add() {
    const code = slug(name);
    if (code.length < 2) return onError('Informe um nome para a forma de pagamento');
    if (paymentMethods.some((m) => m.code === code)) return onError('Já existe uma forma de pagamento com esse nome');
    setAdding(true);
    try {
      await savePaymentMethod({ code, label: name.trim(), short_label: null, is_cash: isCash, active: true, sort_order: paymentMethods.length + 1 });
      setName('');
      setIsCash(false);
      await reload();
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Erro ao salvar');
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {paymentMethods.map((m) => <MethodRow key={`${m.code}-${m.label}`} method={m} onSaved={reload} onError={onError} />)}
      </ul>

      <div className="flex flex-wrap items-end gap-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 p-3">
        <div className="flex-1 basis-48">
          <Input label="Nova forma de pagamento" value={name} maxLength={40} placeholder="ex.: Vale-refeição" onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void add(); } }} />
        </div>
        <div className="pb-2.5"><Switch checked={isCash} onChange={setIsCash} title="É dinheiro (dá troco)" /></div>
        <Button variant="outline" disabled={adding || !name.trim()} onClick={() => void add()}>
          {adding ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Adicionar
        </Button>
      </div>

      <div className="max-w-xs">
        <Select label="Já selecionada ao receber" value={defaultMethod} onChange={(e) => onDefaultChange(e.target.value)}>
          {activePaymentMethods.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
        </Select>
      </div>
    </div>
  );
}
