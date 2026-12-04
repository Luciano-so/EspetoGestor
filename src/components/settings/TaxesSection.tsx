import { Input } from '../ui/Input';
import { NumberField } from '../ui/NumberField';
import { Switch } from '../ui/Switch';
import { ORDER_TYPE_LABELS, type OrderType } from '../../lib/types';
import { SectionTitle } from './SettingsCard';
import type { SectionProps } from './types';

const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

/** Taxa de serviço, taxa de entrega padrão e regras de desconto. */
export function TaxesSection({ draft, patch }: SectionProps) {
  return (
    <>
      <SectionTitle>Taxas e descontos</SectionTitle>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <NumberField label="Taxa de serviço (%)" value={draft.service_fee_percent} onChange={(v) => patch('service_fee_percent', v)} />
        <NumberField label="Taxa de entrega padrão (R$)" value={draft.delivery_fee_default} onChange={(v) => patch('delivery_fee_default', v)} />
      </div>

      <fieldset>
        <legend className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">Taxa de serviço já marcada em:</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {(Object.keys(ORDER_TYPE_LABELS) as OrderType[]).map((t) => (
            <label key={t} className="flex items-center gap-1.5 text-sm text-zinc-700 dark:text-zinc-300">
              <input type="checkbox" checked={draft.service_fee_types.includes(t)} onChange={() => patch('service_fee_types', toggle(draft.service_fee_types, t))}
                className="rounded border-zinc-300 text-orange-600 focus:ring-orange-500" />
              {ORDER_TYPE_LABELS[t]}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Vale para comandas novas; pode ser retirada na conta. A entrega padrão só entra em pedidos delivery.</p>
      </fieldset>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
        <Input label="Atalhos de desconto (%)" hint="Separe por vírgula. Ex.: 5, 10, 15" value={draft.discount.presets.join(', ')}
          onChange={(e) => patch('discount', { presets: e.target.value.split(/[,\s;]+/).map((x) => parseFloat(x.replace(',', '.'))).filter((n) => !isNaN(n)) })} />
        <div className="sm:mt-7">
          <Switch checked={draft.discount.require_reason} onChange={(v) => patch('discount', { require_reason: v })} title="Exigir motivo no desconto" />
        </div>
      </div>
    </>
  );
}
