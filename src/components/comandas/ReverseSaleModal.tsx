import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { Textarea } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { formatCurrency } from '../../lib/format';
import { reverseSale } from '../../services/comandaService';

/** Estorno de uma venda já fechada (administrador). A comanda volta para "aguardando pagamento". */
export function ReverseSaleModal({ comandaId, label, total, onDone, onClose }: {
  comandaId: string;
  label: string;
  total: number;
  onDone: () => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try { await reverseSale(comandaId, reason.trim()); onDone(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Erro ao estornar'); }
    finally { setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} title={`Estornar venda — ${label}`}>
      <div className="space-y-4">
        <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200 px-3 py-2.5 text-sm space-y-1">
          <p>Será devolvido <b>{formatCurrency(total)}</b> do caixa aberto, o estoque dos produtos volta e os selos de fidelidade desta compra são desfeitos.</p>
          <p>A comanda volta para <b>aguardando pagamento</b>, para você fechar de novo com o pagamento correto.</p>
        </div>
        <Textarea label="Motivo do estorno *" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Ex.: forma de pagamento lançada errada" autoFocus />
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Voltar</Button>
          <Button variant="danger" disabled={busy || !reason.trim()} onClick={() => void confirm()}>
            {busy && <Loader2 size={16} className="animate-spin" />} Confirmar estorno
          </Button>
        </div>
      </div>
    </Modal>
  );
}
