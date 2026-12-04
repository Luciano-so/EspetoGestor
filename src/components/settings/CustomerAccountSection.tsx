import { Switch } from '../ui/Switch';
import { SectionTitle } from './SettingsCard';
import type { SectionProps } from './types';

/** Conta do cliente pelo celular (código de 6 dígitos ou QR) e chamados de garçom e de conta. */
export function CustomerAccountSection({ draft, patch }: SectionProps) {
  return (
    <>
      <SectionTitle>Conta do cliente pelo celular</SectionTitle>
      <Switch checked={draft.customer_account.enabled} onChange={(enabled) => patch('customer_account', { enabled })}
        title="Liberar o acompanhamento da conta e os chamados de atendimento" />
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Ligado: cada comanda ganha um código de 6 dígitos e um QR Code. O cliente vê a conta (somente leitura) e pode chamar o garçom ou pedir a conta.
        Os chamados aparecem na tela de Comandas. Desligado: o código deixa de funcionar e a fila de chamados some.
      </p>
    </>
  );
}
