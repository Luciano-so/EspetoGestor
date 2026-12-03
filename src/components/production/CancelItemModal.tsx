import { useEffect, useState } from 'react';
import { Ban, Loader2, Minus, Plus } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { cancelItemUnits, type CancelSector } from '../../services/prepService';

export const CANCEL_REASONS = [
  'Produto sem estoque',
  'Ingrediente indisponível',
  'Produto indisponível',
  'Erro no lançamento',
  'Solicitação do cliente',
] as const;

export interface CancelTarget {
  id: string;
  label: string;          // "Mesa 3"
  productName: string;
  /** Quantidade que ainda pode ser cancelada (ativa e não entregue). */
  max: number;
}

/** Cancelar item (todo ou parte): quantidade + motivo predefinido ou outro. */
export function CancelItemModal({ target, sector, onClose, onDone }: {
  target: CancelTarget | null;
  sector: CancelSector;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [qty, setQty] = useState(1);
  const [reason, setReason] = useState<string>('');
  const [other, setOther] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (target) { setQty(target.max === 1 ? 1 : 1); setReason(''); setOther(''); setError(null); }
  }, [target]);

  if (!target) return null;
  const finalReason = reason === 'Outro' ? other.trim() : reason;
  const integer = Number.isInteger(target.max);
  const step = integer ? 1 : 0.5;

  async function confirm() {
    if (!target) return;
    setSaving(true);
    setError(null);
    try {
      await cancelItemUnits(target.id, qty, finalReason, sector);
      onDone(qty >= target.max
        ? `${target.productName} cancelado (${target.label})`
        : `${qty} de ${target.max} cancelado(s): ${target.productName} — restam ${+(target.max - qty).toFixed(3)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao cancelar');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={() => !saving && onClose()} title="Cancelar item">
      <div className="space-y-4">
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          <b className="text-zinc-900 dark:text-white">{target.label}</b> · {target.productName}
        </p>

        <div>
          <p className="mb-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">Quantas unidades cancelar?</p>
          <div className="flex items-center gap-3">
            <div className="flex items-center rounded-xl border-2 border-zinc-200 dark:border-zinc-700">
              <button type="button" onClick={() => setQty((q) => Math.max(step, +(q - step).toFixed(3)))} disabled={qty <= step}
                className="p-3 text-zinc-600 dark:text-zinc-300 disabled:opacity-30" aria-label="Menos"><Minus size={18} /></button>
              <span className="w-12 text-center text-xl font-bold tabular-nums text-zinc-900 dark:text-white">{qty}</span>
              <button type="button" onClick={() => setQty((q) => Math.min(target.max, +(q + step).toFixed(3)))} disabled={qty >= target.max}
                className="p-3 text-zinc-600 dark:text-zinc-300 disabled:opacity-30" aria-label="Mais"><Plus size={18} /></button>
            </div>
            <div className="text-sm text-zinc-500 leading-tight">
              de {target.max}
              <span className="block font-semibold text-zinc-800 dark:text-zinc-200">
                {qty >= target.max ? 'cancela o item todo' : `continuam ${+(target.max - qty).toFixed(3)}`}
              </span>
            </div>
            {target.max > 1 && qty < target.max && (
              <button type="button" onClick={() => setQty(target.max)} className="ml-auto text-xs font-semibold text-red-600 hover:underline">Todos</button>
            )}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">Motivo</p>
          <div className="grid grid-cols-2 gap-2">
            {[...CANCEL_REASONS, 'Outro'].map((r) => (
              <button key={r} type="button" onClick={() => setReason(r)}
                className={`rounded-xl border-2 px-3 py-2 text-left text-sm font-medium transition-colors ${reason === r ? 'border-red-500 bg-red-500/10 text-red-700 dark:text-red-300' : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-red-300'}`}>
                {r}
              </button>
            ))}
          </div>
          {reason === 'Outro' && (
            <input autoFocus value={other} onChange={(e) => setOther(e.target.value)} maxLength={120} placeholder="Descreva o motivo"
              className="mt-2 w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500" />
          )}
        </div>

        {error && <p className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Voltar</Button>
          <Button variant="danger" onClick={confirm} disabled={saving || !finalReason}>
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Ban size={16} />}
            Cancelar {qty} {qty === 1 ? 'unidade' : 'unidades'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
