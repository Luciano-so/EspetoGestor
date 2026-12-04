import { NumberField } from '../ui/NumberField';
import { Switch } from '../ui/Switch';
import { SectionTitle } from './SettingsCard';
import type { SectionProps } from './types';

/**
 * Tudo o que o cliente faz pelo celular, ao ler o QR da mesa: pedir, ver a conta, chamar o garçom e pedir a conta.
 * Fica numa única seção porque o cliente vê tudo numa só página (abas "Pedir" e "Minha conta").
 */
export function CustomerPhoneSection({ draft, patch }: SectionProps) {
  const q = draft.qr_ordering;
  const a = draft.customer_account;
  return (
    <>
      <SectionTitle>Cliente pelo celular (QR da mesa)</SectionTitle>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        O QR de cada mesa abre uma página com as abas <b>Pedir</b> e <b>Minha conta</b>. Escolha abaixo o que fica liberado. Só funciona com a mesa aberta pelo garçom.
      </p>

      <Switch checked={q.enabled} onChange={(enabled) => patch('qr_ordering', { enabled })} title="Aba Pedir: o cliente faz pedidos pelo celular" hint="Os itens chegam para o garçom confirmar." />
      {q.enabled && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pl-1">
          <NumberField label="Itens por pedido (máx.)" value={q.max_items} integer onChange={(v) => patch('qr_ordering', { max_items: v })} />
          <NumberField label="Quantidade por item (máx.)" value={q.max_qty} integer onChange={(v) => patch('qr_ordering', { max_qty: v })} />
          <NumberField label="Intervalo entre pedidos (s)" value={q.cooldown_seconds} integer onChange={(v) => patch('qr_ordering', { cooldown_seconds: v })} />
        </div>
      )}

      <Switch checked={a.enabled} onChange={(enabled) => patch('customer_account', { enabled })} title="Aba Minha conta: o cliente acompanha a conta" hint="Mostra os itens e o total (só leitura), com o código de 6 dígitos da comanda." />
      {a.enabled && (
        <div className="space-y-3 pl-1">
          <Switch checked={a.call_waiter} onChange={(call_waiter) => patch('customer_account', { call_waiter })} title="Botão Chamar garçom" />
          <Switch checked={a.request_bill} onChange={(request_bill) => patch('customer_account', { request_bill })} title="Botão Solicitar conta" hint="Não fecha a comanda; só avisa o garçom." />
          <div className="max-w-xs">
            <NumberField label="Intervalo mínimo entre chamados do mesmo tipo (s)" value={a.request_interval_seconds} integer
              onChange={(v) => patch('customer_account', { request_interval_seconds: Math.max(0, v) })} />
          </div>
        </div>
      )}
    </>
  );
}