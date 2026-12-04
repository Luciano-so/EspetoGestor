import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { useAuth } from '../../context/AuthContext';
import type { Product } from '../../lib/types';
import { registerStockMovement } from '../../services/productService';

/** Registra uma entrada ou saída manual de estoque. */
export function StockMovementModal({ type, product, onDone, onError, onClose }: {
  type: 'in' | 'out';
  product: Product;
  onDone: () => void;
  onError: (message: string) => void;
  onClose: () => void;
}) {
  const { user, isAdmin } = useAuth();
  const [qty, setQty] = useState('');
  const [description, setDescription] = useState(type === 'in' ? 'Entrada de mercadoria' : 'Saída manual');
  const [busy, setBusy] = useState(false);
  const value = parseFloat(qty.replace(',', '.'));

  async function submit() {
    if (!user) return;
    if (isNaN(value) || value <= 0) return onError('Informe uma quantidade válida');
    setBusy(true);
    try {
      await registerStockMovement({
        product, type, quantity: value, userId: user.id, allowNegative: isAdmin,
        description: description.trim() || (type === 'in' ? 'Entrada de estoque' : 'Saída manual de estoque'),
      });
      onDone();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao registrar');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={type === 'in' ? 'Registrar entrada' : 'Registrar saída'}>
      <div className="space-y-4">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Produto: <strong className="text-zinc-900 dark:text-white">{product.name}</strong> — atual: {product.current_stock} {product.unit}
        </p>
        <Input label={`Quantidade (${product.unit}) *`} value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d,.]/g, ''))} inputMode="decimal" autoFocus />
        <Input label="Descrição" value={description} onChange={(e) => setDescription(e.target.value)} />
        {!isAdmin && <p className="text-xs text-amber-700 dark:text-amber-400">A saída não pode deixar o estoque negativo sem autorização de administrador.</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => void submit()} disabled={busy || isNaN(value) || value <= 0}>
            {busy && <Loader2 size={16} className="animate-spin" />} Registrar
          </Button>
        </div>
      </div>
    </Modal>
  );
}
