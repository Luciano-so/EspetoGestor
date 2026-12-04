import { NumberField } from '../ui/NumberField';
import { Switch } from '../ui/Switch';
import { SectionTitle } from './SettingsCard';
import type { SectionProps } from './types';

/** Pedidos feitos pelo celular do cliente (QR Code da mesa). */
export function QrOrderingSection({ draft, patch }: SectionProps) {
  const q = draft.qr_ordering;
  return (
    <>
      <SectionTitle>Pedido pelo QR Code da mesa</SectionTitle>
      <Switch checked={q.enabled} onChange={(enabled) => patch('qr_ordering', { enabled })} title="Aceitar pedidos pelo celular do cliente" />
      {q.enabled && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <NumberField label="Itens por pedido (máx.)" value={q.max_items} integer onChange={(v) => patch('qr_ordering', { max_items: v })} />
          <NumberField label="Quantidade por item (máx.)" value={q.max_qty} integer onChange={(v) => patch('qr_ordering', { max_qty: v })} />
          <NumberField label="Intervalo entre pedidos (s)" value={q.cooldown_seconds} integer onChange={(v) => patch('qr_ordering', { cooldown_seconds: v })} />
        </div>
      )}
    </>
  );
}
