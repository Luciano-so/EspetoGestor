import { useState } from 'react';
import { Loader2, Lock, LockOpen } from 'lucide-react';
import { CashSummaryCard } from '../components/cash/CashSummaryCard';
import { CloseCashModal, MovementModal, OpenCashModal } from '../components/cash/CashModals';
import { MovementsTable } from '../components/cash/MovementsTable';
import { SessionHistoryList } from '../components/cash/SessionHistoryList';
import { useCash } from '../components/cash/useCash';
import { Button } from '../components/ui/Button';
import { Tabs } from '../components/ui/Tabs';
import { Toast } from '../components/ui/Toast';
import { useAuth } from '../context/AuthContext';
import { formatCurrency } from '../lib/format';
import type { ManualMovementType } from '../lib/types';
import { closeCashSession, openCashSession, registerManualMovement } from '../services/cashService';

type Tab = 'current' | 'movements' | 'history';
type Dialog = { kind: 'open' } | { kind: 'movement'; type: ManualMovementType } | { kind: 'close' } | null;

/** Caixa: abertura, movimentações, fechamento e histórico. Cada bloco é um componente em components/cash. */
export function CashPage() {
  const { user, isAdmin } = useAuth();
  const cash = useCash();
  const { session, sessions, movements, totals, loading, toast, setToast, reload } = cash;
  const [tab, setTab] = useState<Tab>('current');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);

  /** Executa uma ação, mostra o resultado e recarrega o caixa. */
  async function perform(action: () => Promise<string | void>, fallback: string) {
    setBusy(true);
    try {
      const message = await action();
      setDialog(null);
      await reload();
      setToast({ type: 'success', message: message || 'Feito' });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : fallback });
    } finally {
      setBusy(false);
    }
  }

  const open = (amount: number) => user && perform(async () => { await openCashSession({ openingAmount: amount, userId: user.id }); return 'Caixa aberto com sucesso'; }, 'Erro ao abrir caixa');
  const movement = (type: ManualMovementType, description: string, amount: number) => user && session &&
    perform(async () => { await registerManualMovement({ sessionId: session.id, type, description, amount, userId: user.id }); return 'Movimentação registrada'; }, 'Erro ao registrar');
  const close = (counted: number, closedAt: string | null) => session && perform(async () => {
    const { difference } = await closeCashSession({ sessionId: session.id, countedAmount: counted, closedAt });
    return difference === 0 ? 'Caixa fechado sem diferença' : `Caixa fechado. Diferença: ${formatCurrency(difference)}`;
  }, 'Erro ao fechar caixa');

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <Tabs label="Caixa" value={tab} onChange={setTab}
        tabs={[{ key: 'current', label: 'Caixa atual' }, { key: 'movements', label: 'Movimentações' }, { key: 'history', label: 'Histórico de caixas' }]} />

      {loading ? (
        <div className="flex items-center justify-center py-20 text-zinc-500 dark:text-zinc-400"><Loader2 className="animate-spin mr-2" size={20} /> Carregando…</div>
      ) : tab === 'history' ? (
        <SessionHistoryList sessions={sessions} />
      ) : !session || !totals ? (
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-8 text-center">
          <Lock size={40} className="mx-auto text-zinc-500 dark:text-zinc-400 mb-3" />
          <h2 className="font-semibold text-zinc-900 dark:text-white mb-1">Nenhum caixa aberto</h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-5">Abra o caixa informando o valor inicial em dinheiro para começar a registrar vendas e movimentações.</p>
          {isAdmin
            ? <Button onClick={() => setDialog({ kind: 'open' })}><LockOpen size={16} /> Abrir caixa</Button>
            : <p className="text-xs text-zinc-500 dark:text-zinc-400">Somente administradores podem abrir o caixa.</p>}
        </div>
      ) : tab === 'current' ? (
        <CashSummaryCard session={session} totals={totals} onMovement={(type) => setDialog({ kind: 'movement', type })} onClose={() => setDialog({ kind: 'close' })} />
      ) : (
        <MovementsTable movements={movements} />
      )}

      {dialog?.kind === 'open' && <OpenCashModal responsible={user?.name ?? ''} busy={busy} onConfirm={(a) => void open(a)} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'movement' && <MovementModal type={dialog.type} busy={busy} onConfirm={(d, a) => void movement(dialog.type, d, a)} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'close' && session && totals && <CloseCashModal session={session} totals={totals} busy={busy} onConfirm={(c, at) => void close(c, at)} onClose={() => setDialog(null)} />}
    </div>
  );
}
