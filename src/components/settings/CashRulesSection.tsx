import { NumberField } from '../ui/NumberField';
import { SectionTitle } from './SettingsCard';
import type { SectionProps } from './types';

/** Regras do caixa. */
export function CashRulesSection({ draft, patch }: SectionProps) {
  return (
    <>
      <SectionTitle>Caixa</SectionTitle>
      <div className="max-w-xs">
        <NumberField label="Recusar vendas se o caixa estiver aberto há mais de (horas)" value={draft.cash_rules.max_open_hours} integer
          onChange={(v) => patch('cash_rules', { max_open_hours: v })} />
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        0 desliga a regra. Com um valor (ex.: 16), quem tentar fechar uma comanda com o caixa de ontem ainda aberto é avisado para fechá-lo e abrir um novo antes de vender.
      </p>
    </>
  );
}