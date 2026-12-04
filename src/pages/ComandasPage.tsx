import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus, Minus, Trash2, X, Loader2, Clock, User, StickyNote, Ban, CheckCircle2, Split,
  Banknote, QrCode, CreditCard, Wallet, Users, Search, Receipt, Pencil, Send, Lock, Undo2, AlertTriangle,
  ShoppingBag, Bike, Store, ArrowLeftRight, Combine, Printer, Gift, Percent, Smartphone, Star, LayoutGrid, MapPin, Phone,
} from 'lucide-react';
import QRCode from 'qrcode';
import { supabase } from '../lib/supabase';
import { CustomerPicker, formatPhone } from '../components/customers/CustomerPicker';
import { printPreBill, printProductionTicket, printReceipt, printTableQrCodes, getAutoPrintTicket, setAutoPrintTicket } from '../lib/print';
import type { Customer, ItemSide, OrderType } from '../lib/types';
import { SidesPicker, SidesSummary } from '../components/comandas/SidesPicker';
import { sidesExtraPrice } from '../lib/sides';
import { CancelItemModal, type CancelTarget } from '../components/production/CancelItemModal';
import { Button } from '../components/ui/Button';
import { Input, Textarea } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Toast, type ToastState } from '../components/ui/Toast';
import { formatCurrency, formatTime } from '../lib/format';
import {
  PAYMENT_METHOD_LABELS, PREP_SECTOR_LABELS, PREP_STATUS_LABELS,
  type Comanda, type ComandaItem, type ComandaOrder, type PaymentMethod, type PrepStatus, type Product, type SalePayment, type TableWithState,
} from '../lib/types';

const PREP_STATUS_CHIP: Record<PrepStatus, string> = {
  draft: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  none: '',
  waiting_production: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  in_production: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400',
  waiting_kitchen: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-400',
  waiting_grill: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-400',
  ready: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  delivered: 'bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300',
  cancelled: 'bg-red-100 text-red-700 line-through dark:bg-red-500/15 dark:text-red-400',
}
import {
  addTable, listBoard, openComanda, addComandaItem, deleteComandaItem, sendComandaOrder, updateComandaItemNotes, updateComandaNotes,
  markAwaitingPayment, reopenComanda, cancelComanda, closeComanda, computeBill, comandaLabel, setComandaCharges, setItemCourtesy,
  moveComanda, mergeComandas, redeemLoyaltyReward, linkComandaCustomer,
} from '../services/comandaService';
import { listProducts } from '../services/productService';
import { useSettings } from '../context/SettingsContext';

const ORDER_TYPE_UI: Record<Exclude<OrderType, 'table'>, { icon: typeof Store; label: string }> = {
  counter: { icon: Store, label: 'Balcão' },
  takeaway: { icon: ShoppingBag, label: 'Viagem' },
  delivery: { icon: Bike, label: 'Delivery' },
};
import { useAuth } from '../context/AuthContext';

const METHOD_UI: Record<PaymentMethod, { icon: typeof Banknote; short: string }> = {
  cash: { icon: Banknote, short: 'Dinheiro' },
  pix: { icon: QrCode, short: 'Pix' },
  card_debit: { icon: CreditCard, short: 'Débito' },
  card_credit: { icon: Wallet, short: 'Crédito' },
};

function AmountInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const fmt = (v: number) => (v ? v.toFixed(2).replace('.', ',') : '');
  const [text, setText] = useState(fmt(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setText(fmt(value)); }, [value, focused]);
  return (
    <div className="relative w-32 shrink-0">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400">R$</span>
      <input
        inputMode="decimal"
        value={text}
        placeholder="0,00"
        onFocus={(e) => { setFocused(true); e.target.select(); }}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const t = e.target.value.replace(/[^\d,.]/g, '');
          setText(t);
          const n = parseFloat(t.replace(',', '.'));
          onChange(isNaN(n) ? 0 : Math.round(n * 100) / 100);
        }}
        className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 pl-9 pr-3 py-2 text-right text-sm font-semibold tabular-nums text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
      />
    </div>
  );
}

export function ComandasPage() {
  const { user, isAdmin } = useAuth();
  const { settings } = useSettings();
  const PAYMENT_METHODS = settings.payment.enabled;
  const defaultMethod = settings.payment.default;
  const establishment = settings.establishment_name;
  const loyalty = settings.loyalty;
  const [tables, setTables] = useState<TableWithState[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [openModal, setOpenModal] = useState<TableWithState | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [notes, setNotes] = useState('');

  const [detailComanda, setDetailComanda] = useState<Comanda | null>(null);
  const [items, setItems] = useState<ComandaItem[]>([]);
  const [orders, setOrders] = useState<ComandaOrder[]>([]);
  const [sending, setSending] = useState(false);
  const [orderTab, setOrderTab] = useState<'new' | 'sent' | 'bill'>('new');
  // Remoções de itens já enviados ficam pendentes até a confirmação no final
  const [pendingRemovals, setPendingRemovals] = useState<Set<string>>(new Set());
  const [itemCancel, setItemCancel] = useState<CancelTarget | null>(null);
  const [reviewRemovals, setReviewRemovals] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [productCategory, setProductCategory] = useState('all');
  const [itemQty, setItemQty] = useState('1');
  const [notesEditing, setNotesEditing] = useState('');
  const [notesOpen, setNotesOpen] = useState(false);

  const [cancelTarget, setCancelTarget] = useState<Comanda | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [payments, setPayments] = useState<SalePayment[]>([{ method: settings.payment.default, amount: 0 }]);
  const [closing, setClosing] = useState(false);

  const [others, setOthers] = useState<Comanda[]>([]);
  const [boardTab, setBoardTab] = useState<'tables' | 'others'>('tables');

  // Nova venda sem mesa / abertura com cliente
  const [newType, setNewType] = useState<OrderType>('counter');
  const [newSaleOpen, setNewSaleOpen] = useState(false);
  const [newCustomer, setNewCustomer] = useState<Customer | null>(null);
  const [newPhone, setNewPhone] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [pickCustomerFor, setPickCustomerFor] = useState<'new' | 'detail' | null>(null);

  // Taxas / desconto / cortesia / mesas
  const [chargesOpen, setChargesOpen] = useState(false);
  const [chService, setChService] = useState(true);
  const [chDiscount, setChDiscount] = useState(0);
  const [chReason, setChReason] = useState('');
  const [chDelivery, setChDelivery] = useState(0);
  const [savingCharges, setSavingCharges] = useState(false);
  const [courtesyItem, setCourtesyItem] = useState<{ id: string; name: string; on: boolean } | null>(null);
  const [courtesyReason, setCourtesyReason] = useState('');
  const [tableAction, setTableActionRaw] = useState<'move' | 'merge' | null>(null);
  const [tableTarget, setTableTarget] = useState<{ tableId: string; comanda: Comanda | null; label: string } | null>(null);
  const setTableAction = (a: 'move' | 'merge' | null) => { setTableActionRaw(a); setTableTarget(null); };
  const [rewardOpen, setRewardOpen] = useState(false);
  const [printReceiptAfter, setPrintReceiptAfter] = useState(false);
  const [autoTicket, setAutoTicket] = useState(getAutoPrintTicket());

  const allOpen = useMemo(
    () => [...tables.map((t) => t.comanda).filter((c): c is Comanda => !!c), ...others],
    [tables, others],
  );

  async function load() {
    try {
      const [board, ps] = await Promise.all([listBoard(), listProducts(false)]);
      const ts = board.tables;
      setTables(ts);
      setOthers(board.others);
      setProducts(ps.filter((p) => p.active));
      if (detailRef.current) {
        const fresh = [...ts.map((t) => t.comanda), ...board.others].find((c) => c?.id === detailRef.current);
        if (fresh) {
          setDetailComanda(fresh);
          setItems(fresh.comanda_items ?? []);
          setOrders(fresh.comanda_orders ?? []);
        } else {
          setDetailComanda(null);
        }
      }
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao carregar dados' });
    } finally {
      setLoading(false);
    }
  }

  // A comanda aberta no modal, para o load() chamado pelo tempo real
  const detailRef = useRef<string | null>(null);
  useEffect(() => { detailRef.current = detailComanda?.id ?? null; }, [detailComanda?.id]);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    load();

    // Tempo real: pedidos feitos pelo cliente (QR Code) e mudanças de outras telas
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => loadRef.current(), 400); };
    const channel = supabase
      .channel('comandas-board')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'comanda_items' }, (payload) => {
        const row = payload.new as { origin?: string; comanda_id: string; product_name: string; quantity: number };
        if (row.origin === 'qr') {
          setToast({ type: 'success', message: `Novo pedido pelo QR Code: ${row.quantity}× ${row.product_name}` });
        }
        refresh();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'comandas' }, refresh)
      .subscribe();
    return () => { if (timer) clearTimeout(timer); supabase.removeChannel(channel); };
  }, []);

  async function handleOpenComanda() {
    if (!openModal || !user) return;
    try {
      await openComanda({
        tableId: openModal.id, customerName: newCustomer?.name ?? customerName, customerId: newCustomer?.id,
        customerPhone: newCustomer?.phone, notes, userId: user.id,
      });
      setOpenModal(null);
      setCustomerName('');
      setNotes('');
      setNewCustomer(null);
      await load();
      setToast({ type: 'success', message: `Comanda aberta na Mesa ${openModal.number}` });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao abrir comanda' });
    }
  }

  function startNewSale(type: OrderType) {
    setNewType(type);
    setNewCustomer(null);
    setCustomerName('');
    setNewPhone('');
    setNewAddress('');
    setNotes('');
    setNewSaleOpen(true);
  }

  async function handleNewSale() {
    if (!user) return;
    if (newType === 'delivery' && !newAddress.trim()) return setToast({ type: 'error', message: 'Informe o endereço de entrega' });
    try {
      const c = await openComanda({
        orderType: newType, customerName: newCustomer?.name ?? customerName.trim(), customerId: newCustomer?.id,
        customerPhone: newPhone || newCustomer?.phone, deliveryAddress: newAddress, notes, userId: user.id,
      });
      setNewSaleOpen(false);
      setBoardTab('others');
      await load();
      openDetail({ ...c, comanda_items: [], comanda_orders: [] });
      setToast({ type: 'success', message: `${c.label ?? 'Venda'} aberta` });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao abrir venda' });
    }
  }

  function openDetail(c: Comanda) {
    setDetailComanda(c);
    setItems(c.comanda_items ?? []);
    setOrders(c.comanda_orders ?? []);
    setPendingRemovals(new Set());
    setOrderTab((c.comanda_items ?? []).some((i) => i.prep_status === 'draft') || !(c.comanda_orders ?? []).length ? 'new' : 'sent');
    setProductCategory('all');
    setNotesEditing(c.notes ?? '');
  }

  async function run(fn: () => Promise<unknown>, ok?: string) {
    try {
      await fn();
      await load();
      if (ok) setToast({ type: 'success', message: ok });
      return true;
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro' });
      return false;
    }
  }

  function openCharges() {
    if (!detailComanda) return;
    setChService(!!detailComanda.service_fee_enabled);
    setChDiscount(Number(detailComanda.discount_amount ?? 0));
    setChReason(detailComanda.discount_reason ?? '');
    setChDelivery(Number(detailComanda.delivery_fee ?? 0));
    setChargesOpen(true);
  }

  async function saveCharges() {
    if (!detailComanda) return;
    setSavingCharges(true);
    const ok = await run(() => setComandaCharges({
      comandaId: detailComanda.id, serviceFeeEnabled: chService, discount: chDiscount, discountReason: chReason.trim() || (chDiscount > 0 ? 'Sem motivo informado' : ''), deliveryFee: chDelivery,
    }), 'Conta atualizada');
    setSavingCharges(false);
    if (ok) setChargesOpen(false);
  }

  async function saveCourtesy() {
    if (!courtesyItem) return;
    const ok = await run(() => setItemCourtesy(courtesyItem.id, courtesyItem.on, courtesyReason),
      courtesyItem.on ? 'Item marcado como cortesia' : 'Cortesia retirada');
    if (ok) setCourtesyItem(null);
  }

  async function handleTableAction(targetTableId: string, targetComanda: Comanda | null) {
    if (!detailComanda || !tableAction) return;
    const label = comandaLabel(detailComanda);
    const ok = tableAction === 'move'
      ? await run(() => moveComanda(detailComanda.id, targetTableId), `${label} movida`)
      : await run(() => mergeComandas(detailComanda.id, targetComanda!.id), `${label} juntada com ${comandaLabel(targetComanda)}`);
    if (ok) {
      setTableAction(null);
      if (tableAction === 'merge') setDetailComanda(null);
    }
  }

  async function handlePickCustomer(c: Customer) {
    if (pickCustomerFor === 'new') {
      setNewCustomer(c);
      if (c.phone) setNewPhone(c.phone);
      if (c.address && !newAddress) setNewAddress(c.address);
    } else if (pickCustomerFor === 'detail' && detailComanda) {
      await run(() => linkComandaCustomer(detailComanda.id, c), `Cliente ${c.name} vinculado`);
    }
    setPickCustomerFor(null);
  }

  async function handleRedeem(productId: string) {
    if (!detailComanda) return;
    const ok = await run(() => redeemLoyaltyReward(detailComanda.id, productId), 'Brinde adicionado ao novo pedido');
    if (ok) { setRewardOpen(false); setOrderTab('new'); }
  }

  function ticketFor(orderId: string | null, orderNumber?: number | null) {
    if (!detailComanda) return;
    const list = items.filter((i) => (orderId ? i.order_id === orderId : i.prep_status === 'draft'));
    printProductionTicket({
      label: comandaLabel(detailComanda), orderNumber, customer: detailComanda.customer_name,
      items: list, notes: detailComanda.notes,
    });
  }

  async function printQrSheet() {
    const base = window.location.origin;
    const list = await Promise.all(tables.map(async (t) => ({
      number: t.number,
      dataUrl: await QRCode.toDataURL(`${base}/#mesa/${(t as typeof t & { qr_token: string }).qr_token}`, { margin: 1, width: 480 }),
    })));
    printTableQrCodes(establishment, list);
  }

  const [productSearch, setProductSearch] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);

  const [picker, setPicker] = useState<Product | null>(null);
  const [pickerOption, setPickerOption] = useState<string | null>(null);
  const [pickerVariant, setPickerVariant] = useState<{ name: string; price: number } | null>(null);
  const [pickerNote, setPickerNote] = useState('');
  const [pickerSides, setPickerSides] = useState<{ sides: ItemSide[] | null; valid: boolean }>({ sides: null, valid: true });
  const onSidesChange = useCallback((sides: ItemSide[] | null, valid: boolean) => setPickerSides({ sides, valid }), []);

  function quickAdd(product: Product) {
    if ((product.product_options?.length ?? 0) > 0 || (product.product_variants?.length ?? 0) > 0 || (product.product_sides?.length ?? 0) > 0) {
      setPicker(product);
      setPickerSides({ sides: null, valid: true });
      setPickerOption(product.option_default ?? null);
      setPickerVariant(null);
      setItemQty('1');
      setPickerNote('');
      return;
    }
    void launchItem(product);
  }

  async function launchItem(product: Product, extra: { option_label?: string | null; notes?: string | null; variant?: { name: string; price: number } | null; sides?: ItemSide[] | null } = {}) {
    if (!detailComanda) return;
    const qty = parseFloat(itemQty.replace(',', '.'));
    if (isNaN(qty) || qty <= 0) return setToast({ type: 'error', message: 'Quantidade inválida' });
    setAddingId(product.id);
    try {
      await addComandaItem(detailComanda.id, product, qty, extra);
      setOrderTab('new');
      setItemQty('1');
      setPicker(null);
      await load();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao adicionar item' });
    } finally {
      setAddingId(null);
    }
  }

  const [noteItemId, setNoteItemId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [noteOption, setNoteOption] = useState<string | null>(null);
  const [savingNote, setSavingNote] = useState(false);

  function startItemNote(id: string, current?: string | null, option?: string | null) {
    setNoteItemId(id);
    setNoteText(current ?? '');
    setNoteOption(option ?? null);
  }

  async function saveItemNote() {
    if (!noteItemId) return;
    setSavingNote(true);
    try {
      await updateComandaItemNotes(noteItemId, noteText, noteOption);
      setNoteItemId(null);
      await load();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao salvar observação' });
    } finally {
      setSavingNote(false);
    }
  }

  async function handleSendOrder() {
    if (!detailComanda || sending) return;
    setSending(true);
    try {
      const drafts = items.filter((i) => i.prep_status === 'draft');
      const r = await sendComandaOrder(detailComanda.id);
      const label = comandaLabel(detailComanda);
      if (autoTicket) {
        printProductionTicket({ label, orderNumber: r.number, customer: detailComanda.customer_name, items: drafts, notes: detailComanda.notes });
      }
      // Pedido enviado: fecha a mesa e volta para a lista de mesas
      setDetailComanda(null);
      setProductSearch('');
      setOrderTab('sent');
      await load();
      setToast({ type: 'success', message: `${label}: Pedido #${r.number} enviado para a produção (${r.items} ${r.items === 1 ? 'item' : 'itens'})` });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao enviar pedido' });
    } finally {
      setSending(false);
    }
  }

  async function handleRemoveItem(itemId: string) {
    const item = items.find((i) => i.id === itemId);
    // Já enviado: cancelamento com quantidade e motivo (fica no histórico; produção e entrega são avisadas)
    if (item && item.prep_status !== 'draft') {
      if (pendingRemovals.has(itemId)) {
        setPendingRemovals((prev) => { const n = new Set(prev); n.delete(itemId); return n; });
        return;
      }
      setItemCancel({
        id: item.id,
        label: detailComanda ? comandaLabel(detailComanda) : '',
        productName: item.product_name,
        max: +(Number(item.quantity) - Number(item.delivered_quantity ?? 0)).toFixed(3),
      });
      return;
    }
    try {
      await deleteComandaItem(itemId);
      await load();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao remover item' });
    }
  }

  async function confirmRemovals() {
    setRemoving(true);
    const ids = [...pendingRemovals];
    const failed: string[] = [];
    for (const id of ids) {
      try {
        await deleteComandaItem(id);
      } catch (err) {
        failed.push(err instanceof Error ? err.message : 'Erro ao remover item');
      }
    }
    setPendingRemovals(new Set());
    setReviewRemovals(false);
    setRemoving(false);
    await load();
    if (failed.length) setToast({ type: 'error', message: failed[0] });
    else setToast({ type: 'success', message: `${ids.length} ${ids.length === 1 ? 'item removido' : 'itens removidos'}` });
  }

  function closeDetail() {
    if (pendingRemovals.size > 0 && !window.confirm('Há remoções marcadas que ainda não foram confirmadas. Descartar e fechar?')) return;
    setPendingRemovals(new Set());
    setDetailComanda(null);
    setProductSearch('');
  }

  async function handleSaveNotes() {
    if (!detailComanda) return;
    try {
      await updateComandaNotes(detailComanda.id, notesEditing);
      setNotesOpen(false);
      await load();
      setToast({ type: 'success', message: 'Observações salvas' });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao salvar observações' });
    }
  }

  async function handleCancel() {
    if (!cancelTarget) return;
    try {
      await cancelComanda(cancelTarget.id, cancelReason);
      setCancelTarget(null);
      setCancelReason('');
      setDetailComanda(null);
      await load();
      setToast({ type: 'success', message: 'Comanda cancelada' });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao cancelar comanda' });
    }
  }

  const bill = useMemo(() => computeBill(detailComanda, items), [detailComanda, items]);
  const comandaTotal = bill.total;

  const paidTotal = payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
  const remaining = Math.max(0, Number(comandaTotal.toFixed(2)) - Number(paidTotal.toFixed(2)));

  const [splitPeople, setSplitPeople] = useState('1');

  function splitShares(n: number): number[] {
    const cents = Math.round(comandaTotal * 100);
    const base = Math.floor(cents / n);
    const extra = cents - base * n;
    return Array.from({ length: n }, (_, i) => (base + (i < extra ? 1 : 0)) / 100);
  }

  function applySplit() {
    const n = Math.max(1, Math.min(50, parseInt(splitPeople, 10) || 1));
    setPayments(splitShares(n).map((amount) => ({ method: (PAYMENT_METHODS.includes('pix') ? 'pix' : defaultMethod) as PaymentMethod, amount })));
  }

  function openPayment() {
    setSplitPeople('1');
    setPayments([{ method: defaultMethod, amount: Number(comandaTotal.toFixed(2)) }]);
    setPaymentOpen(true);
  }

  function updatePayment(index: number, update: Partial<SalePayment>) {
    setPayments((prev) => prev.map((p, i) => (i === index ? { ...p, ...update } : p)));
  }

  async function handleConfirmPayment() {
    if (!detailComanda || !user) return;
    const validPayments = payments.filter((p) => Number(p.amount) > 0);
    if (validPayments.length === 0) {
      return setToast({ type: 'error', message: 'Informe ao menos um pagamento' });
    }
    if (Number(paidTotal.toFixed(2)) < Number(comandaTotal.toFixed(2))) {
      return setToast({ type: 'error', message: 'O valor pago não cobre o total da comanda' });
    }
    try {
      setClosing(true);
      const allowNegative = isAdmin;
      const receipt = {
        establishment, label: comandaLabel(detailComanda), customer: detailComanda.customer_name,
        items: items.filter((i) => i.prep_status !== 'draft'), bill,
        payments: validPayments, change: Math.max(0, paidTotal - comandaTotal),
      };
      await closeComanda({
        comandaId: detailComanda.id,
        payments: validPayments,
        userId: user.id,
        userRole: user.role,
        allowNegativeStock: allowNegative,
      });
      setPaymentOpen(false);
      setDetailComanda(null);
      if (printReceiptAfter) printReceipt(receipt);
      await load();
      setToast({ type: 'success', message: `Venda registrada — ${formatCurrency(comandaTotal)}` });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao fechar comanda' });
    } finally {
      setClosing(false);
    }
  }

  async function handleAwaitingPayment() {
    if (!detailComanda) return;
    try {
      await markAwaitingPayment(detailComanda.id);
      await load();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao atualizar comanda' });
    }
  }

  async function handleReopen() {
    if (!detailComanda) return;
    try {
      await reopenComanda(detailComanda.id);
      await load();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao reabrir comanda' });
    }
  }

  // Na mesa só aparecem produtos à venda (itens só de estoque ficam de fora)
  const activeProducts = products.filter((p) => p.sellable !== false);
  const [addingTable, setAddingTable] = useState(false);

  /** Cliente da nova comanda: cadastrado (com fidelidade) ou só um nome. */
  const customerField = () => newCustomer ? (
    <div className="flex items-center gap-3 rounded-xl border border-orange-300 dark:border-orange-500/40 bg-orange-50 dark:bg-orange-500/10 px-3 py-2.5">
      <User size={18} className="text-orange-600" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-zinc-900 dark:text-white">{newCustomer.name}</p>
        <p className="text-xs text-zinc-500">
          {newCustomer.phone && <>{formatPhone(newCustomer.phone)} · </>}
          <Star size={11} className="inline" /> {newCustomer.loyalty_stamps} selo(s)
        </p>
      </div>
      <button type="button" onClick={() => setNewCustomer(null)} className="p-1 text-zinc-400 hover:text-red-500" aria-label="Tirar cliente"><X size={16} /></button>
    </div>
  ) : (
    <div className="flex items-end gap-2">
      <div className="flex-1">
        <Input label="Nome do cliente (opcional)" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Ex.: João" />
      </div>
      <Button variant="secondary" onClick={() => setPickCustomerFor('new')} >
        <Search size={16} /> Cadastro
      </Button>
    </div>
  );

  async function handleAddTable() {
    setAddingTable(true);
    try {
      const n = await addTable();
      setToast({ type: 'success', message: `Mesa ${n} adicionada` });
      await load();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao adicionar mesa' });
    } finally {
      setAddingTable(false);
    }
  }

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl bg-zinc-100 dark:bg-zinc-800 p-1">
          {([['tables', 'Mesas', LayoutGrid, tables.filter((t) => t.comanda).length], ['others', 'Balcão · Viagem · Delivery', ShoppingBag, others.length]] as const).map(([k, label, Icon, n]) => (
            <button key={k} type="button" onClick={() => setBoardTab(k)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${boardTab === k ? 'bg-white dark:bg-zinc-700 text-orange-600 dark:text-orange-400 shadow-sm' : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'}`}>
              <Icon size={15} /> <span className={k === 'others' ? 'hidden sm:inline' : ''}>{label}</span>
              {k === 'others' && <span className="sm:hidden">Outras</span>}
              {n > 0 && <span className="rounded-full bg-orange-600 px-1.5 text-[11px] text-white">{n}</span>}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {(['counter', 'takeaway', 'delivery'] as const).map((t) => {
            const Icon = ORDER_TYPE_UI[t].icon;
            return (
              <Button key={t} variant="secondary" size="sm" onClick={() => startNewSale(t)}>
                <Icon size={15} /> {ORDER_TYPE_UI[t].label}
              </Button>
            );
          })}
          {isAdmin && boardTab === 'tables' && (
            <>
              <Button variant="secondary" size="sm" onClick={printQrSheet}>
                <QrCode size={15} /> QR das mesas
              </Button>
              <Button size="sm" onClick={handleAddTable} disabled={addingTable}>
                {addingTable ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
                Mesa
              </Button>
            </>
          )}
        </div>
      </div>
      <label className="flex items-center gap-2 text-xs text-zinc-500 select-none">
        <input type="checkbox" checked={autoTicket} onChange={(e) => { setAutoTicket(e.target.checked); setAutoPrintTicket(e.target.checked); }}
          className="rounded border-zinc-300 text-orange-600 focus:ring-orange-500" />
        <Printer size={13} /> Imprimir ticket de produção ao enviar pedido (neste aparelho)
      </label>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-zinc-500">
          <Loader2 className="animate-spin mr-2" size={20} /> Carregando mesas…
        </div>
      ) : boardTab === 'others' ? (
        others.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 py-14 text-center text-sm text-zinc-500">
            <ShoppingBag size={26} className="mx-auto mb-2 opacity-40" />
            Nenhuma venda de balcão, viagem ou delivery aberta.<br />Use os botões acima para começar.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {others.map((c) => {
              const type = (c.order_type ?? 'counter') as Exclude<OrderType, 'table'>;
              const Icon = ORDER_TYPE_UI[type]?.icon ?? Store;
              const awaiting = c.status === 'awaiting_payment';
              const b = computeBill(c, c.comanda_items ?? []);
              const pending = (c.comanda_items ?? []).filter((i) => i.prep_status === 'draft').length;
              return (
                <button key={c.id} onClick={() => openDetail(c)}
                  className={`rounded-xl p-4 text-left border-2 shadow-sm transition-all hover:shadow-md hover:-translate-y-0.5 ${awaiting ? 'border-amber-400 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-600' : 'border-orange-500 bg-orange-50 dark:bg-orange-900/20 dark:border-orange-600'}`}>
                  <div className="flex items-center gap-2">
                    <Icon size={18} className="text-orange-600 dark:text-orange-400" />
                    <span className="text-lg font-bold text-zinc-900 dark:text-white">{comandaLabel(c)}</span>
                    <span className="ml-auto text-xs text-zinc-500 flex items-center gap-1"><Clock size={11} /> {formatTime(c.opened_at)}</span>
                  </div>
                  {c.customer_name && <p className="mt-1 text-sm font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1"><User size={13} /> {c.customer_name}</p>}
                  {c.delivery_address && <p className="mt-0.5 text-xs text-zinc-500 flex items-start gap-1"><MapPin size={12} className="mt-0.5 shrink-0" /> {c.delivery_address}</p>}
                  <div className="mt-2 pt-2 border-t border-zinc-200 dark:border-zinc-700 flex items-center justify-between text-xs">
                    <span className={awaiting ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-zinc-500'}>{awaiting ? 'Aguardando pagamento' : 'Aberta'}</span>
                    <span className="text-sm font-bold text-zinc-900 dark:text-white">{formatCurrency(b.total)}</span>
                  </div>
                  {pending > 0 && <p className="mt-1 flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-400"><Send size={11} /> {pending} não enviado{pending > 1 ? 's' : ''}</p>}
                </button>
              );
            })}
          </div>
        )
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
          {tables.map((t) => {
            const c = t.comanda;
            const occupied = !!c;
            const awaiting = c?.status === 'awaiting_payment';
            const total = c ? computeBill(c, c.comanda_items ?? []).total : 0;
            const pending = (c?.comanda_items ?? []).filter((i) => i.prep_status === 'draft').length;
            const fromQr = (c?.comanda_items ?? []).some((i) => i.prep_status === 'draft' && i.origin === 'qr');
            return (
              <button
                key={t.id}
                onClick={() => {
                  if (c) {
                    openDetail(c);
                  } else {
                    setOpenModal(t);
                    setCustomerName('');
                    setNewCustomer(null);
                    setNotes('');
                  }
                }}
                className={`rounded-xl p-4 text-left border-2 shadow-sm transition-all hover:shadow-md hover:-translate-y-0.5
                  ${awaiting
                    ? 'border-amber-400 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-600'
                    : occupied
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-900/20 dark:border-orange-600'
                      : 'border-zinc-200 bg-white dark:bg-zinc-900 dark:border-zinc-800'}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-lg font-bold text-zinc-900 dark:text-white">Mesa {t.number}</span>
                  <span className={`w-2.5 h-2.5 rounded-full ${awaiting ? 'bg-amber-500' : occupied ? 'bg-orange-500' : 'bg-emerald-500'}`} />
                </div>
                <p className={`text-xs font-medium mt-1 ${awaiting ? 'text-amber-700 dark:text-amber-400' : occupied ? 'text-orange-700 dark:text-orange-400' : 'text-emerald-600'}`}>
                  {awaiting ? 'Aguardando fechamento' : occupied ? 'Ocupada' : 'Livre'}
                </p>
                {c && (
                  <div className="mt-2 pt-2 border-t border-zinc-200 dark:border-zinc-700 text-xs text-zinc-600 dark:text-zinc-400 space-y-0.5">
                    <p className="flex items-center gap-1"><Clock size={11} /> {formatTime(c.opened_at)}</p>
                    <p className="font-semibold text-zinc-900 dark:text-white">{formatCurrency(total)}</p>
                    {pending > 0 && (
                      <p className="flex items-center gap-1 font-bold text-amber-700 dark:text-amber-400">
                        {fromQr ? <Smartphone size={11} /> : <Send size={11} />} {pending} não enviado{pending > 1 ? 's' : ''}{fromQr ? ' (QR)' : ''}
                      </p>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Open comanda modal */}
      <Modal open={!!openModal} onClose={() => setOpenModal(null)} title={`Abrir comanda — Mesa ${openModal?.number ?? ''}`}>
        <div className="space-y-4">
          {customerField()}
          <Textarea label="Observações (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpenModal(null)}>Cancelar</Button>
            <Button onClick={handleOpenComanda}>Abrir comanda</Button>
          </div>
        </div>
      </Modal>

      {/* Nova venda sem mesa */}
      <Modal open={newSaleOpen} onClose={() => setNewSaleOpen(false)} title="Nova venda">
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(['counter', 'takeaway', 'delivery'] as const).map((t) => {
              const Icon = ORDER_TYPE_UI[t].icon;
              const active = newType === t;
              return (
                <button key={t} type="button" onClick={() => setNewType(t)}
                  className={`flex flex-col items-center gap-1 rounded-xl border-2 py-3 text-sm font-semibold transition-colors ${active ? 'border-orange-500 bg-orange-500/10 text-orange-600 dark:text-orange-400' : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-orange-300'}`}>
                  <Icon size={20} /> {ORDER_TYPE_UI[t].label}
                </button>
              );
            })}
          </div>
          {customerField()}
          {newType !== 'counter' && (
            <Input label={newType === 'delivery' ? 'Telefone *' : 'Telefone (opcional)'} value={newPhone} inputMode="tel"
              onChange={(e) => setNewPhone(e.target.value)} placeholder="(65) 99999-9999" />
          )}
          {newType === 'delivery' && (
            <Textarea label="Endereço de entrega *" value={newAddress} onChange={(e) => setNewAddress(e.target.value)} rows={2}
              placeholder="Rua, número, bairro, referência" />
          )}
          <Textarea label="Observações (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setNewSaleOpen(false)}>Cancelar</Button>
            <Button onClick={handleNewSale} disabled={newType === 'delivery' && (!newAddress.trim() || !newPhone.trim())}>
              <Plus size={16} /> Abrir venda
            </Button>
          </div>
        </div>
      </Modal>

      {/* Escolher cliente */}
      <Modal open={!!pickCustomerFor} onClose={() => setPickCustomerFor(null)} title="Cliente">
        {pickCustomerFor && (
          <CustomerPicker
            selectedId={pickCustomerFor === 'new' ? newCustomer?.id : detailComanda?.customer_id}
            stampsNeeded={loyalty.enabled ? loyalty.stamps_needed : undefined}
            onSelect={handlePickCustomer} />
        )}
      </Modal>

      {/* Taxa de serviço, desconto e entrega */}
      <Modal open={chargesOpen} onClose={() => !savingCharges && setChargesOpen(false)} title="Taxas e desconto">
        {detailComanda && (
          <div className="space-y-4">
            <label className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-zinc-700 px-4 py-3">
              <span>
                <span className="block text-sm font-semibold text-zinc-900 dark:text-white">Taxa de serviço ({Number(detailComanda.service_fee_percent ?? settings.service_fee_percent)}%)</span>
                <span className="text-xs text-zinc-500">{formatCurrency(Math.round(bill.subtotal * Number(detailComanda.service_fee_percent ?? settings.service_fee_percent)) / 100)} sobre {formatCurrency(bill.subtotal)}</span>
              </span>
              <input type="checkbox" checked={chService} onChange={(e) => setChService(e.target.checked)}
                className="h-5 w-5 rounded border-zinc-300 text-orange-600 focus:ring-orange-500" />
            </label>
            {detailComanda.order_type === 'delivery' && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Taxa de entrega</span>
                <AmountInput value={chDelivery} onChange={setChDelivery} />
              </div>
            )}
            <div className={`space-y-2 rounded-xl border border-zinc-200 dark:border-zinc-700 p-4 ${isAdmin ? '' : 'opacity-60'}`}>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-zinc-900 dark:text-white flex items-center gap-1.5"><Percent size={15} /> Desconto</span>
                {isAdmin ? <AmountInput value={chDiscount} onChange={setChDiscount} /> : <span className="text-sm font-semibold">{formatCurrency(chDiscount)}</span>}
              </div>
              {isAdmin ? (
                <>
                  <div className="flex gap-1.5">
                    {settings.discount.presets.map((p) => (
                      <button key={p} type="button" onClick={() => setChDiscount(Math.round(bill.subtotal * p) / 100)}
                        className="rounded-full border border-zinc-300 dark:border-zinc-700 px-2.5 py-0.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:border-orange-400">{p}%</button>
                    ))}
                    {chDiscount > 0 && <button type="button" onClick={() => setChDiscount(0)} className="ml-auto text-xs text-red-500">Tirar desconto</button>}
                  </div>
                  {chDiscount > 0 && settings.discount.require_reason && <Input label="Motivo do desconto *" value={chReason} onChange={(e) => setChReason(e.target.value)} placeholder="Ex.: cliente frequente" />}
                </>
              ) : (
                <p className="text-xs text-zinc-500">Somente administradores podem dar desconto.</p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setChargesOpen(false)} disabled={savingCharges}>Voltar</Button>
              <Button onClick={saveCharges} disabled={savingCharges || (chDiscount > 0 && settings.discount.require_reason && !chReason.trim() && isAdmin)}>
                {savingCharges && <Loader2 size={16} className="animate-spin" />} Salvar
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Cortesia */}
      <Modal open={!!courtesyItem} onClose={() => setCourtesyItem(null)} title={courtesyItem?.on ? 'Dar cortesia' : 'Retirar cortesia'}>
        {courtesyItem && (
          <div className="space-y-4">
            <p className="text-sm text-zinc-600 dark:text-zinc-300">
              <b>{courtesyItem.name}</b> {courtesyItem.on ? 'passa a sair sem custo para o cliente. Fica registrado no histórico.' : 'volta a ser cobrado.'}
            </p>
            {courtesyItem.on && <Input label="Motivo *" value={courtesyReason} onChange={(e) => setCourtesyReason(e.target.value)} placeholder="Ex.: demora no pedido" autoFocus />}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setCourtesyItem(null)}>Voltar</Button>
              <Button onClick={saveCourtesy} disabled={courtesyItem.on && !courtesyReason.trim()}><Gift size={16} /> Confirmar</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Trocar / juntar mesa */}
      <Modal open={!!tableAction} onClose={() => setTableAction(null)} title={tableAction === 'move' ? 'Trocar de mesa' : 'Juntar com outra comanda'}>
        {detailComanda && tableAction && (
          <div className="space-y-3">
            <p className="text-sm text-zinc-500">
              {tableAction === 'move'
                ? `Escolha a mesa livre para onde ${comandaLabel(detailComanda)} vai.`
                : `Os itens de ${comandaLabel(detailComanda)} passam para a comanda escolhida, e esta é encerrada.`}
            </p>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[40vh] overflow-y-auto thin-scroll">
              {(tableAction === 'move'
                ? tables.filter((t) => !t.comanda).map((t) => ({ key: t.id, tableId: t.id, comanda: null as Comanda | null, label: `Mesa ${t.number}`, sub: null as string | null }))
                : allOpen.filter((c) => c.id !== detailComanda.id).map((c) => ({ key: c.id, tableId: '', comanda: c as Comanda | null, label: comandaLabel(c), sub: c.customer_name }))
              ).map((o) => {
                const selected = tableTarget?.label === o.label;
                return (
                  <button key={o.key} type="button" onClick={() => setTableTarget({ tableId: o.tableId, comanda: o.comanda, label: o.label })}
                    className={`rounded-xl border-2 px-2 py-3 text-sm font-bold transition-colors ${selected
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-300'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 hover:border-orange-400'}`}>
                    {o.label}
                    {o.sub && <span className="block text-[11px] font-normal text-zinc-500 truncate">{o.sub}</span>}
                  </button>
                );
              })}
            </div>
            {tableTarget && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 p-3 space-y-3">
                <p className="text-sm text-amber-900 dark:text-amber-200">
                  {tableAction === 'move'
                    ? <>Mover <b>{comandaLabel(detailComanda)}</b> para <b>{tableTarget.label}</b>?</>
                    : <>Juntar <b>{comandaLabel(detailComanda)}</b> com <b>{tableTarget.label}</b>? Os itens passam para <b>{tableTarget.label}</b> e <b>{comandaLabel(detailComanda)}</b> é encerrada. Não dá para desfazer.</>}
                </p>
                <div className="flex justify-end gap-2">
                  <Button size="sm" onClick={() => handleTableAction(tableTarget.tableId, tableTarget.comanda)}>
                    {tableAction === 'move' ? <ArrowLeftRight size={15} /> : <Combine size={15} />} Confirmar
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Brinde de fidelidade */}
      <Modal open={rewardOpen} onClose={() => setRewardOpen(false)} title="Resgatar brinde de fidelidade">
        <div className="space-y-3">
          <p className="text-sm text-zinc-500">
            Escolha o {loyalty.category.toLowerCase()} do brinde{loyalty.reward_variant ? ` (${loyalty.reward_variant})` : ''}. Ele entra no novo pedido sem custo e usa {loyalty.stamps_needed} selos.
          </p>
          <div className="grid grid-cols-2 gap-2 max-h-[50vh] overflow-y-auto thin-scroll">
            {activeProducts.filter((p) => p.product_categories?.name === loyalty.category).map((p) => (
              <button key={p.id} type="button" onClick={() => handleRedeem(p.id)}
                className="rounded-xl border-2 border-zinc-200 dark:border-zinc-700 p-3 text-left text-sm font-medium text-zinc-800 dark:text-zinc-100 hover:border-orange-400">
                <Gift size={14} className="inline mr-1 text-orange-500" /> {p.name}
              </button>
            ))}
          </div>
        </div>
      </Modal>

      <CancelItemModal target={itemCancel} sector={null} onClose={() => setItemCancel(null)}
        onDone={(msg) => { setItemCancel(null); setToast({ type: "success", message: msg }); void load(); }} />

      {/* Comanda detail modal */}
      <Modal open={!!detailComanda} onClose={closeDetail} title={detailComanda ? comandaLabel(detailComanda) : ''} wide>
        {detailComanda && (() => {
          const isOpen = detailComanda.status === 'open';
          const drafts = items.filter((i) => i.prep_status === 'draft');
          const renderItem = (i: (typeof items)[number]) => {
            const started = ['in_production', 'waiting_kitchen', 'waiting_grill', 'ready'].includes(i.prep_status ?? '');
            const productLocked = started && products.find((p) => p.id === i.product_id)?.lock_after_production === true;
            const cancelled = i.prep_status === 'cancelled';
            const locked = i.prep_status === 'delivered' || cancelled || productLocked;
            const deliveredQty = Number(i.delivered_quantity ?? 0);
            const marked = pendingRemovals.has(i.id);
            return (
                    <div key={i.id} className={`group px-4 py-2.5 ${marked ? 'bg-red-50 dark:bg-red-500/10' : ''}`}>
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 shrink-0 min-w-[2rem] rounded-md bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-center text-xs font-bold text-zinc-700 dark:text-zinc-300 tabular-nums">
                          {cancelled ? i.cancelled_quantity : i.quantity}×
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start gap-2">
                            <p className={`flex-1 min-w-0 text-sm font-medium leading-snug ${marked || cancelled ? 'line-through text-zinc-400' : 'text-zinc-900 dark:text-white'}`}>{i.product_name}</p>
                            <span className={`shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums ${marked ? 'line-through text-zinc-400' : 'text-zinc-900 dark:text-white'}`}>{formatCurrency(i.total)}</span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {marked && (
                              <span className="whitespace-nowrap rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">Será removido</span>
                            )}
                            {i.origin === 'qr' && (
                              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300 px-2 py-0.5 text-[11px] font-semibold" title="Pedido feito pelo cliente no QR Code">
                                <Smartphone size={11} /> Cliente (QR)
                              </span>
                            )}
                            {i.is_courtesy && (
                              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-500/15 dark:text-fuchsia-300 px-2 py-0.5 text-[11px] font-semibold" title={i.courtesy_reason ?? undefined}>
                                <Gift size={11} /> {i.loyalty_reward ? 'Brinde fidelidade' : 'Cortesia'}
                              </span>
                            )}
                            {i.option_label && (
                              <span className="whitespace-nowrap rounded-md bg-orange-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-orange-600 dark:text-orange-400">{i.option_label}</span>
                            )}
                            {i.sides && i.sides.some((s) => s.action !== 'keep') && (
                              <span className="basis-full"><SidesSummary sides={i.sides} compact /></span>
                            )}
                            {!cancelled && Number(i.cancelled_quantity ?? 0) > 0 && (
                              <span className="whitespace-nowrap rounded-full bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400 px-2 py-0.5 text-[11px] font-semibold">{i.cancelled_quantity} cancelado(s)</span>
                            )}
                            {i.prep_status === 'ready' && deliveredQty > 0 && (
                              <span className="whitespace-nowrap rounded-full bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200 px-2 py-0.5 text-[11px] font-semibold">{deliveredQty} de {i.quantity} entregue(s)</span>
                            )}
                            {i.prep_status && i.prep_status !== 'none' && i.prep_status !== 'draft' && (
                              <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${PREP_STATUS_CHIP[i.prep_status]}`}
                                title={i.prep_sector ? `Setor: ${PREP_SECTOR_LABELS[i.prep_sector]}` : undefined}>
                                {PREP_STATUS_LABELS[i.prep_status]}
                              </span>
                            )}
                            {i.notes && noteItemId !== i.id && (
                              <button onClick={() => !locked && startItemNote(i.id, i.notes, i.option_label)} disabled={locked}
                                className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:bg-amber-500/25 max-w-full">
                                <StickyNote size={11} className="shrink-0" /> <span className="break-words text-left">{i.notes}</span>
                              </button>
                            )}
                            <span className="whitespace-nowrap text-[11px] text-zinc-500">{formatCurrency(i.unit_price)} un.</span>
                            <span className="ml-auto flex items-center">
                              {isAdmin && i.prep_status !== 'draft' && !cancelled && !i.loyalty_reward && !marked && (
                                <button onClick={() => { setCourtesyItem({ id: i.id, name: i.product_name, on: !i.is_courtesy }); setCourtesyReason(''); }}
                                  className={`p-1 rounded-md hover:bg-fuchsia-50 dark:hover:bg-fuchsia-500/10 ${i.is_courtesy ? 'text-fuchsia-500' : 'text-zinc-400 hover:text-fuchsia-500'}`}
                                  title={i.is_courtesy ? 'Retirar cortesia' : 'Dar cortesia'}>
                                  <Gift size={14} />
                                </button>
                              )}
                              {locked ? (
                                <span className="p-1 text-zinc-300 dark:text-zinc-600" title={cancelled ? 'Item cancelado' : productLocked ? 'Já entrou em produção: este produto não pode ser cancelado' : 'Item entregue: não pode ser alterado nem removido'}>
                                  <Lock size={14} />
                                </span>
                              ) : marked ? (
                                <button onClick={() => handleRemoveItem(i.id)}
                                  className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                                  title="Desfazer: manter o item">
                                  <Undo2 size={13} /> Desfazer
                                </button>
                              ) : (
                                <>
                                  <button onClick={() => startItemNote(i.id, i.notes, i.option_label)}
                                    className="p-1 rounded-md text-zinc-400 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-500/10"
                                    title="Observação do item">
                                    <StickyNote size={14} />
                                  </button>
                                  {isOpen && (
                                    <button onClick={() => handleRemoveItem(i.id)}
                                      className="p-1 rounded-md text-zinc-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30"
                                      title={i.prep_status === 'draft' ? 'Remover item' : 'Cancelar item (todo ou parte)'}>
                                      <Trash2 size={14} />
                                    </button>
                                  )}
                                </>
                              )}
                            </span>
                          </div>
                        </div>
                      </div>

                      {noteItemId === i.id && (
                        <div className="mt-2 ml-11 space-y-2">
                          {(() => {
                            const opts = products.find((p) => p.id === i.product_id)?.product_options ?? [];
                            if (opts.length === 0) return null;
                            return (
                              <div className="flex flex-wrap gap-1">
                                {opts.map((o) => {
                                  const active = noteOption === o.label;
                                  return (
                                    <button key={o.id} type="button" onClick={() => setNoteOption(active ? null : o.label)}
                                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${active ? 'bg-orange-500 border-orange-500 text-white' : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-orange-400'}`}>
                                      {o.label}
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })()}
                          <div className="flex gap-2">
                            <input
                              autoFocus
                              value={noteText}
                              onChange={(e) => setNoteText(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter') saveItemNote(); if (e.key === 'Escape') setNoteItemId(null); }}
                              placeholder="Observação (ex.: sem sal)…"
                              maxLength={120}
                              className="flex-1 min-w-0 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-1.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                            />
                            <Button size="sm" variant="secondary" onClick={() => setNoteItemId(null)}>Cancelar</Button>
                            <Button size="sm" onClick={saveItemNote} disabled={savingNote}>
                              {savingNote && <Loader2 size={14} className="animate-spin" />} Salvar
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
            );
          };
          const sum = (list: typeof items) => list.reduce((acc, i) => acc + Number(i.total), 0);
          const sentItems = items.filter((i) => i.prep_status !== 'draft');
          const renderNewOrder = () => drafts.length === 0 ? (
            <div className="py-10 px-6 text-center text-sm text-zinc-500">
              <Plus size={22} className="mx-auto mb-2 opacity-40" />
              {isOpen ? 'Toque nos produtos ao lado para montar um novo pedido.' : 'Comanda aguardando pagamento.'}
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">{drafts.map(renderItem)}</div>
          );
          const renderSent = () => {
            const sentOrders = [...orders].sort((x, y) => y.number - x.number);
            const loose = sentItems.filter((i) => !orders.some((o) => o.id === i.order_id));
            if (sentItems.length === 0) {
              return <p className="py-10 text-center text-sm text-zinc-500">Nenhum pedido enviado ainda.</p>;
            }
            return (
              <div className="space-y-3 p-3">
                {sentOrders.map((o) => {
                  const list = items.filter((i) => i.order_id === o.id);
                  if (list.length === 0) return null;
                  const active = list.filter((i) => i.prep_status !== 'cancelled');
                  const delivered = active.filter((i) => i.prep_status === 'delivered' || i.prep_status === 'none').length;
                  const ready = active.filter((i) => i.prep_status === 'ready').length;
                  const doing = active.length - delivered - ready;
                  return (
                    <div key={o.id} className="rounded-xl border border-zinc-200 dark:border-zinc-700 overflow-hidden">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 bg-zinc-50 dark:bg-zinc-800/60">
                        <span className="text-sm font-bold text-zinc-900 dark:text-white">Pedido #{o.number}</span>
                        <span className="text-xs text-zinc-500">{formatTime(o.sent_at)}{o.sent_by_name && <> · {o.sent_by_name}</>}</span>
                        <span className="ml-auto text-sm font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">{formatCurrency(sum(list))}</span>
                        <button type="button" onClick={() => ticketFor(o.id, o.number)} title="Imprimir ticket de produção"
                          className="p-1 rounded-md text-zinc-400 hover:text-orange-500 hover:bg-zinc-100 dark:hover:bg-zinc-700">
                          <Printer size={15} />
                        </button>
                        <div className="basis-full flex flex-wrap gap-1">
                          {doing > 0 && <span className="rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400 px-2 py-0.5 text-[11px] font-semibold">{doing} em produção</span>}
                          {ready > 0 && <span className="rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400 px-2 py-0.5 text-[11px] font-semibold">{ready} pronto{ready > 1 ? 's' : ''} p/ entregar</span>}
                          {delivered > 0 && <span className="rounded-full bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300 px-2 py-0.5 text-[11px] font-semibold">{delivered} entregue{delivered > 1 ? 's' : ''}</span>}
                        </div>
                      </div>
                      <div className="divide-y divide-zinc-100 dark:divide-zinc-800">{list.map(renderItem)}</div>
                    </div>
                  );
                })}
                {loose.length > 0 && (
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 overflow-hidden">
                    <div className="px-3 py-2 bg-zinc-50 dark:bg-zinc-800/60 text-sm font-bold text-zinc-700 dark:text-zinc-300">Outros itens</div>
                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800">{loose.map(renderItem)}</div>
                  </div>
                )}
              </div>
            );
          };
          const renderBill = () => {
            const lines = new Map<string, { name: string; qty: number; total: number; unit: number }>();
            for (const i of sentItems) {
              const key = `${i.product_name}|${i.unit_price}`;
              const l = lines.get(key) ?? { name: i.product_name, qty: 0, total: 0, unit: Number(i.unit_price) };
              l.qty += Number(i.quantity);
              l.total += Number(i.total);
              lines.set(key, l);
            }
            if (lines.size === 0) return <p className="py-10 text-center text-sm text-zinc-500">Nada consumido ainda.</p>;
            return (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {[...lines.values()].map((l) => (
                  <div key={l.name + l.unit} className="flex items-start gap-3 px-4 py-2 text-sm">
                    <span className="w-8 shrink-0 text-right font-bold tabular-nums text-zinc-700 dark:text-zinc-300">{l.qty}×</span>
                    <div className="flex-1 min-w-0">
                      <p className="leading-snug text-zinc-900 dark:text-white">{l.name}</p>
                      <p className="text-xs text-zinc-500 tabular-nums">{formatCurrency(l.unit)} un.</p>
                    </div>
                    <span className="shrink-0 whitespace-nowrap text-right font-semibold tabular-nums text-zinc-900 dark:text-white">{formatCurrency(l.total)}</span>
                  </div>
                ))}
                {drafts.length > 0 && (
                  <p className="px-4 py-2 text-xs text-amber-700 dark:text-amber-400">+ {drafts.length} item(ns) ainda não enviado(s), fora desta conta.</p>
                )}
                <div className="px-4 py-3 space-y-1 text-sm bg-zinc-50/60 dark:bg-zinc-800/30">
                  <div className="flex justify-between text-zinc-600 dark:text-zinc-400"><span>Subtotal</span><span className="tabular-nums">{formatCurrency(bill.subtotal)}</span></div>
                  {bill.serviceFeeEnabled && (
                    <div className="flex justify-between text-zinc-600 dark:text-zinc-400"><span>Taxa de serviço ({bill.serviceFeePercent}%)</span><span className="tabular-nums">{formatCurrency(bill.serviceFee)}</span></div>
                  )}
                  {bill.deliveryFee > 0 && (
                    <div className="flex justify-between text-zinc-600 dark:text-zinc-400"><span>Taxa de entrega</span><span className="tabular-nums">{formatCurrency(bill.deliveryFee)}</span></div>
                  )}
                  {bill.discount > 0 && (
                    <div className="flex justify-between text-emerald-600"><span>Desconto{detailComanda.discount_reason ? ` (${detailComanda.discount_reason})` : ''}</span><span className="tabular-nums">− {formatCurrency(bill.discount)}</span></div>
                  )}
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button size="sm" variant="secondary" onClick={openCharges}><Percent size={14} /> Taxas e desconto</Button>
                    <Button size="sm" variant="secondary" onClick={() => printPreBill({
                      establishment, label: comandaLabel(detailComanda), customer: detailComanda.customer_name, items: sentItems, bill,
                    })}><Printer size={14} /> Imprimir pré-conta</Button>
                  </div>
                </div>
              </div>
            );
          };
          const CATEGORY_PLURAL: Record<string, string> = { Espetinho: 'Espetinhos', Bebida: 'Bebidas', Suco: 'Sucos', Sobremesa: 'Sobremesas' };
          const CATEGORY_ORDER = ['Espetinho', 'Bebida', 'Suco', 'Sobremesa'];
          const productCategories = [...new Set(activeProducts.map((p) => p.product_categories?.name ?? 'Outros'))]
            .sort((x, y) => (CATEGORY_ORDER.indexOf(x) + 1 || 99) - (CATEGORY_ORDER.indexOf(y) + 1 || 99) || x.localeCompare(y));
          const q = productSearch.trim().toLowerCase();
          const filtered = activeProducts
            .filter((p) => productCategory === 'all' || (p.product_categories?.name ?? 'Outros') === productCategory)
            .filter((p) => !q || p.name.toLowerCase().includes(q));
          return (
          <div className="space-y-4">
            {/* Info bar */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`rounded-full px-2.5 py-1 font-semibold ${isOpen ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'}`}>
                {isOpen ? 'Aberta' : 'Aguardando pagamento'}
              </span>
              <span className="flex items-center gap-1 rounded-full bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 text-zinc-600 dark:text-zinc-400">
                <Clock size={12} /> {formatTime(detailComanda.opened_at)}
              </span>
              <button type="button" onClick={() => setPickCustomerFor('detail')} title="Vincular cliente cadastrado"
                className={`flex items-center gap-1 rounded-full px-2.5 py-1 ${detailComanda.customer_id ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-orange-600'}`}>
                <User size={12} /> {detailComanda.customer_name || 'Cliente'}
                {detailComanda.customers && loyalty.enabled && (
                  <span className="ml-1 flex items-center gap-0.5 font-semibold"><Star size={11} /> {detailComanda.customers.loyalty_stamps}/{loyalty.stamps_needed}</span>
                )}
              </button>
              {detailComanda.customers && loyalty.enabled && detailComanda.customers.loyalty_stamps >= loyalty.stamps_needed && isOpen && (
                <button type="button" onClick={() => setRewardOpen(true)}
                  className="flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700">
                  <Gift size={12} /> Resgatar brinde
                </button>
              )}
              {detailComanda.customer_phone && (
                <span className="flex items-center gap-1 rounded-full bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 text-zinc-600 dark:text-zinc-400">
                  <Phone size={12} /> {formatPhone(detailComanda.customer_phone)}
                </span>
              )}
              {detailComanda.delivery_address && (
                <span className="flex items-center gap-1 rounded-full bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 text-zinc-600 dark:text-zinc-400 max-w-full">
                  <MapPin size={12} className="shrink-0" /> <span className="break-words">{detailComanda.delivery_address}</span>
                </span>
              )}
              <button
                onClick={() => { setNotesEditing(detailComanda.notes ?? ''); setNotesOpen(true); }}
                className="flex items-center gap-1 rounded-full border border-dashed border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-zinc-500 hover:text-orange-600 hover:border-orange-400 max-w-xs"
                title="Editar observações"
              >
                {detailComanda.notes ? <StickyNote size={12} /> : <Pencil size={12} />}
                <span className="truncate">{detailComanda.notes || 'Adicionar observação'}</span>
              </button>
            </div>

            <div className={`grid gap-4 min-w-0 ${isOpen ? 'md:grid-cols-2' : ''}`}>
              {/* Produtos */}
              {isOpen && (
                <section className="flex flex-col min-h-0 min-w-0">
                  <div className="flex gap-2 mb-2">
                    <div className="relative flex-1">
                      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                      <input
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder="Buscar produto…"
                        className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 pl-9 pr-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>
                  </div>
                  <div className="flex gap-1.5 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {['all', ...productCategories].map((c) => (
                      <button key={c} type="button" onClick={() => setProductCategory(c)}
                        className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                          productCategory === c
                            ? 'bg-orange-600 text-white'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'}`}>
                        {c === 'all' ? 'Todos' : CATEGORY_PLURAL[c] ?? c}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2 overflow-y-auto max-h-[42vh] pr-1 thin-scroll content-start">
                    {filtered.length === 0 && (
                      <p className="col-span-2 py-8 text-center text-sm text-zinc-500">Nenhum produto encontrado.</p>
                    )}
                    {filtered.map((p) => {
                      const out = p.track_stock && p.current_stock <= 0;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => quickAdd(p)}
                          disabled={addingId !== null || out}
                          className="relative text-left rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/40 p-3 hover:border-orange-400 hover:bg-orange-50 dark:hover:bg-orange-500/10 active:scale-[0.98] transition disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <p className="text-sm font-medium leading-snug text-zinc-900 dark:text-white break-words pr-5">{p.name}</p>
                          <p className="text-sm font-semibold text-orange-600 dark:text-orange-400 mt-1">
                            {(p.product_variants?.length ?? 0) > 0
                              ? `a partir de ${formatCurrency(Math.min(...p.product_variants!.map((v) => v.price)))}`
                              : formatCurrency(p.sale_price)}
                          </p>
                          {out && <p className="text-[10px] uppercase text-red-500 mt-0.5">Sem estoque</p>}
                          <span className="absolute top-2.5 right-2.5 text-zinc-400">
                            {addingId === p.id ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Pedidos da mesa: abas */}
              <section className="flex flex-col min-w-0 rounded-2xl border border-zinc-200 dark:border-zinc-700 overflow-hidden">
                <div className="flex border-b border-zinc-200 dark:border-zinc-800 text-sm">
                  {([
                    ['new', 'Novo pedido', drafts.length],
                    ['sent', 'Enviados', orders.filter((o) => items.some((i) => i.order_id === o.id)).length],
                    ['bill', 'Conta', null],
                  ] as const).map(([key, label, count]) => (
                    <button key={key} type="button" onClick={() => setOrderTab(key)}
                      className={`flex-1 flex items-center justify-center gap-1 px-1.5 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors ${
                        orderTab === key
                          ? 'border-orange-600 text-orange-600 dark:text-orange-400'
                          : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'}`}>
                      {key === 'new' ? <Plus size={15} /> : key === 'sent' ? <Send size={15} /> : <Receipt size={15} />}
                      {label}
                      {count !== null && count > 0 && (
                        <span className={`rounded-full px-1.5 text-[11px] font-bold ${key === 'new' ? 'bg-amber-500 text-white' : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200'}`}>{count}</span>
                      )}
                    </button>
                  ))}
                </div>
                <div className={`flex-1 overflow-y-auto max-h-[50vh] thin-scroll ${orderTab === 'new' && drafts.length > 0 ? 'bg-amber-50/60 dark:bg-amber-500/5' : ''}`}>
                  {orderTab === 'new' ? renderNewOrder() : orderTab === 'sent' ? renderSent() : renderBill()}
                </div>
                <div className="flex items-center justify-between px-4 py-3 bg-zinc-50 dark:bg-zinc-800/50 border-t border-zinc-200 dark:border-zinc-800">
                  {orderTab === 'new' ? (
                    <>
                      <span className="text-sm text-zinc-500">Novo pedido</span>
                      <span className="text-lg font-bold text-zinc-900 dark:text-white tabular-nums">{formatCurrency(sum(drafts))}</span>
                    </>
                  ) : (
                    <>
                      <span className="text-sm text-zinc-500">
                        Total{bill.serviceFeeEnabled || bill.discount > 0 || bill.deliveryFee > 0 ? <span className="block text-[11px]">com taxas/desconto</span> : null}
                      </span>
                      <span className="text-2xl font-bold text-zinc-900 dark:text-white tabular-nums">{formatCurrency(bill.total)}</span>
                    </>
                  )}
                </div>
              </section>
            </div>

            {/* Ações */}
            <div className="space-y-3 border-t border-zinc-200 dark:border-zinc-800 -mx-4 px-4 sm:-mx-5 sm:px-5 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => setTableAction('move')}>
                  <ArrowLeftRight size={15} /> {detailComanda.table_id ? 'Trocar mesa' : 'Levar p/ mesa'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setTableAction('merge')}>
                  <Combine size={15} /> Juntar
                </Button>
                <Button size="sm" variant="danger-ghost" className="ml-auto" onClick={() => { setCancelTarget(detailComanda); setCancelReason(''); }}>
                  <Ban size={15} /> Cancelar comanda
                </Button>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:[&>button]:flex-1">
                {pendingRemovals.size > 0 && (
                  <Button variant="danger" size="lg" onClick={() => setReviewRemovals(true)}>
                    <Trash2 size={18} /> Revisar remoções ({pendingRemovals.size})
                  </Button>
                )}
                {pendingRemovals.size > 0 ? null : drafts.length > 0 ? (
                  <Button size="lg" onClick={handleSendOrder} disabled={sending}>
                    {sending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
                    Enviar pedido ({drafts.length} {drafts.length === 1 ? 'item' : 'itens'}) · {formatCurrency(sum(drafts))}
                  </Button>
                ) : isOpen ? (
                  <Button variant="secondary" size="lg" onClick={handleAwaitingPayment} disabled={items.length === 0}>
                    <Clock size={18} /> Pedir a conta
                  </Button>
                ) : (
                  <Button variant="secondary" size="lg" onClick={handleReopen}>
                    <Pencil size={18} /> Voltar para edição
                  </Button>
                )}
                {drafts.length === 0 && pendingRemovals.size === 0 && (
                  <Button variant="success" size="lg" onClick={openPayment} disabled={items.length === 0}>
                    <CheckCircle2 size={18} /> Fechar conta · {formatCurrency(comandaTotal)}
                  </Button>
                )}
              </div>
            </div>
          </div>
          );
        })()}
      </Modal>

      {/* Option picker */}
      <Modal open={!!picker} onClose={() => setPicker(null)} title={picker?.name ?? ''}>
        {picker && (
          <div className="space-y-4">
            {picker.description && (
              <p className="rounded-lg bg-zinc-100 dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-600 dark:text-zinc-300">{picker.description}</p>
            )}
            {(picker.product_variants?.length ?? 0) > 0 && (
              <div>
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Escolha a variação</p>
                <div className="grid grid-cols-3 gap-2">
                  {picker.product_variants!.map((v) => {
                    const active = pickerVariant?.name === v.name;
                    return (
                      <button key={v.id} type="button" onClick={() => setPickerVariant({ name: v.name, price: v.price })}
                        className={`rounded-xl border-2 px-2 py-3 text-sm font-semibold transition-colors ${active ? 'border-orange-500 bg-orange-500/10 text-orange-600 dark:text-orange-400' : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-orange-300'}`}>
                        {v.name}
                        <span className="block text-xs font-normal mt-0.5 opacity-80">{formatCurrency(v.price)}</span>
                      </button>
                    );
                  })}
                </div>
                {(() => {
                  const desc = picker.product_variants!.find((v) => v.name === pickerVariant?.name)?.description;
                  return desc ? (
                    <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400"><span className="font-semibold">{pickerVariant?.name}:</span> {desc}</p>
                  ) : null;
                })()}
              </div>
            )}
            {(picker.product_options?.length ?? 0) > 0 && (
            <div>
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">{picker.option_group_name ?? 'Escolha uma opção'}{picker.option_required === false && <span className="ml-1 text-xs font-normal text-zinc-500">(opcional)</span>}</p>
              <div className="grid grid-cols-2 gap-2">
                {(picker.product_options ?? []).map((o) => {
                  const active = pickerOption === o.label;
                  return (
                    <button key={o.id} type="button" onClick={() => setPickerOption(active && picker.option_required === false ? null : o.label)}
                      className={`rounded-xl border-2 px-3 py-3 text-sm font-semibold transition-colors ${active ? 'border-orange-500 bg-orange-500/10 text-orange-600 dark:text-orange-400' : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-orange-300'}`}>
                      {o.label}
                    </button>
                  );
                })}
              </div>
            </div>
            )}
            <SidesPicker product={picker} variantName={pickerVariant?.name ?? null} products={products} quantity={Math.max(1, Math.floor(parseFloat(itemQty.replace(',', '.')) || 1))} onChange={onSidesChange} />
            <Input label="Observação (opcional)" value={pickerNote} onChange={(e) => setPickerNote(e.target.value)}
              placeholder="Ex.: sem sal" maxLength={120} />
            <div>
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Quantidade</p>
              {(() => {
                const qty = Math.max(1, Math.floor(parseFloat(itemQty.replace(',', '.')) || 1));
                const unit = (pickerVariant?.price ?? picker.sale_price) + sidesExtraPrice(pickerSides.sides);
                return (
                  <div className="flex items-center gap-3">
                    <div className="flex items-center rounded-xl border-2 border-zinc-200 dark:border-zinc-700">
                      <button type="button" onClick={() => setItemQty(String(Math.max(1, qty - 1)))} disabled={qty <= 1}
                        className="p-3 text-zinc-600 dark:text-zinc-300 hover:text-orange-600 disabled:opacity-30" aria-label="Diminuir quantidade">
                        <Minus size={18} />
                      </button>
                      <input value={itemQty} inputMode="numeric"
                        onChange={(e) => setItemQty(e.target.value.replace(/\D/g, '').slice(0, 3))}
                        onBlur={() => setItemQty(String(qty))}
                        className="w-12 bg-transparent text-center text-lg font-bold tabular-nums text-zinc-900 dark:text-white focus:outline-none"
                        aria-label="Quantidade" />
                      <button type="button" onClick={() => setItemQty(String(qty + 1))}
                        className="p-3 text-zinc-600 dark:text-zinc-300 hover:text-orange-600" aria-label="Aumentar quantidade">
                        <Plus size={18} />
                      </button>
                    </div>
                    <div className="text-sm text-zinc-500">
                      {qty}× {formatCurrency(unit)}
                      <span className="block text-base font-bold text-zinc-900 dark:text-white">{formatCurrency(qty * unit)}</span>
                    </div>
                  </div>
                );
              })()}
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setPicker(null)}>Cancelar</Button>
                <Button
                  onClick={() => launchItem(picker, { option_label: pickerOption, notes: pickerNote, variant: pickerVariant, sides: pickerSides.sides })}
                  disabled={
                    ((picker.product_options?.length ?? 0) > 0 && !pickerOption && picker.option_required !== false) ||
                    ((picker.product_variants?.length ?? 0) > 0 && !pickerVariant) ||
                    !pickerSides.valid ||
                    addingId !== null
                  }
                >
                  {addingId ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Lançar
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Notes modal */}
      <Modal open={notesOpen} onClose={() => setNotesOpen(false)} title="Observações da comanda">
        <div className="space-y-4">
          <Textarea value={notesEditing} onChange={(e) => setNotesEditing(e.target.value)} rows={4} placeholder="Ex.: sem cebola, mesa perto da janela…" />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setNotesOpen(false)}>Cancelar</Button>
            <Button onClick={handleSaveNotes}>Salvar</Button>
          </div>
        </div>
      </Modal>

      {/* Confirmação das remoções */}
      <Modal open={reviewRemovals} onClose={() => !removing && setReviewRemovals(false)} title="Confirmar remoção de itens">
        {(() => {
          const list = items.filter((i) => pendingRemovals.has(i.id));
          const inProduction = list.filter((i) => ['waiting_production', 'in_production', 'waiting_kitchen', 'waiting_grill', 'ready'].includes(i.prep_status ?? ''));
          return (
            <div className="space-y-4">
              {inProduction.length > 0 && (
                <div className="flex gap-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300 px-3 py-2.5 text-sm">
                  <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                  <span>
                    {inProduction.length === 1 ? '1 item já está' : `${inProduction.length} itens já estão`} na produção.
                    Quem já começou o preparo receberá um aviso para parar e precisará confirmar que viu.
                  </span>
                </div>
              )}
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 divide-y divide-zinc-100 dark:divide-zinc-800">
                {list.map((i) => (
                  <div key={i.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className="font-bold tabular-nums text-zinc-700 dark:text-zinc-300">{i.quantity}×</span>
                    <span className="flex-1 min-w-0 text-zinc-900 dark:text-white">{i.product_name}</span>
                    {i.prep_status && i.prep_status !== 'none' && (
                      <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${PREP_STATUS_CHIP[i.prep_status]}`}>{PREP_STATUS_LABELS[i.prep_status]}</span>
                    )}
                    <span className="whitespace-nowrap font-semibold tabular-nums">{formatCurrency(i.total)}</span>
                  </div>
                ))}
              </div>
              <p className="text-sm text-zinc-500">
                A conta diminui {formatCurrency(list.reduce((acc, i) => acc + Number(i.total), 0))}. A remoção fica registrada no histórico da comanda.
              </p>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setReviewRemovals(false)} disabled={removing}>Voltar</Button>
                <Button variant="danger" onClick={confirmRemovals} disabled={removing}>
                  {removing ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />} Confirmar remoção
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Cancel modal */}
      <Modal open={!!cancelTarget} onClose={() => setCancelTarget(null)} title="Cancelar comanda">
        <div className="space-y-4">
          <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300 px-3 py-2.5 text-sm">
            O cancelamento exige justificativa e ficará registrado no histórico.
          </div>
          <Textarea label="Justificativa *" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} rows={3} placeholder="Ex.: cliente desistiu do pedido" />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCancelTarget(null)}>Voltar</Button>
            <Button variant="danger" onClick={handleCancel} disabled={!cancelReason.trim()}>Confirmar cancelamento</Button>
          </div>
        </div>
      </Modal>

      {/* Payment modal */}
      <Modal open={paymentOpen} onClose={() => setPaymentOpen(false)} title="Fechar conta e receber" size="xl">
        {detailComanda && (() => {
          const n = Math.max(1, Math.min(50, parseInt(splitPeople, 10) || 1));
          const shares = splitShares(n);
          const perPerson = shares[0] === shares[n - 1]
            ? formatCurrency(shares[0])
            : `${formatCurrency(shares[n - 1])} a ${formatCurrency(shares[0])}`;
          const overpaid = Number(paidTotal.toFixed(2)) - Number(comandaTotal.toFixed(2));
          const progress = comandaTotal > 0 ? Math.min(100, (paidTotal / comandaTotal) * 100) : 0;
          const setAllMethods = (m: PaymentMethod) => setPayments((prev) => prev.map((p) => ({ ...p, method: m })));
          return (
          <div className="flex flex-col gap-5">
            <div className="grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-5">
              {/* ---------- Coluna esquerda: resumo ---------- */}
              <div className="space-y-4">
                <div className="rounded-2xl bg-gradient-to-br from-orange-500 to-orange-700 text-white p-5 shadow-lg shadow-orange-900/20">
                  <p className="text-xs uppercase tracking-wider text-orange-100/80">Total da comanda</p>
                  <p className="text-4xl font-bold mt-1">{formatCurrency(comandaTotal)}</p>
                  <p className="text-xs text-orange-100/80 mt-1">
                    Itens {formatCurrency(bill.subtotal)}
                    {bill.serviceFeeEnabled && <> · serviço {formatCurrency(bill.serviceFee)}</>}
                    {bill.deliveryFee > 0 && <> · entrega {formatCurrency(bill.deliveryFee)}</>}
                    {bill.discount > 0 && <> · desconto −{formatCurrency(bill.discount)}</>}
                  </p>
                </div>

                <section className="rounded-2xl border border-zinc-200 dark:border-zinc-700 p-4 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                    <Users size={16} className="text-orange-500" /> Dividir a conta
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800">
                      <button type="button" onClick={() => setSplitPeople(String(Math.max(1, n - 1)))}
                        className="p-2.5 text-zinc-500 hover:text-orange-500 disabled:opacity-30" disabled={n <= 1} aria-label="Menos uma pessoa">
                        <Minus size={16} />
                      </button>
                      <input
                        type="number" min="1" max="50" step="1"
                        value={splitPeople}
                        onChange={(e) => setSplitPeople(e.target.value)}
                        className="w-10 bg-transparent text-center text-base font-bold text-zinc-900 dark:text-white focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      <button type="button" onClick={() => setSplitPeople(String(Math.min(50, n + 1)))}
                        className="p-2.5 text-zinc-500 hover:text-orange-500 disabled:opacity-30" disabled={n >= 50} aria-label="Mais uma pessoa">
                        <Plus size={16} />
                      </button>
                    </div>
                    <div className="text-right leading-tight">
                      <p className="text-xs text-zinc-500">cada pessoa paga</p>
                      <p className="text-lg font-bold text-orange-600 dark:text-orange-400">{perPerson}</p>
                    </div>
                  </div>


                  <Button variant="secondary" onClick={applySplit} className="w-full">
                    <Split size={15} /> Dividir em {n}
                  </Button>
                </section>
              </div>

              {/* ---------- Coluna direita: pagamentos ---------- */}
              <section className="flex flex-col min-h-0">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                    Pagamentos <span className="text-zinc-400 font-normal">({payments.length})</span>
                  </p>
                  {payments.length > 1 && (
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-zinc-400 mr-1">Todos em:</span>
                      {PAYMENT_METHODS.map((m) => {
                        const Icon = METHOD_UI[m].icon;
                        return (
                          <button key={m} type="button" onClick={() => setAllMethods(m)} title={PAYMENT_METHOD_LABELS[m]}
                            className="p-1.5 rounded-md text-zinc-400 hover:text-orange-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                            <Icon size={15} />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 overflow-y-auto max-h-[44vh] pr-1 thin-scroll">
                  {payments.map((p, i) => (
                    <div key={i} className="group flex items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/30 p-1.5 pl-2.5">
                      <span className="w-5 shrink-0 text-xs font-bold text-zinc-400 tabular-nums">{i + 1}</span>
                      <div className="flex rounded-lg bg-zinc-200/70 dark:bg-zinc-900 p-0.5">
                        {PAYMENT_METHODS.map((m) => {
                          const Icon = METHOD_UI[m].icon;
                          const active = p.method === m;
                          return (
                            <button key={m} type="button" onClick={() => updatePayment(i, { method: m })}
                              title={PAYMENT_METHOD_LABELS[m]} aria-label={PAYMENT_METHOD_LABELS[m]} aria-pressed={active}
                              className={`p-2 rounded-md transition-colors ${active ? 'bg-white dark:bg-zinc-700 text-orange-600 dark:text-orange-400 shadow-sm' : 'text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'}`}>
                              <Icon size={16} />
                            </button>
                          );
                        })}
                      </div>
                      <span className="flex-1 min-w-0 truncate text-xs text-zinc-500">{METHOD_UI[p.method].short}</span>
                      <AmountInput value={Number(p.amount) || 0} onChange={(v) => updatePayment(i, { amount: v })} />
                      <button
                        onClick={() => setPayments((prev) => prev.filter((_, idx) => idx !== i))}
                        disabled={payments.length === 1}
                        className="p-1.5 text-zinc-400 hover:text-red-500 rounded-lg disabled:invisible"
                        title="Remover pagamento"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setPayments((prev) => [...prev, { method: 'pix', amount: Number(remaining.toFixed(2)) }])}
                  className="mt-2 w-full rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 py-2.5 text-sm font-medium text-zinc-500 hover:text-orange-600 hover:border-orange-400 transition-colors flex items-center justify-center gap-2"
                >
                  <Plus size={15} /> Adicionar pagamento
                </button>
              </section>
            </div>

            {/* ---------- Rodapé ---------- */}
            <div className="border-t border-zinc-200 dark:border-zinc-800 -mx-4 px-4 sm:-mx-5 sm:px-5 pt-4 space-y-3">
              <div>
                <div className="flex items-center justify-between text-sm mb-1.5">
                  <span className="text-zinc-500">
                    Recebido <span className="font-semibold text-zinc-900 dark:text-white">{formatCurrency(paidTotal)}</span> de {formatCurrency(comandaTotal)}
                  </span>
                  <span className={`font-semibold ${remaining > 0 ? 'text-amber-600' : overpaid > 0 ? 'text-sky-600' : 'text-emerald-600'}`}>
                    {remaining > 0 ? `Falta ${formatCurrency(remaining)}` : overpaid > 0 ? `Troco ${formatCurrency(overpaid)}` : 'Conta fechada ✓'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div className={`h-full transition-all ${remaining > 0 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${progress}%` }} />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <label className="mr-auto flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300 select-none">
                  <input type="checkbox" checked={printReceiptAfter} onChange={(e) => setPrintReceiptAfter(e.target.checked)}
                    className="rounded border-zinc-300 text-orange-600 focus:ring-orange-500" />
                  <Printer size={14} /> Imprimir recibo
                </label>
                <Button variant="secondary" onClick={() => setPaymentOpen(false)}>Voltar</Button>
                <Button variant="success" onClick={handleConfirmPayment} disabled={closing || remaining > 0}>
                  {closing ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  Confirmar pagamento
                </Button>
              </div>
            </div>
          </div>
          );
        })()}
      </Modal>
    </div>
  );
}
