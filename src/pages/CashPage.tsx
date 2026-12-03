import { useEffect, useMemo, useState } from 'react';
import {
  LockOpen, Lock, ArrowDownCircle, ArrowUpCircle, ShoppingBag, History, Loader2, Wallet,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input, Select, Textarea } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Toast, type ToastState } from '../components/ui/Toast';
import { formatCurrency, formatDateTime } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  getOpenSession, openCashSession, listSessions, listMovements,
  registerManualMovement, computeSessionTotals, closeCashSession,
} from '../services/cashService';
import { PAYMENT_METHOD_LABELS, type CashMovement, type CashSession } from '../lib/types';
import type { CashMovementType } from '../lib/types';

type Tab = 'current' | 'movements' | 'history';

export function CashPage() {
  const { user, isAdmin } = useAuth();
  const [tab, setTab] = useState<Tab>('current');
  const [session, setSession] = useState<CashSession | null>(null);
  const [sessions, setSessions] = useState<CashSession[]>([]);
  const [movements, setMovements] = useState<CashMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [busy, setBusy] = useState(false);

  // open modal
  const [openModal, setOpenModal] = useState(false);
  const [openingAmount, setOpeningAmount] = useState('100,00');

  // movement modal
  const [movModal, setMovModal] = useState<null | 'entry' | 'withdrawal' | 'expense'>(null);
  const [movDescription, setMovDescription] = useState('');
  const [movAmount, setMovAmount] = useState('');

  // close modal
  const [closeModal, setCloseModal] = useState(false);
  const [counted, setCounted] = useState('');

  const titles: Record<string, string> = {
    entry: 'Entrada de dinheiro',
    withdrawal: 'Retirada / Sangria',
    expense: 'Despesa',
  };

  async function load() {
    try {
      const [open, all] = await Promise.all([getOpenSession(), listSessions()]);
      setSession(open);
      setSessions(all);
      if (open) {
        setMovements(await listMovements(open.id));
      } else {
        setMovements([]);
      }
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao carregar caixa' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const totals = useMemo(
    () => (session ? computeSessionTotals(session, movements) : null),
    [session, movements],
  );

  async function handleOpen() {
    if (!user) return;
    const value = parseFloat(openingAmount.replace(/\./g, '').replace(',', '.'));
    if (isNaN(value) || value < 0) return setToast({ type: 'error', message: 'Informe um valor inicial válido' });
    setBusy(true);
    try {
      await openCashSession({ openingAmount: value, userId: user.id });
      setOpenModal(false);
      await load();
      setToast({ type: 'success', message: 'Caixa aberto com sucesso' });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao abrir caixa' });
    } finally {
      setBusy(false);
    }
  }

  async function handleMovement() {
    if (!user || !session || !movModal) return;
    const value = parseFloat(movAmount.replace(/\./g, '').replace(',', '.'));
    if (!movDescription.trim()) return setToast({ type: 'error', message: 'Informe a descrição' });
    if (isNaN(value) || value <= 0) return setToast({ type: 'error', message: 'Informe um valor válido' });
    setBusy(true);
    try {
      await registerManualMovement({
        sessionId: session.id, type: movModal, description: movDescription, amount: value, userId: user.id,
      });
      setMovModal(null);
      setMovDescription('');
      setMovAmount('');
      await load();
      setToast({ type: 'success', message: 'Movimentação registrada' });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao registrar' });
    } finally {
      setBusy(false);
    }
  }

  const expected = totals?.expectedCash ?? 0;

  async function handleConfirmClose() {
    if (!user || !session) return;
    const value = parseFloat(counted.replace(/\./g, '').replace(',', '.'));
    if (isNaN(value) || value < 0) return setToast({ type: 'error', message: 'Informe o valor contado em dinheiro' });
    setBusy(true);
    try {
      const { difference } = await closeCashSession({
        sessionId: session.id,
        countedAmount: value,
        expectedAmount: expected,
        userId: user.id,
      });
      setCloseModal(false);
      setCounted('');
      await load();
      setToast({
        type: difference === 0 ? 'success' : 'info',
        message: difference === 0
          ? 'Caixa fechado sem diferença'
          : `Caixa fechado. Diferença: ${formatCurrency(difference)}`,
      });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao fechar caixa' });
    } finally {
      setBusy(false);
    }
  }

  const movementLabel: Record<CashMovementType, string> = {
    sale_cash: 'Venda (dinheiro)', sale_pix: 'Venda (PIX)',
    sale_card_debit: 'Venda (cartão débito)', sale_card_credit: 'Venda (cartão crédito)',
    entry: 'Entrada', withdrawal: 'Retirada/Sangria', expense: 'Despesa',
  };

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="flex gap-2 border-b border-zinc-200 dark:border-zinc-800 overflow-x-auto">
        {([
          ['current', 'Caixa atual'],
          ['movements', 'Movimentações'],
          ['history', 'Histórico de caixas'],
        ] as [Tab, string][]).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors
              ${tab === key ? 'border-orange-600 text-orange-600' : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-zinc-500">
          <Loader2 className="animate-spin mr-2" size={20} /> Carregando…
        </div>
      ) : !session ? (
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-8 text-center">
          <Lock size={40} className="mx-auto text-zinc-400 mb-3" />
          <h2 className="font-semibold text-zinc-900 dark:text-white mb-1">Nenhum caixa aberto</h2>
          <p className="text-sm text-zinc-500 mb-5">
            Abra o caixa informando o valor inicial em dinheiro para começar a registrar vendas e movimentações.
          </p>
          {isAdmin ? (
            <Button onClick={() => setOpenModal(true)}><LockOpen size={16} /> Abrir caixa</Button>
          ) : (
            <p className="text-xs text-zinc-400">Somente administradores podem abrir o caixa.</p>
          )}
        </div>
      ) : tab === 'current' ? (
        <div className="space-y-4">
          <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <LockOpen size={18} className="text-emerald-600" />
              <h2 className="font-semibold text-zinc-900 dark:text-white">Caixa aberto</h2>
              <span className="ml-auto text-xs text-zinc-500">Aberto em {formatDateTime(session.opened_at)}</span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                ['Fundo inicial', formatCurrency(session.opening_amount)],
                ['Vendas em dinheiro', formatCurrency(totals?.sales_cash ?? 0)],
                ['Vendas em PIX', formatCurrency(totals?.sales_pix ?? 0)],
                ['Vendas em cartão', formatCurrency((totals?.sales_card_debit ?? 0) + (totals?.sales_card_credit ?? 0))],
                ['Entradas', formatCurrency(totals?.entries ?? 0)],
                ['Retiradas/Sangrias', formatCurrency((totals?.withdrawals ?? 0) + (totals?.expenses ?? 0))],
                ['Esperado em dinheiro', formatCurrency(expected)],
                ['Vendas totais na sessão', formatCurrency(
                  (totals?.sales_cash ?? 0) + (totals?.sales_pix ?? 0) + (totals?.sales_card_debit ?? 0) + (totals?.sales_card_credit ?? 0),
                )],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-zinc-50 dark:bg-zinc-800/60 p-3">
                  <p className="text-xs text-zinc-500">{label}</p>
                  <p className="font-bold text-zinc-900 dark:text-white mt-0.5">{value}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap justify-end gap-2 mt-4">
              <Button variant="secondary" size="sm" onClick={() => { setMovModal('entry'); setMovDescription(''); setMovAmount(''); }}>
                <ArrowDownCircle size={15} /> Entrada
              </Button>
              <Button variant="secondary" size="sm" onClick={() => { setMovModal('withdrawal'); setMovDescription(''); setMovAmount(''); }}>
                <ArrowUpCircle size={15} /> Sangria / Retirada
              </Button>
              <Button variant="secondary" size="sm" onClick={() => { setMovModal('expense'); setMovDescription(''); setMovAmount(''); }}>
                <ShoppingBag size={15} /> Despesa
              </Button>
              <Button variant="danger" size="sm" onClick={() => { setCounted(expected.toFixed(2).replace('.', ',')); setCloseModal(true); }}>
                <Lock size={15} /> Fechar caixa
              </Button>
            </div>
          </div>
        </div>
      ) : tab === 'movements' ? (
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
          {movements.length === 0 ? (
            <p className="text-sm text-zinc-500 text-center py-14">Nenhuma movimentação neste caixa.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-left text-zinc-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Data/Hora</th>
                    <th className="px-4 py-3 font-medium">Tipo</th>
                    <th className="px-4 py-3 font-medium">Descrição</th>
                    <th className="px-4 py-3 font-medium text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-2.5 whitespace-nowrap text-zinc-500">{formatDateTime(m.created_at)}</td>
                      <td className="px-4 py-2.5">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          m.type.startsWith('sale') ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                          : m.type === 'entry' ? 'bg-sky-100 text-sky-700'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400'}`}>
                          {movementLabel[m.type]}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">{m.description}</td>
                      <td className="px-4 py-2.5 text-right font-medium">{formatCurrency(m.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {sessions.length === 0 ? (
            <p className="text-sm text-zinc-500 text-center py-14">Nenhum caixa registrado ainda.</p>
          ) : sessions.map((s) => {
            const diff = s.difference != null ? Number(s.difference) : null;
            return (
              <div key={s.id} className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 shadow-sm">
                <div className="flex flex-wrap items-center gap-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.status === 'open' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400' : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300'}`}>
                    {s.status === 'open' ? 'Aberto' : 'Fechado'}
                  </span>
                  <span className="text-sm text-zinc-600 dark:text-zinc-400">
                    {formatDateTime(s.opened_at)} {s.closed_at ? `→ ${formatDateTime(s.closed_at)}` : ''}
                  </span>
                  <div className="ml-auto text-right">
                    <p className="text-sm font-bold text-zinc-900 dark:text-white">
                      Esperado: {formatCurrency(s.expected_amount ?? 0)}
                    </p>
                    <p className={`text-xs font-medium ${
                      diff == null ? 'text-zinc-500' : diff === 0 ? 'text-emerald-600' : Math.abs(diff) < 0.01 ? 'text-emerald-600' : 'text-red-500'}`}>
                      {diff == null ? 'Em aberto' : `Diferença: ${formatCurrency(diff)}`}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-xs">
                  <span className="rounded bg-zinc-50 dark:bg-zinc-800/60 px-2 py-1.5 text-zinc-600 dark:text-zinc-400">
                    Dinheiro: <strong className="text-zinc-900 dark:text-white">{formatCurrency(s.total_sales_cash)}</strong>
                  </span>
                  <span className="rounded bg-zinc-50 dark:bg-zinc-800/60 px-2 py-1.5 text-zinc-600 dark:text-zinc-400">
                    PIX: <strong className="text-zinc-900 dark:text-white">{formatCurrency(s.total_sales_pix)}</strong>
                  </span>
                  <span className="rounded bg-zinc-50 dark:bg-zinc-800/60 px-2 py-1.5 text-zinc-600 dark:text-zinc-400">
                    Débito: <strong className="text-zinc-900 dark:text-white">{formatCurrency(s.total_sales_card_debit)}</strong>
                  </span>
                  <span className="rounded bg-zinc-50 dark:bg-zinc-800/60 px-2 py-1.5 text-zinc-600 dark:text-zinc-400">
                    Crédito: <strong className="text-zinc-900 dark:text-white">{formatCurrency(s.total_sales_card_credit)}</strong>
                  </span>
                </div>
                <div className="mt-2 text-xs text-zinc-500 flex flex-wrap gap-x-4">
                  <span>Entradas: {formatCurrency(s.total_entries)}</span>
                  <span>Retiradas: {formatCurrency(s.total_withdrawals)}</span>
                  <span>Despesas: {formatCurrency(s.total_expenses)}</span>
                  <span>Contado: {s.closing_amount != null ? formatCurrency(s.closing_amount) : '—'}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Open cash modal */}
      <Modal open={openModal} onClose={() => setOpenModal(false)} title="Abrir caixa">
        <div className="space-y-4">
          <Input label="Valor inicial em dinheiro (R$)" value={openingAmount} onChange={(e) => setOpeningAmount(e.target.value)} />
          <p className="text-sm text-zinc-500">Responsável: <strong className="text-zinc-800 dark:text-zinc-200">{user?.name}</strong></p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpenModal(false)}>Cancelar</Button>
            <Button onClick={handleOpen} disabled={busy}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Wallet size={16} />} Abrir caixa
            </Button>
          </div>
        </div>
      </Modal>

      {/* Manual movement modal */}
      <Modal open={!!movModal} onClose={() => setMovModal(null)} title={movModal ? titles[movModal] : ''}>
        <div className="space-y-4">
          <Input label="Descrição *" value={movDescription} onChange={(e) => setMovDescription(e.target.value)} placeholder="Ex.: compra de carvão" />
          <Input label="Valor (R$) *" value={movAmount} onChange={(e) => setMovAmount(e.target.value)} placeholder="0,00" />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMovModal(null)}>Cancelar</Button>
            <Button onClick={handleMovement} disabled={busy}>Registrar</Button>
          </div>
        </div>
      </Modal>

      {/* Close cash modal */}
      <Modal open={closeModal} onClose={() => setCloseModal(false)} title="Fechar caixa">
        {session && totals && (
          <div className="space-y-4">
            <div className="rounded-xl bg-zinc-50 dark:bg-zinc-800/60 p-4 space-y-1.5 text-sm">
              <div className="flex justify-between"><span className="text-zinc-500">Fundo inicial</span><span>{formatCurrency(session.opening_amount)}</span></div>
              <div className="flex justify-between"><span className="text-zinc-500">Vendas em dinheiro</span><span>{formatCurrency(totals.sales_cash)}</span></div>
              <div className="flex justify-between"><span className="text-zinc-500">Entradas</span><span>{formatCurrency(totals.entries)}</span></div>
              <div className="flex justify-between"><span className="text-zinc-500">Retiradas</span><span>-{formatCurrency(totals.withdrawals)}</span></div>
              <div className="flex justify-between"><span className="text-zinc-500">Despesas</span><span>-{formatCurrency(totals.expenses)}</span></div>
              <div className="flex justify-between border-t border-zinc-200 dark:border-zinc-700 pt-2 font-bold text-zinc-900 dark:text-white">
                <span>Esperado em dinheiro</span><span>{formatCurrency(expected)}</span>
              </div>
            </div>
            <Input label="Valor contado em dinheiro (R$) *" value={counted} onChange={(e) => setCounted(e.target.value)} />
            <p className="text-xs text-zinc-500">
              Após o fechamento, as movimentações deste caixa ficam bloqueadas. Correções devem ser lançadas em um novo caixa.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setCloseModal(false)}>Voltar</Button>
              <Button variant="danger" onClick={handleConfirmClose} disabled={busy}>
                {busy && <Loader2 size={16} className="animate-spin" />} Confirmar fechamento
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
