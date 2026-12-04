import { useState } from 'react';
import type { CancelTarget } from '../production/CancelItemModal';
import { getAutoPrintTicket, printProductionTicket } from '../../lib/print';
import type { Comanda, ComandaItem, ItemSide, Product } from '../../lib/types';
import {
  addComandaItem, comandaLabel, deleteComandaItem, sendComandaOrder, updateComandaItemNotes,
} from '../../services/comandaService';

export interface LaunchExtra {
  option_label?: string | null;
  notes?: string | null;
  variant?: { name: string; price: number } | null;
  sides?: ItemSide[] | null;
  takeaway?: boolean;
}

type Notify = (type: 'success' | 'error', message: string) => void;

/** Ações sobre os itens da comanda aberta: lançar, observar, remover (com confirmação) e enviar o pedido. */
export function useComandaItems({ comanda, items, onChanged, notify, onSent }: {
  comanda: Comanda;
  items: ComandaItem[];
  onChanged: () => Promise<void>;
  notify: Notify;
  /** Chamado depois de enviar o pedido (a tela volta para a lista de mesas). */
  onSent: () => void;
}) {
  const [addingId, setAddingId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [itemCancel, setItemCancel] = useState<CancelTarget | null>(null);

  const fail = (err: unknown, fallback: string) => notify('error', err instanceof Error ? err.message : fallback);

  async function launch(product: Product, extra: LaunchExtra = {}, quantity = 1): Promise<boolean> {
    setAddingId(product.id);
    try {
      await addComandaItem(comanda.id, product, quantity, extra);
      await onChanged();
      return true;
    } catch (err) {
      fail(err, 'Erro ao adicionar item');
      return false;
    } finally {
      setAddingId(null);
    }
  }

  async function saveNote(itemId: string, text: string, option: string | null, takeaway?: boolean): Promise<boolean> {
    try {
      await updateComandaItemNotes(itemId, text, option, takeaway);
      await onChanged();
      return true;
    } catch (err) {
      fail(err, 'Erro ao salvar observação');
      return false;
    }
  }

  /** Rascunho sai na hora; item já enviado vira cancelamento com quantidade e motivo (CancelItemModal). */
  async function requestRemove(item: ComandaItem) {
    if (item.prep_status !== 'draft') {
      setItemCancel({
        id: item.id,
        label: comandaLabel(comanda),
        productName: item.product_name,
        max: +(Number(item.quantity) - Number(item.delivered_quantity ?? 0)).toFixed(3),
      });
      return;
    }
    try {
      await deleteComandaItem(item.id);
      await onChanged();
    } catch (err) {
      fail(err, 'Erro ao remover item');
    }
  }
  async function sendOrder() {
    if (sending) return;
    setSending(true);
    try {
      const drafts = items.filter((i) => i.prep_status === 'draft');
      const r = await sendComandaOrder(comanda.id);
      const label = comandaLabel(comanda);
      if (getAutoPrintTicket()) {
        printProductionTicket({ label, orderNumber: r.number, customer: comanda.customer_name, items: drafts, notes: comanda.notes });
      }
      onSent();
      await onChanged();
      notify('success', `${label}: Pedido #${r.number} enviado para a produção (${r.items} ${r.items === 1 ? 'item' : 'itens'})`);
    } catch (err) {
      fail(err, 'Erro ao enviar pedido');
    } finally {
      setSending(false);
    }
  }

  return {
    addingId, sending, itemCancel, setItemCancel,
    launch, saveNote, requestRemove, sendOrder,
  };
}
