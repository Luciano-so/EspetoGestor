import { Input } from '../ui/Input';
import { NumberField } from '../ui/NumberField';
import { FeatureCard, FieldGrid } from './FeatureCard';
import { SectionTitle } from './SettingsCard';
import type { SectionProps } from './types';

/** Cartão de selos (fidelidade). */
export function LoyaltySection({ draft, patch }: SectionProps) {
  const l = draft.loyalty;
  return (
    <>
      <SectionTitle>Fidelidade</SectionTitle>
      <FeatureCard title="Programa de fidelidade (cartão de selos)"
        description="Ex.: a cada 10 espetinhos comprados, o 11º (Avulso) é grátis. Os selos entram quando a conta do cliente cadastrado é fechada."
        enabled={l.enabled} onToggle={(enabled) => patch('loyalty', { enabled })}>
        <FieldGrid>
          <Input label="Categoria que dá selo" value={l.category} onChange={(e) => patch('loyalty', { category: e.target.value })} />
          <NumberField label="Selos para o brinde" value={l.stamps_needed} integer onChange={(v) => patch('loyalty', { stamps_needed: v })} />
          <Input label="Variação do brinde" value={l.reward_variant} onChange={(e) => patch('loyalty', { reward_variant: e.target.value })} />
        </FieldGrid>
      </FeatureCard>
    </>
  );
}