import { useEffect, useMemo, useState } from 'react';
import {
  Plus, Minus, Trash2, X, Loader2, Clock, User, StickyNote, Ban, CheckCircle2, Split,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input, Textarea } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Toast, type ToastState } from '../components/ui/Toast';
import { formatCurrency, formatTime } from '../lib/format';
import { PAYMENT_METHOD_LABELS, type Comanda, type PaymentMethod, type Product, type SalePayment, type TableWithState } from '../lib/types';
import { listTables, openComanda, listComandaItems, addComandaItem, deleteComandaItem, updateComandaNotes, markAwaitingPayment, cancelComanda, closeComanda } from '../services/comandaService';
import { listProducts } from '../services/productService';
import { getSetting } from '../services/settingsService';
import { useAuth } from '../context/AuthContext';

const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'pix', 'card_debit', 'card_credit'];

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
  const [items, setItems] = useState<{ id: string; product_id: string; product_name: string; unit_price: number; quantity: number; total: number }[]>([]);
  const [selectedProduct, setSelectedProduct] = useState('');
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

  async function handleAddItem() {
    if (!detailComanda) return;
    const product = products.find((p) => p.id === selectedProduct);
    const qty = parseFloat(itemQty.replace(',', '.'));
    if (!product) return setToast({ type: 'error', message: 'Selecione um produto' });
    if (isNaN(qty) || qty <= 0) return setToast({ type: 'error', message: 'Quantidade inválida' });
    try {
      await addComandaItem(detailComanda.id, product, qty);
      setSelectedProduct('');
      setItemQty('1');
      await load();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao adicionar item' });
    }
  }

  async function handleRemoveItem(itemId: string) {
    try {
      await deleteComandaItem(itemId);
      await load();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao remover item' });
    }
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

  function openPayment() {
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
    await markAwaitingPayment(detailComanda.id);
    await load();
  }

  const activeProducts = products;

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <p className="text-sm text-zinc-500">
        Toque em uma mesa livre para abrir a comanda, ou em uma mesa ocupada para gerenciar os itens.
      </p>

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
            return (
              <button
                key={t.id}
                onClick={() => {
                  if (c) {
                    setDetailComanda(c);
                    setItems(c.comanda_items ?? []);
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
      <Modal open={!!detailComanda} onClose={() => setDetailComanda(null)} title={`Comanda — Mesa ${detailTableName || (detailComanda ? tables.find((t) => t.comanda?.id === detailComanda.id)?.number ?? '' : '')}`} wide>
        {detailComanda && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-zinc-600 dark:text-zinc-400">
              <span className="flex items-center gap-1"><Clock size={14} /> Aberta às {formatTime(detailComanda.opened_at)}</span>
              {detailComanda.customer_name && (
                <span className="flex items-center gap-1"><User size={14} /> {detailComanda.customer_name}</span>
              )}
              {detailComanda.notes && (
                <span className="flex items-center gap-1"><StickyNote size={14} /> {detailComanda.notes}</span>
              )}
              <button
                onClick={() => { setNotesEditing(detailComanda.notes ?? ''); setNotesOpen(true); }}
                className="text-orange-600 hover:underline text-xs font-medium"
              >
                Editar observações
              </button>
            </div>

            {items.length === 0 ? (
              <p className="text-sm text-zinc-500 py-4 text-center">Nenhum item lançado ainda.</p>
            ) : (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-zinc-50 dark:bg-zinc-800/60">
                    <tr className="text-left text-zinc-500 text-xs">
                      <th className="px-3 py-2 font-medium">Item</th>
                      <th className="px-3 py-2 font-medium text-center">Qtd.</th>
                      <th className="px-3 py-2 font-medium text-right">Unit.</th>
                      <th className="px-3 py-2 font-medium text-right">Total</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {items.map((i) => (
                      <tr key={i.id} className="text-zinc-800 dark:text-zinc-200">
                        <td className="px-3 py-2">{i.product_name}</td>
                        <td className="px-3 py-2 text-center">{i.quantity}</td>
                        <td className="px-3 py-2 text-right">{formatCurrency(i.unit_price)}</td>
                        <td className="px-3 py-2 text-right font-medium">{formatCurrency(i.total)}</td>
                        <td className="px-3 py-2 text-right">
                          <button onClick={() => handleRemoveItem(i.id)} className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30" title="Remover item">
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="rounded-xl bg-zinc-50 dark:bg-zinc-800/60 p-3 flex items-center justify-between">
              <span className="text-sm text-zinc-600 dark:text-zinc-400">Valor parcial</span>
              <span className="text-xl font-bold text-zinc-900 dark:text-white">{formatCurrency(comandaTotal)}</span>
            </div>

            {detailComanda.status === 'open' && (
              <div className="border border-zinc-200 dark:border-zinc-700 rounded-xl p-3 space-y-3">
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Lançar produto</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={selectedProduct}
                    onChange={(e) => setSelectedProduct(e.target.value)}
                    className="flex-1 rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-2.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="">Selecione um produto…</option>
                    {activeProducts.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} — {formatCurrency(p.sale_price)}</option>
                    ))}
                  </select>
                  <input
                    type="number" min="0.001" step="any" value={itemQty}
                    onChange={(e) => setItemQty(e.target.value)}
                    className="w-full sm:w-24 rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-2.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                  <Button onClick={handleAddItem}><Plus size={16} /> Lançar</Button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button variant="danger" size="sm" onClick={() => { setCancelTarget(detailComanda); setCancelReason(''); }}>
                <Ban size={15} /> Cancelar comanda
              </Button>
              {detailComanda.status === 'open' && (
                <Button variant="secondary" size="sm" onClick={handleAwaitingPayment}>
                  Aguardando fechamento
                </Button>
              )}
              {detailComanda.status === 'awaiting_payment' && (
                <Button variant="secondary" size="sm" onClick={() => load()}>
                  <X size={15} /> Voltar para edição
                </Button>
              )}
              <Button variant="success" onClick={openPayment} disabled={items.length === 0}>
                <CheckCircle2 size={16} /> Fechar conta — {formatCurrency(comandaTotal)}
              </Button>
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

      {/* Cancel modal */}
      <Modal open={!!cancelTarget} onClose={() => setCancelTarget(null)} title="Cancelar comanda">
        <div className="space-y-4">
          <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2.5 text-sm">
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
      <Modal open={paymentOpen} onClose={() => setPaymentOpen(false)} title="Fechar conta e receber">
        {detailComanda && (
          <div className="space-y-4">
            <div className="rounded-xl bg-zinc-900 text-white p-4 flex items-center justify-between">
              <span className="text-sm text-zinc-300">Total da comanda</span>
              <span className="text-2xl font-bold">{formatCurrency(comandaTotal)}</span>
            </div>

            <div className="space-y-3">
              {payments.map((p, i) => (
                <div key={i} className="flex gap-2 items-end">
                  <div className="flex-1">
                    <select
                      value={p.method}
                      onChange={(e) => updatePayment(i, { method: e.target.value as PaymentMethod })}
                      className="w-full rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-2.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    >
                      {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
                    </select>
                  </div>
                  <input
                    type="number" min="0" step="0.01"
                    value={p.amount || ''}
                    onChange={(e) => updatePayment(i, { amount: parseFloat(e.target.value) || 0 })}
                    placeholder="0,00"
                    className="w-32 rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-2.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                  {payments.length > 1 && (
                    <button onClick={() => setPayments((prev) => prev.filter((_, idx) => idx !== i))} className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg" title="Remover forma">
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Button variant="secondary" size="sm" onClick={() => setPayments((prev) => [...prev, { method: 'pix', amount: Number(remaining.toFixed(2)) }])}>
                <Split size={15} /> Pagamento dividido
              </Button>
              <span className={remaining > 0 ? 'text-amber-600 font-medium' : 'text-emerald-600 font-medium'}>
                {remaining > 0 ? `Falta: ${formatCurrency(remaining)}` : 'Valor completo coberto'}
              </span>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setPaymentOpen(false)}>Voltar</Button>
              <Button variant="success" onClick={handleConfirmPayment} disabled={closing || remaining > 0}>
                {closing && <Loader2 size={16} className="animate-spin" />}
                Confirmar pagamento
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
