import { ArrowLeftRight, Ban, CheckCircle2, Clock, Combine, Loader2, Pencil, Send } from 'lucide-react';
import { Button } from '../ui/Button';
import { formatCurrency } from '../../lib/format';

/** Rodapé da comanda: ações secundárias (trocar, juntar, cancelar) e a ação principal do momento. */
export function DetailActions({ isOpen, onTable, hasItems, draftCount, draftTotal, total, sending, onMove, onMerge, onCancel, onSend, onAwaiting, onReopen, onPay }: {
  isOpen: boolean;
  /** Comanda de mesa (trocar mesa) ou de venda sem mesa (levar para mesa). */
  onTable: boolean;
  hasItems: boolean;
  draftCount: number;
  draftTotal: number;
  total: number;
  sending: boolean;
  onMove: () => void;
  onMerge: () => void;
  onCancel: () => void;
  onSend: () => void;
  onAwaiting: () => void;
  onReopen: () => void;
  onPay: () => void;
}) {
  return (
    <div className="space-y-3 border-t border-zinc-200 dark:border-zinc-800 -mx-4 px-4 sm:-mx-5 sm:px-5 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={onMove}><ArrowLeftRight size={15} /> {onTable ? 'Trocar mesa' : 'Levar p/ mesa'}</Button>
        <Button size="sm" variant="outline" onClick={onMerge}><Combine size={15} /> Juntar</Button>
        <Button size="sm" variant="danger-ghost" className="ml-auto" onClick={onCancel}><Ban size={15} /> Cancelar comanda</Button>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:[&>button]:flex-1">
        {draftCount > 0 ? (
          <Button size="lg" onClick={onSend} disabled={sending}>
            {sending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
            Enviar pedido ({draftCount} {draftCount === 1 ? 'item' : 'itens'}) · {formatCurrency(draftTotal)}
          </Button>
        ) : isOpen ? (
          <Button variant="secondary" size="lg" onClick={onAwaiting} disabled={!hasItems}><Clock size={18} /> Pedir a conta</Button>
        ) : (
          <Button variant="secondary" size="lg" onClick={onReopen}><Pencil size={18} /> Voltar para edição</Button>
        )}
        {draftCount === 0 && (
          <Button variant="success" size="lg" onClick={onPay} disabled={!hasItems}><CheckCircle2 size={18} /> Fechar conta · {formatCurrency(total)}</Button>
        )}
      </div>
    </div>
  );
}
