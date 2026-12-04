import { useState } from 'react';
import { Gift, Loader2, Percent } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Switch } from '../ui/Switch';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { formatCurrency } from '../../lib/format';
import type { Comanda } from '../../lib/types';
import { setComandaCharges, setItemCourtesy, type Bill } from '../../services/comandaService';
import { AmountInput } from './AmountInput';
import type { DialogCallbacks } from './dialogTypes';

/** Taxa de serviço, taxa de entrega e desconto da conta. */
export function ChargesModal({ comanda, bill, onDone, onError, onClose }: DialogCallbacks & { comanda: Comanda; bill: Bill }) {
  const { isAdmin } = useAuth();
  const { settings } = useSettings();
  const [service, setService] = useState(!!comanda.service_fee_enabled);
  const [discount, setDiscount] = useState(Number(comanda.discount_amount ?? 0));
  const [reason, setReason] = useState(comanda.discount_reason ?? '');
  const [delivery, setDelivery] = useState(Number(comanda.delivery_fee ?? 0));
  const [saving, setSaving] = useState(false);

  const pct = Number(comanda.service_fee_percent ?? settings.service_fee_percent);
  const needsReason = discount > 0 && settings.discount.require_reason && isAdmin;

  async function save() {
    setSaving(true);
    try {
      await setComandaCharges({
        comandaId: comanda.id, serviceFeeEnabled: service, discount,
        discountReason: reason.trim() || (discount > 0 ? 'Sem motivo informado' : ''), deliveryFee: delivery,
      });
      onDone('Conta atualizada');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao atualizar a conta');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={() => !saving && onClose()} title="Taxas e desconto">
      <div className="space-y-4">
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 px-4 py-3">
          <Switch checked={service} onChange={setService} title={`Taxa de serviço (${pct}%)`}
            hint={`${formatCurrency(Math.round(bill.subtotal * pct) / 100)} sobre ${formatCurrency(bill.subtotal)}`} />
        </div>
        {comanda.order_type === 'delivery' && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Taxa de entrega</span>
            <AmountInput value={delivery} onChange={setDelivery} label="Taxa de entrega" />
          </div>
        )}
        <div className={`space-y-2 rounded-xl border border-zinc-200 dark:border-zinc-700 p-4 ${isAdmin ? '' : 'opacity-60'}`}>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-zinc-900 dark:text-white flex items-center gap-1.5"><Percent size={15} /> Desconto</span>
            {isAdmin ? <AmountInput value={discount} onChange={setDiscount} label="Desconto" /> : <span className="text-sm font-semibold">{formatCurrency(discount)}</span>}
          </div>
          {isAdmin ? (
            <>
              <div className="flex gap-1.5">
                {settings.discount.presets.map((p) => (
                  <button key={p} type="button" onClick={() => setDiscount(Math.round(bill.subtotal * p) / 100)}
                    className="rounded-full border border-zinc-300 dark:border-zinc-700 px-2.5 py-0.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:border-orange-400">{p}%</button>
                ))}
                {discount > 0 && <button type="button" onClick={() => setDiscount(0)} className="ml-auto text-xs text-red-500">Tirar desconto</button>}
              </div>
              {discount > 0 && settings.discount.require_reason && (
                <Input label="Motivo do desconto *" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: cliente frequente" />
              )}
            </>
          ) : (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Somente administradores podem dar desconto.</p>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Voltar</Button>
          <Button onClick={() => void save()} disabled={saving || (needsReason && !reason.trim())}>
            {saving && <Loader2 size={16} className="animate-spin" />} Salvar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export interface CourtesyTarget { id: string; name: string; on: boolean }

/** Dá ou retira a cortesia de um item (registrada no histórico). */
export function CourtesyModal({ target, onDone, onError, onClose }: DialogCallbacks & { target: CourtesyTarget }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await setItemCourtesy(target.id, target.on, reason);
      onDone(target.on ? 'Item marcado como cortesia' : 'Cortesia retirada');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao atualizar o item');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={target.on ? 'Dar cortesia' : 'Retirar cortesia'}>
      <div className="space-y-4">
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          <b>{target.name}</b> {target.on ? 'passa a sair sem custo para o cliente. Fica registrado no histórico.' : 'volta a ser cobrado.'}
        </p>
        {target.on && <Input label="Motivo *" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: demora no pedido" autoFocus />}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Voltar</Button>
          <Button onClick={() => void confirm()} disabled={busy || (target.on && !reason.trim())}><Gift size={16} /> Confirmar</Button>
        </div>
      </div>
    </Modal>
  );
}
