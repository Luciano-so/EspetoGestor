import { useEffect, useMemo, useState } from 'react';
import {
  Plus, Minus, Trash2, X, Loader2, Clock, User, StickyNote, Ban, CheckCircle2, Split,
  Banknote, QrCode, CreditCard, Wallet, Users, Search, Receipt, Pencil, Send, Lock, Undo2, AlertTriangle,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input, Textarea } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Toast, type ToastState } from '../components/ui/Toast';
import { formatCurrency, formatTime } from '../lib/format';
import {
  PAYMENT_METHOD_LABELS, PREP_SECTOR_LABELS, PREP_STATUS_LABELS,
  type Comanda, type ComandaOrder, type PaymentMethod, type PrepSector, type PrepStatus, type Product, type SalePayment, type TableWithState,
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
}
import { addTable, listTables, openComanda, listComandaItems, addComandaItem, deleteComandaItem, sendComandaOrder, updateComandaItemNotes, updateComandaNotes, markAwaitingPayment, reopenComanda, cancelComanda, closeComanda } from '../services/comandaService';
import { listProducts } from '../services/productService';
import { getSetting } from '../services/settingsService';
import { useAuth } from '../context/AuthContext';

const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'pix', 'card_debit', 'card_credit'];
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
  const [tables, setTables] = useState<TableWithState[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [openModal, setOpenModal] = useState<TableWithState | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [notes, setNotes] = useState('');

  const [detailComanda, setDetailComanda] = useState<Comanda | null>(null);
  const [detailTableName, setDetailTableName] = useState(0);
  const [items, setItems] = useState<{ id: string; product_id: string; product_name: string; unit_price: number; quantity: number; total: number; notes?: string | null; option_label?: string | null; prep_sector?: PrepSector; prep_status?: PrepStatus; order_id?: string | null; created_at?: string }[]>([]);
  const [orders, setOrders] = useState<ComandaOrder[]>([]);
  const [sending, setSending] = useState(false);
  const [orderTab, setOrderTab] = useState<'new' | 'sent' | 'bill'>('new');
  // Remoções de itens já enviados ficam pendentes até a confirmação no final
  const [pendingRemovals, setPendingRemovals] = useState<Set<string>>(new Set());
  const [reviewRemovals, setReviewRemovals] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [productCategory, setProductCategory] = useState('all');
  const [itemQty, setItemQty] = useState('1');
  const [notesEditing, setNotesEditing] = useState('');
  const [notesOpen, setNotesOpen] = useState(false);

  const [cancelTarget, setCancelTarget] = useState<Comanda | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [payments, setPayments] = useState<SalePayment[]>([{ method: 'cash', amount: 0 }]);
  const [closing, setClosing] = useState(false);

  async function load() {
    try {
      const [ts, ps] = await Promise.all([listTables(), listProducts(false)]);
      setTables(ts);
      setProducts(ps.filter((p) => p.active));
      if (detailComanda) {
        const fresh = ts.map((t) => t.comanda).find((c) => c?.id === detailComanda.id);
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

  useEffect(() => { load(); }, []);

  async function handleOpenComanda() {
    if (!openModal || !user) return;
    try {
      await openComanda({ tableId: openModal.id, customerName, notes, userId: user.id });
      setOpenModal(null);
      setCustomerName('');
      setNotes('');
      await load();
      setToast({ type: 'success', message: `Comanda aberta na Mesa ${openModal.number}` });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao abrir comanda' });
    }
  }

  const [productSearch, setProductSearch] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);

  const [picker, setPicker] = useState<Product | null>(null);
  const [pickerOption, setPickerOption] = useState<string | null>(null);
  const [pickerVariant, setPickerVariant] = useState<{ name: string; price: number } | null>(null);
  const [pickerNote, setPickerNote] = useState('');

  function quickAdd(product: Product) {
    if ((product.product_options?.length ?? 0) > 0 || (product.product_variants?.length ?? 0) > 0) {
      setPicker(product);
      setPickerOption(null);
      setPickerVariant(null);
      setItemQty('1');
      setPickerNote('');
      return;
    }
    void launchItem(product);
  }

  async function launchItem(product: Product, extra: { option_label?: string | null; notes?: string | null; variant?: { name: string; price: number } | null } = {}) {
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
      const r = await sendComandaOrder(detailComanda.id);
      const mesa = tables.find((t) => t.comanda?.id === detailComanda.id)?.number;
      // Pedido enviado: fecha a mesa e volta para a lista de mesas
      setDetailComanda(null);
      setProductSearch('');
      setOrderTab('sent');
      await load();
      setToast({ type: 'success', message: `${mesa ? `Mesa ${mesa}: ` : ''}Pedido #${r.number} enviado para a produção (${r.items} ${r.items === 1 ? 'item' : 'itens'})` });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao enviar pedido' });
    } finally {
      setSending(false);
    }
  }

  async function handleRemoveItem(itemId: string) {
    const item = items.find((i) => i.id === itemId);
    // Já enviado: só marca; a remoção acontece ao confirmar no final
    if (item && item.prep_status !== 'draft') {
      setPendingRemovals((prev) => {
        const next = new Set(prev);
        if (next.has(itemId)) next.delete(itemId); else next.add(itemId);
        return next;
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

  const comandaTotal = useMemo(
    () => items.reduce((acc, i) => acc + Number(i.total), 0),
    [items],
  );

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
    setPayments(splitShares(n).map((amount) => ({ method: 'pix' as PaymentMethod, amount })));
  }

  function openPayment() {
    setSplitPeople('1');
    setPayments([{ method: 'cash', amount: Number(comandaTotal.toFixed(2)) }]);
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
      await closeComanda({
        comandaId: detailComanda.id,
        payments: validPayments,
        userId: user.id,
        userRole: user.role,
        allowNegativeStock: allowNegative,
      });
      setPaymentOpen(false);
      setDetailComanda(null);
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-500">
          Toque em uma mesa livre para abrir a comanda, ou em uma mesa ocupada para gerenciar os itens.
        </p>
        {isAdmin && (
          <Button onClick={handleAddTable} disabled={addingTable}>
            {addingTable ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
            Adicionar mesa
          </Button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-zinc-500">
          <Loader2 className="animate-spin mr-2" size={20} /> Carregando mesas…
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
          {tables.map((t) => {
            const c = t.comanda;
            const occupied = !!c;
            const awaiting = c?.status === 'awaiting_payment';
            const total = (c?.comanda_items ?? []).reduce((acc, i) => acc + Number(i.total), 0);
            const pending = (c?.comanda_items ?? []).filter((i) => i.prep_status === 'draft').length;
            return (
              <button
                key={t.id}
                onClick={() => {
                  if (c) {
                    setDetailComanda(c);
                    setItems(c.comanda_items ?? []);
                    setOrders(c.comanda_orders ?? []);
                    setPendingRemovals(new Set());
                    setOrderTab((c.comanda_items ?? []).some((i) => i.prep_status === 'draft') || !(c.comanda_orders ?? []).length ? 'new' : 'sent');
                    setProductCategory('all');
                    setNotesEditing(c.notes ?? '');
                  } else {
                    setOpenModal(t);
                    setCustomerName('');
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
                        <Send size={11} /> {pending} não enviado{pending > 1 ? 's' : ''}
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
          <Input label="Nome do cliente (opcional)" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Ex.: João" />
          <Textarea label="Observações (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpenModal(null)}>Cancelar</Button>
            <Button onClick={handleOpenComanda}>Abrir comanda</Button>
          </div>
        </div>
      </Modal>

      {/* Comanda detail modal */}
      <Modal open={!!detailComanda} onClose={closeDetail} title={`Mesa ${detailTableName || (detailComanda ? tables.find((t) => t.comanda?.id === detailComanda.id)?.number ?? '' : '')}`} wide>
        {detailComanda && (() => {
          const isOpen = detailComanda.status === 'open';
          const drafts = items.filter((i) => i.prep_status === 'draft');
          const renderItem = (i: (typeof items)[number]) => {
            const started = ['in_production', 'waiting_kitchen', 'waiting_grill', 'ready'].includes(i.prep_status ?? '');
            const productLocked = started && products.find((p) => p.id === i.product_id)?.lock_after_production === true;
            const locked = i.prep_status === 'delivered' || productLocked;
            const marked = pendingRemovals.has(i.id);
            return (
                    <div key={i.id} className={`group px-4 py-2.5 ${marked ? 'bg-red-50 dark:bg-red-500/10' : ''}`}>
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 shrink-0 min-w-[2rem] rounded-md bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-center text-xs font-bold text-zinc-700 dark:text-zinc-300 tabular-nums">
                          {i.quantity}×
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start gap-2">
                            <p className={`flex-1 min-w-0 text-sm font-medium leading-snug ${marked ? 'line-through text-zinc-400' : 'text-zinc-900 dark:text-white'}`}>{i.product_name}</p>
                            <span className={`shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums ${marked ? 'line-through text-zinc-400' : 'text-zinc-900 dark:text-white'}`}>{formatCurrency(i.total)}</span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {marked && (
                              <span className="whitespace-nowrap rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">Será removido</span>
                            )}
                            {i.option_label && (
                              <span className="whitespace-nowrap rounded-md bg-orange-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-orange-600 dark:text-orange-400">{i.option_label}</span>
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
                              {locked ? (
                                <span className="p-1 text-zinc-300 dark:text-zinc-600" title={productLocked ? 'Já entrou em produção: este produto não pode ser cancelado' : 'Item entregue: não pode ser alterado nem removido'}>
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
                                      title="Remover item">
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
                  const delivered = list.filter((i) => i.prep_status === 'delivered' || i.prep_status === 'none').length;
                  const ready = list.filter((i) => i.prep_status === 'ready').length;
                  const doing = list.length - delivered - ready;
                  return (
                    <div key={o.id} className="rounded-xl border border-zinc-200 dark:border-zinc-700 overflow-hidden">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 bg-zinc-50 dark:bg-zinc-800/60">
                        <span className="text-sm font-bold text-zinc-900 dark:text-white">Pedido #{o.number}</span>
                        <span className="text-xs text-zinc-500">{formatTime(o.sent_at)}{o.sent_by_name && <> · {o.sent_by_name}</>}</span>
                        <span className="ml-auto text-sm font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">{formatCurrency(sum(list))}</span>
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
              {detailComanda.customer_name && (
                <span className="flex items-center gap-1 rounded-full bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 text-zinc-600 dark:text-zinc-400">
                  <User size={12} /> {detailComanda.customer_name}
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
                      <span className="text-sm text-zinc-500">Total da mesa</span>
                      <span className="text-2xl font-bold text-zinc-900 dark:text-white tabular-nums">{formatCurrency(sum(sentItems))}</span>
                    </>
                  )}
                </div>
              </section>
            </div>

            {/* Ações */}
            <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 border-t border-zinc-200 dark:border-zinc-800 -mx-4 px-4 sm:-mx-5 sm:px-5 pt-4">
              <button
                onClick={() => { setCancelTarget(detailComanda); setCancelReason(''); }}
                className="flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"
              >
                <Ban size={15} /> Cancelar comanda
              </button>
              <div className="sm:ml-auto flex flex-col sm:flex-row gap-2">
                {pendingRemovals.size > 0 && (
                  <button type="button" onClick={() => setReviewRemovals(true)}
                    className="flex items-center justify-center gap-2 rounded-xl bg-red-600 hover:bg-red-700 px-5 py-3 text-base font-bold text-white shadow-sm">
                    <Trash2 size={18} /> Revisar remoções ({pendingRemovals.size})
                  </button>
                )}
                {pendingRemovals.size > 0 ? null : drafts.length > 0 ? (
                  <button type="button" onClick={handleSendOrder} disabled={sending}
                    className="flex items-center justify-center gap-2 rounded-xl bg-orange-600 hover:bg-orange-700 px-6 py-3 text-base font-bold text-white shadow-sm disabled:opacity-60">
                    {sending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
                    Enviar pedido ({drafts.length} {drafts.length === 1 ? 'item' : 'itens'}) · {formatCurrency(sum(drafts))}
                  </button>
                ) : isOpen ? (
                  <Button variant="secondary" onClick={handleAwaitingPayment} disabled={items.length === 0}>
                    <Clock size={15} /> Pedir a conta
                  </Button>
                ) : (
                  <Button variant="secondary" onClick={handleReopen}>
                    <Pencil size={15} /> Voltar para edição
                  </Button>
                )}
                {drafts.length === 0 && pendingRemovals.size === 0 && (
                  <Button variant="success" onClick={openPayment} disabled={items.length === 0}>
                    <CheckCircle2 size={16} /> Fechar conta · {formatCurrency(comandaTotal)}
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
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Escolha uma opção</p>
              <div className="grid grid-cols-2 gap-2">
                {(picker.product_options ?? []).map((o) => {
                  const active = pickerOption === o.label;
                  return (
                    <button key={o.id} type="button" onClick={() => setPickerOption(o.label)}
                      className={`rounded-xl border-2 px-3 py-3 text-sm font-semibold transition-colors ${active ? 'border-orange-500 bg-orange-500/10 text-orange-600 dark:text-orange-400' : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-orange-300'}`}>
                      {o.label}
                    </button>
                  );
                })}
              </div>
            </div>
            )}
            <Input label="Observação (opcional)" value={pickerNote} onChange={(e) => setPickerNote(e.target.value)}
              placeholder="Ex.: sem sal" maxLength={120} />
            <div>
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Quantidade</p>
              {(() => {
                const qty = Math.max(1, Math.floor(parseFloat(itemQty.replace(',', '.')) || 1));
                const unit = pickerVariant?.price ?? picker.sale_price;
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
                  onClick={() => launchItem(picker, { option_label: pickerOption, notes: pickerNote, variant: pickerVariant })}
                  disabled={
                    ((picker.product_options?.length ?? 0) > 0 && !pickerOption) ||
                    ((picker.product_variants?.length ?? 0) > 0 && !pickerVariant) ||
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
                  <p className="text-xs text-orange-100/80 mt-1">{items.length} {items.length === 1 ? 'item' : 'itens'}</p>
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
              <div className="flex justify-end gap-2">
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
