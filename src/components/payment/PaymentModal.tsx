import { useState } from 'react';
import { CheckCircle2, Loader2, Printer } from 'lucide-react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { formatCurrency } from '../../lib/format';
import { printReceipt } from '../../lib/print';
import type { Comanda, ComandaItem, SalePayment } from '../../lib/types';
import { closeComanda, comandaLabel, type Bill } from '../../services/comandaService';
import { PaymentRowsList } from './PaymentRowsList';
import { SplitBillCard } from './SplitBillCard';
import { splitShares } from './splitShares';

const cents = (n: number) => Number(n.toFixed(2));

/** Fechar a conta: total, divisão entre pessoas, pagamentos em várias formas, troco e recibo. */
export function PaymentModal({ comanda, items, bill, onPaid, onError, onClose }: {
  comanda: Comanda;
  items: ComandaItem[];
  bill: Bill;
  onPaid: (message: string) => void;
  onError: (message: string) => void;
  onClose: () => void;
}) {
  const { user, isAdmin } = useAuth();
  const { settings, activePaymentMethods: methods } = useSettings();
  const defaultMethod = methods.some((m) => m.code === settings.payment.default) ? settings.payment.default : methods[0]?.code ?? 'cash';
  const total = bill.total;

  const [payments, setPayments] = useState<SalePayment[]>([{ method: defaultMethod, amount: cents(total) }]);
  const [people, setPeople] = useState(1);
  const [closing, setClosing] = useState(false);
  const [printAfter, setPrintAfter] = useState(false);

  const paid = payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
  const remaining = Math.max(0, cents(total) - cents(paid));
  const overpaid = cents(paid) - cents(total);
  const progress = total > 0 ? Math.min(100, (paid / total) * 100) : 0;
  const update = (index: number, patch: Partial<SalePayment>) => setPayments((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));

  function applySplit() {
    const method = methods.some((m) => m.code === 'pix') ? 'pix' : defaultMethod;
    setPayments(splitShares(total, people).map((amount) => ({ method, amount })));
  }

  async function confirm() {
    if (!user) return;
    const valid = payments.filter((p) => Number(p.amount) > 0);
    if (valid.length === 0) return onError('Informe ao menos um pagamento');
    if (cents(paid) < cents(total)) return onError('O valor pago não cobre o total da comanda');
    setClosing(true);
    try {
      const receipt = {
        establishment: settings.establishment_name, label: comandaLabel(comanda), customer: comanda.customer_name,
        items: items.filter((i) => i.prep_status !== 'draft'), bill, payments: valid, change: Math.max(0, paid - total),
      };
      await closeComanda({ comandaId: comanda.id, payments: valid, userId: user.id, userRole: user.role, allowNegativeStock: isAdmin });
      if (printAfter) printReceipt(receipt);
      onPaid(`Venda registrada — ${formatCurrency(total)}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao fechar comanda');
    } finally {
      setClosing(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Fechar conta e receber" size="xl">
      <div className="flex flex-col gap-5">
        <div className="grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-5">
          <div className="space-y-4">
            <div className="rounded-2xl bg-gradient-to-br from-orange-500 to-orange-700 text-white p-5 shadow-lg shadow-orange-900/20">
              <p className="text-xs uppercase tracking-wider text-orange-100">Total da comanda</p>
              <p className="text-4xl font-bold mt-1">{formatCurrency(total)}</p>
              <p className="text-xs text-orange-100 mt-1">
                Itens {formatCurrency(bill.subtotal)}
                {bill.serviceFeeEnabled && <> · serviço {formatCurrency(bill.serviceFee)}</>}
                {bill.deliveryFee > 0 && <> · entrega {formatCurrency(bill.deliveryFee)}</>}
                {bill.discount > 0 && <> · desconto −{formatCurrency(bill.discount)}</>}
              </p>
            </div>
            <SplitBillCard total={total} people={people} onPeople={(n) => setPeople(Math.max(1, Math.min(50, n)))} onApply={applySplit} />
          </div>

          <PaymentRowsList payments={payments} methods={methods} onChange={update}
            onRemove={(i) => setPayments((prev) => prev.filter((_, idx) => idx !== i))}
            onAdd={() => setPayments((prev) => [...prev, { method: methods.some((m) => m.code === 'pix') ? 'pix' : defaultMethod, amount: cents(remaining) }])}
            onSetAll={(code) => setPayments((prev) => prev.map((p) => ({ ...p, method: code })))} />
        </div>

        <div className="border-t border-zinc-200 dark:border-zinc-800 -mx-4 px-4 sm:-mx-5 sm:px-5 pt-4 space-y-3">
          <div>
            <div className="flex items-center justify-between text-sm mb-1.5">
              <span className="text-zinc-500 dark:text-zinc-400">Recebido <span className="font-semibold text-zinc-900 dark:text-white">{formatCurrency(paid)}</span> de {formatCurrency(total)}</span>
              <span className={`font-semibold ${remaining > 0 ? 'text-amber-600' : overpaid > 0 ? 'text-sky-600' : 'text-emerald-600'}`}>
                {remaining > 0 ? `Falta ${formatCurrency(remaining)}` : overpaid > 0 ? `Troco ${formatCurrency(overpaid)}` : 'Conta fechada ✓'}
              </span>
            </div>
            <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100} aria-label="Valor recebido">
              <div className={`h-full transition-all ${remaining > 0 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${progress}%` }} />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <label className="mr-auto flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300 select-none">
              <input type="checkbox" checked={printAfter} onChange={(e) => setPrintAfter(e.target.checked)} className="rounded border-zinc-300 text-orange-600 focus:ring-orange-500" />
              <Printer size={14} /> Imprimir recibo
            </label>
            <Button variant="outline" onClick={onClose}>Voltar</Button>
            <Button variant="success" onClick={() => void confirm()} disabled={closing || remaining > 0}>
              {closing ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} Confirmar pagamento
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
