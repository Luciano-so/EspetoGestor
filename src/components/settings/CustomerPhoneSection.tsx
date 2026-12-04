import { NumberField } from '../ui/NumberField';
import { Switch } from '../ui/Switch';
import { FeatureCard, FieldGrid, OptionList } from './FeatureCard';
import { SectionTitle } from './SettingsCard';
import type { SectionProps } from './types';

/**
 * O que o cliente faz pelo celular ao ler o QR da mesa e digitar o código: pedir e acompanhar a conta.
 * Os dois ficam na mesma página do cliente (abas "Pedir" e "Minha conta").
 */
export function CustomerPhoneSection({ draft, patch }: SectionProps) {
  const q = draft.qr_ordering;
  const a = draft.customer_account;
  return (
    <>
      <SectionTitle>Cliente pelo celular</SectionTitle>
      <p className="-mt-1 text-xs text-zinc-500 dark:text-zinc-400">
        O QR de cada mesa abre uma página onde o cliente digita o código da comanda (informado pelo garçom). Só funciona com a mesa aberta.
      </p>

      <FeatureCard title="Pedir pelo celular" description="Aba Pedir: o cliente escolhe os itens e o garçom confirma." enabled={q.enabled} onToggle={(enabled) => patch('qr_ordering', { enabled })}>
        <FieldGrid>
          <NumberField label="Itens por pedido (máx.)" value={q.max_items} integer onChange={(v) => patch('qr_ordering', { max_items: v })} />
          <NumberField label="Quantidade por item (máx.)" value={q.max_qty} integer onChange={(v) => patch('qr_ordering', { max_qty: v })} />
          <NumberField label="Intervalo entre pedidos (s)" value={q.cooldown_seconds} integer onChange={(v) => patch('qr_ordering', { cooldown_seconds: v })} />
        </FieldGrid>
      </FeatureCard>

      <FeatureCard title="Acompanhar a conta" description="Aba Minha conta: itens e total em tempo real, somente leitura." enabled={a.enabled} onToggle={(enabled) => patch('customer_account', { enabled })}>
        <OptionList>
          <Switch checked={a.call_waiter} onChange={(call_waiter) => patch('customer_account', { call_waiter })} title="Botão Chamar garçom" hint="O chamado aparece na tela de Comandas, com alarme." />
          <Switch checked={a.request_bill} onChange={(request_bill) => patch('customer_account', { request_bill })} title="Botão Solicitar conta" hint="Não fecha a comanda; só avisa o garçom." />
        </OptionList>
        <FieldGrid>
          <NumberField label="Intervalo entre chamados iguais (s)" value={a.request_interval_seconds} integer
            onChange={(v) => patch('customer_account', { request_interval_seconds: Math.max(0, v) })} />
        </FieldGrid>
      </FeatureCard>
    </>
  );
}