import { useMemo, useState } from 'react';
import { CancelItemModal } from '../production/CancelItemModal';
import { Modal } from '../ui/Modal';
import { PaymentModal } from '../payment/PaymentModal';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { printPreBill, printProductionTicket } from '../../lib/print';
import type { Comanda, ComandaItem, Product, TableWithState } from '../../lib/types';
import { comandaLabel, computeBill, markAwaitingPayment, reopenComanda } from '../../services/comandaService';
import { CancelComandaModal, LinkCustomerModal, NotesModal, RewardModal, TableActionModal } from './ComandaActionDialogs';
import { ChargesModal, CourtesyModal, type CourtesyTarget } from './ChargeDialogs';
import { CustomerAccessCard } from './CustomerAccessCard';
import { DetailActions } from './DetailActions';
import { DetailInfoBar } from './DetailInfoBar';
import { ItemPickerModal } from './ItemPickerModal';
import { BillView, NewOrderList, SentOrdersList } from './OrderLists';
import { OrderItemRow } from './OrderItemRow';
import { OrderTabsPanel, type OrderTab } from './OrderTabsPanel';
import { ProductPicker } from './ProductPicker';
import { useComandaItems } from './useComandaItems';
import type { ServiceRequestsState } from './useServiceRequests';

type Notify = (type: 'success' | 'error', message: string) => void;

type Dialog =
  | { kind: 'charges' } | { kind: 'courtesy'; target: CourtesyTarget } | { kind: 'table'; mode: 'move' | 'merge' }
  | { kind: 'reward' } | { kind: 'notes' } | { kind: 'cancel' } | { kind: 'customer' } | { kind: 'payment' }
  | { kind: 'picker'; product: Product } | null;

const sum = (list: ComandaItem[]) => list.reduce((acc, i) => acc + Number(i.total), 0);

/** Janela da comanda aberta: produtos, pedidos, conta e ações. Cada janela auxiliar é um componente próprio. */
export function ComandaDetailModal({ comanda, products, tables, openComandas, requests, accountEnabled, onChanged, notify, onClose }: {
  comanda: Comanda;
  products: Product[];
  tables: TableWithState[];
  openComandas: Comanda[];
  requests: ServiceRequestsState;
  accountEnabled: boolean;
  onChanged: () => Promise<void>;
  notify: Notify;
  onClose: () => void;
}) {
  const { isAdmin } = useAuth();
  const { settings } = useSettings();
  const items = useMemo(() => comanda.comanda_items ?? [], [comanda.comanda_items]);
  const orders = comanda.comanda_orders ?? [];
  const drafts = items.filter((i) => i.prep_status === 'draft');
  const sent = items.filter((i) => i.prep_status !== 'draft');
  const isOpen = comanda.status === 'open';
  const bill = useMemo(() => computeBill(comanda, items), [comanda, items]);
  const label = comandaLabel(comanda);

  const [tab, setTab] = useState<OrderTab>(isOpen || drafts.length > 0 || orders.length === 0 ? 'new' : 'sent');
  const [dialog, setDialog] = useState<Dialog>(null);
  const sellable = useMemo(() => products.filter((p) => p.sellable !== false), [products]);

  const itemActions = useComandaItems({ comanda, items, onChanged, notify, onSent: onClose });

  // Resultado das janelas auxiliares: fecha, avisa e atualiza (algumas também encerram a comanda)
  const finish = (closeDetail = false) => (message: string) => {
    setDialog(null);
    notify('success', message);
    void onChanged();
    if (closeDetail) onClose();
  };
  const dialogError = (message: string) => notify('error', message);
  const base = { onError: dialogError, onClose: () => setDialog(null) };

  function pick(product: Product) {
    if ((product.product_options?.length ?? 0) > 0 || (product.product_variants?.length ?? 0) > 0 || (product.product_sides?.length ?? 0) > 0) {
      setDialog({ kind: 'picker', product });
      return;
    }
    setTab('new');
    void itemActions.launch(product);
  }

  async function changeStatus(action: () => Promise<void>, fallback: string) {
    try { await action(); await onChanged(); } catch (err) { notify('error', err instanceof Error ? err.message : fallback); }
  }

  function printTicket(orderId: string, number: number) {
    printProductionTicket({ label, orderNumber: number, customer: comanda.customer_name, items: items.filter((i) => i.order_id === orderId), notes: comanda.notes });
  }

  const row = (item: ComandaItem) => (
    <OrderItemRow item={item} product={products.find((p) => p.id === item.product_id)} canEdit={isOpen} isAdmin={isAdmin}
      onRemove={(i) => void itemActions.requestRemove(i)}
      onCourtesy={(i) => setDialog({ kind: 'courtesy', target: { id: i.id, name: i.product_name, on: !i.is_courtesy } })}
      onSaveNote={itemActions.saveNote} />
  );

  return (
    <>
      <Modal open onClose={onClose} title={label} wide>
        <div className="space-y-4">
          <DetailInfoBar comanda={comanda} isOpen={isOpen} onCustomer={() => setDialog({ kind: 'customer' })}
            onReward={() => setDialog({ kind: 'reward' })} onNotes={() => setDialog({ kind: 'notes' })} />
          <CustomerAccessCard enabled={accountEnabled} tableToken={tables.find((t) => t.id === comanda.table_id)?.qr_token ?? null} comanda={comanda} requests={requests.byComanda.get(comanda.id) ?? []} busy={requests.busy} onAct={(id, a) => void requests.act(id, a)} />

          <div className={`grid gap-4 min-w-0 ${isOpen ? 'md:grid-cols-2' : ''}`}>
            {isOpen && <ProductPicker products={sellable} addingId={itemActions.addingId} onPick={pick} />}
            <OrderTabsPanel tab={tab} onTab={setTab} draftCount={drafts.length} draftTotal={sum(drafts)} bill={bill}
              sentCount={orders.filter((o) => items.some((i) => i.order_id === o.id)).length}>
              {tab === 'new' ? <NewOrderList drafts={drafts} isOpen={isOpen} renderRow={row} />
                : tab === 'sent' ? <SentOrdersList orders={orders} items={items} renderRow={row} onPrint={printTicket} />
                : <BillView comanda={comanda} items={items} bill={bill} draftCount={drafts.length} onCharges={() => setDialog({ kind: 'charges' })}
                    onPreBill={() => printPreBill({ establishment: settings.establishment_name, label, customer: comanda.customer_name, items: sent, bill })} />}
            </OrderTabsPanel>
          </div>

          <DetailActions isOpen={isOpen} onTable={!!comanda.table_id} hasItems={items.length > 0} draftCount={drafts.length} draftTotal={sum(drafts)}
            total={bill.total} sending={itemActions.sending}
            onMove={() => setDialog({ kind: 'table', mode: 'move' })} onMerge={() => setDialog({ kind: 'table', mode: 'merge' })}
            onCancel={() => setDialog({ kind: 'cancel' })} onSend={() => void itemActions.sendOrder()}
            onAwaiting={() => void changeStatus(() => markAwaitingPayment(comanda.id), 'Erro ao atualizar comanda')}
            onReopen={() => void changeStatus(() => reopenComanda(comanda.id), 'Erro ao reabrir comanda')}
            onPay={() => setDialog({ kind: 'payment' })} />
        </div>
      </Modal>

      <CancelItemModal target={itemActions.itemCancel} sector={null} onClose={() => itemActions.setItemCancel(null)}
        onDone={(msg) => { itemActions.setItemCancel(null); notify('success', msg); void onChanged(); }} />

      {dialog?.kind === 'picker' && (
        <ItemPickerModal product={dialog.product} products={products} busy={itemActions.addingId !== null} onClose={() => setDialog(null)}
          onLaunch={async (extra, qty) => { if (await itemActions.launch(dialog.product, extra, qty)) { setTab('new'); setDialog(null); } }} />
      )}
      {dialog?.kind === 'charges' && <ChargesModal comanda={comanda} bill={bill} onDone={finish()} {...base} />}
      {dialog?.kind === 'courtesy' && <CourtesyModal target={dialog.target} onDone={finish()} {...base} />}
      {dialog?.kind === 'table' && <TableActionModal mode={dialog.mode} comanda={comanda} tables={tables} openComandas={openComandas} onDone={finish(dialog.mode === 'merge')} {...base} />}
      {dialog?.kind === 'reward' && <RewardModal comanda={comanda} products={sellable} onDone={(m) => { setTab('new'); finish()(m); }} {...base} />}
      {dialog?.kind === 'notes' && <NotesModal comanda={comanda} onDone={finish()} {...base} />}
      {dialog?.kind === 'cancel' && <CancelComandaModal comanda={comanda} onDone={finish(true)} {...base} />}
      {dialog?.kind === 'customer' && <LinkCustomerModal comanda={comanda} onDone={finish()} {...base} />}
      {dialog?.kind === 'payment' && <PaymentModal comanda={comanda} items={items} bill={bill} onPaid={finish(true)} onError={dialogError} onClose={() => setDialog(null)} />}
    </>
  );
}
