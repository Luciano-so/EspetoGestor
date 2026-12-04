import { Input } from '../ui/Input';
import { NumberField } from '../ui/NumberField';
import { Switch } from '../ui/Switch';
import { SectionTitle } from './SettingsCard';
import type { SectionProps } from './types';

/** Cartão de selos (fidelidade). */
export function LoyaltySection({ draft, patch }: SectionProps) {
  const l = draft.loyalty;
  return (
    <>
      <SectionTitle>Fidelidade</SectionTitle>
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 p-4 space-y-3">
        <Switch checked={l.enabled} onChange={(enabled) => patch('loyalty', { enabled })} title="Programa de fidelidade (cartão de selos)" />
        {l.enabled && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input label="Categoria que dá selo" value={l.category} onChange={(e) => patch('loyalty', { category: e.target.value })} />
            <NumberField label="Selos para o brinde" value={l.stamps_needed} integer onChange={(v) => patch('loyalty', { stamps_needed: v })} />
            <Input label="Variação do brinde" value={l.reward_variant} onChange={(e) => patch('loyalty', { reward_variant: e.target.value })} />
          </div>
        )}
        <p className="text-xs text-zinc-500 dark:text-zinc-400">Ex.: a cada 10 espetinhos comprados, o 11º (Avulso) é grátis. Os selos entram quando a conta do cliente cadastrado é fechada.</p>
      </div>
    </>
  );
}
