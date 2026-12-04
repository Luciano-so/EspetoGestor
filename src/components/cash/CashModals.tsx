import { useState } from 'react';
import { Loader2, Wallet } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input, MoneyInput } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { formatCurrency, formatDateTime, parseBRL } from '../../lib/format';
import type { CashSession, ManualMovementType } from '../../lib/types';
import type { SessionTotals } from '../../services/cashService';

const MOVEMENT_TITLES: Record<ManualMovementType, string> = {
  entry: 'Entrada de dinheiro',
  withdrawal: 'Retirada / Sangria',
  expense: 'Despesa',
};

/** Abertura do caixa com o fundo inicial. */
export function OpenCashModal({ responsible, busy, onConfirm, onClose }: {
  responsible: string;
  busy: boolean;
  onConfirm: (amount: number) => void;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState('100,00');
  const value = parseBRL(amount);
  return (
    <Modal open onClose={onClose} title="Abrir caixa">
      <div className="space-y-4">
        <MoneyInput label="Valor inicial em dinheiro" value={amount} onChange={setAmount} />
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Responsável: <strong className="text-zinc-800 dark:text-zinc-200">{responsible}</strong></p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => onConfirm(value)} disabled={busy || isNaN(value) || value < 0}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Wallet size={16} />} Abrir caixa
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** Entrada, sangria ou despesa lançada à mão. */
export function MovementModal({ type, busy, onConfirm, onClose }: {
  type: ManualMovementType;
  busy: boolean;
  onConfirm: (description: string, amount: number) => void;
  onClose: () => void;
}) {
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const value = parseBRL(amount);
  return (
    <Modal open onClose={onClose} title={MOVEMENT_TITLES[type]}>
      <div className="space-y-4">
        <Input label="Descrição *" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: compra de carvão" autoFocus />
        <MoneyInput label="Valor *" value={amount} onChange={setAmount} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => onConfirm(description.trim(), value)} disabled={busy || !description.trim() || isNaN(value) || value <= 0}>Registrar</Button>
        </div>
      </div>
    </Modal>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between"><span className="text-zinc-500 dark:text-zinc-400">{label}</span><span>{value}</span></div>;
}

/** Fechamento: confere o esperado em dinheiro e registra o valor contado. */
export function CloseCashModal({ session, totals, busy, onConfirm, onClose }: {
  session: CashSession;
  totals: SessionTotals;
  busy: boolean;
  onConfirm: (counted: number, closedAt: string | null) => void;
  onClose: () => void;
}) {
  const [counted, setCounted] = useState(totals.expectedCash.toFixed(2).replace('.', ','));
  const value = parseBRL(counted);
  // Caixa esquecido de outro dia: permite informar quando ele realmente foi encerrado
  const openedDay = new Date(session.opened_at).toDateString();
  const forgotten = openedDay !== new Date().toDateString();
  const [closedLocal, setClosedLocal] = useState('');
  const closedAt = forgotten && closedLocal ? new Date(closedLocal).toISOString() : null;
  const closedInvalid = !!closedAt && (new Date(closedAt) < new Date(session.opened_at) || new Date(closedAt) > new Date());
  return (
    <Modal open onClose={onClose} title="Fechar caixa">
      <div className="space-y-4">
        <div className="rounded-xl bg-zinc-50 dark:bg-zinc-800/60 p-4 space-y-1.5 text-sm text-zinc-800 dark:text-zinc-200">
          <Line label="Fundo inicial" value={formatCurrency(session.opening_amount)} />
          <Line label="Vendas em dinheiro" value={formatCurrency(totals.cashSales)} />
          <Line label="Entradas" value={formatCurrency(totals.entries)} />
          <Line label="Retiradas" value={`-${formatCurrency(totals.withdrawals)}`} />
          <Line label="Despesas" value={`-${formatCurrency(totals.expenses)}`} />
          <div className="flex justify-between border-t border-zinc-200 dark:border-zinc-700 pt-2 font-bold text-zinc-900 dark:text-white">
            <span>Esperado em dinheiro</span><span>{formatCurrency(totals.expectedCash)}</span>
          </div>
        </div>
        <MoneyInput label="Valor contado em dinheiro *" value={counted} onChange={setCounted} />
        {forgotten && (
          <div className="space-y-1">
            <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300" htmlFor="cash-closed-at">Este caixa ficou aberto desde {formatDateTime(session.opened_at)}. Quando ele foi encerrado de fato?</label>
            <input id="cash-closed-at" type="datetime-local" value={closedLocal} onChange={(e) => setClosedLocal(e.target.value)} min={session.opened_at.slice(0, 16)}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-white" />
            <p className={`text-xs ${closedInvalid ? 'text-red-600' : 'text-zinc-500 dark:text-zinc-400'}`}>
              {closedInvalid ? 'Escolha um horário depois da abertura e que não seja no futuro.' : 'Opcional. Se ficar em branco, vale o horário de agora.'}
            </p>
          </div>
        )}
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Após o fechamento, as movimentações deste caixa ficam bloqueadas. Correções devem ser lançadas em um novo caixa.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Voltar</Button>
          <Button variant="danger" onClick={() => onConfirm(value, closedAt)} disabled={busy || isNaN(value) || value < 0 || closedInvalid}>
            {busy && <Loader2 size={16} className="animate-spin" />} Confirmar fechamento
          </Button>
        </div>
      </div>
    </Modal>
  );
}
