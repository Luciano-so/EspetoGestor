import { useEffect, useMemo, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, History, Loader2, AlertTriangle } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Toast, type ToastState } from '../components/ui/Toast';
import { formatCurrency, formatDateTime } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { listProducts, registerStockMovement, listStockMovements } from '../services/productService';
import type { Product, StockMovementType } from '../lib/types';

export function StockPage() {
  const { user, isAdmin } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<{ id: string; product_id: string; type: StockMovementType; quantity: number; description: string | null; created_at: string }[]>([]);
  const [tab, setTab] = useState<'stock' | 'history'>('stock');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [search, setSearch] = useState('');

  const [movModal, setMovModal] = useState<null | 'in' | 'out'>(null);
  const [movProduct, setMovProduct] = useState<Product | null>(null);
  const [movQty, setMovQty] = useState('');
  const [movDesc, setMovDesc] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [ps, ms] = await Promise.all([listProducts(true), listStockMovements()]);
      setProducts(ps.filter((p) => !p.deleted_at && p.track_stock));
      setMovements(ms);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao carregar estoque' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const tracked = useMemo(() => products, [products]);
  const lowStock = tracked.filter((p) => p.current_stock <= p.min_stock);
  const visible = tracked.filter((p) => !search.trim() || p.name.toLowerCase().includes(search.trim().toLowerCase()));

  function openMovement(type: 'in' | 'out', product: Product) {
    setMovModal(type);
    setMovProduct(product);
    setMovQty('');
    setMovDesc(type === 'in' ? 'Entrada de mercadoria' : 'Saída manual');
  }

  async function handleMovement() {
    if (!movProduct || !movModal || !user) return;
    const qty = parseFloat(movQty.replace(',', '.'));
    if (isNaN(qty) || qty <= 0) return setToast({ type: 'error', message: 'Informe uma quantidade válida' });
    setBusy(true);
    try {
      await registerStockMovement({
        product: movProduct, type: movModal, quantity: qty,
        description: movDesc.trim() || (movModal === 'in' ? 'Entrada de estoque' : 'Saída manual de estoque'),
        userId: user.id,
        allowNegative: isAdmin,
      });
      setMovModal(null);
      await load();
      setToast({ type: 'success', message: 'Movimentação registrada' });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao registrar' });
    } finally {
      setBusy(false);
    }
  }

  const typeLabel: Record<StockMovementType, string> = {
    in: 'Entrada', out: 'Saída', sale: 'Venda', adjustment: 'Ajuste',
  };

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
        <div className="flex gap-2 border-b border-zinc-200 dark:border-zinc-800 flex-1">
          {([
            ['stock', 'Estoque atual'],
            ['history', 'Histórico'],
          ] as ['stock' | 'history', string][]).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors
                ${tab === key ? 'border-orange-600 text-orange-600' : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === 'stock' && (
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar produto…"
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2.5 text-sm text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-zinc-500">
          <Loader2 className="animate-spin mr-2" size={20} /> Carregando…
        </div>
      ) : tab === 'stock' ? (
        <div className="space-y-4">
          {lowStock.length > 0 && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/30 p-4 flex items-start gap-3">
              <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-amber-800 dark:text-amber-300 text-sm">{lowStock.length} produto(s) abaixo do estoque mínimo</p>
                <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">{lowStock.map((p) => p.name).join(', ')}</p>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-left text-zinc-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Produto</th>
                    <th className="px-4 py-3 font-medium">Estoque atual</th>
                    <th className="px-4 py-3 font-medium hidden sm:table-cell">Mínimo</th>
                    <th className="px-4 py-3 font-medium text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
                  {visible.map((p) => {
                    const low = p.current_stock <= p.min_stock;
                    return (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-medium">
                          {p.name} {low && <span className="text-amber-600">⚠</span>}
                        </td>
                        <td className={`px-4 py-3 ${low ? 'text-amber-600 font-semibold' : ''}`}>
                          {p.current_stock} {p.unit}
                        </td>
                        <td className="px-4 py-3 hidden sm:table-cell text-zinc-500">{p.min_stock} {p.unit}</td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1.5">
                            <Button size="sm" variant="secondary" onClick={() => openMovement('in', p)}>
                              <ArrowDownCircle size={14} /> Entrada
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => openMovement('out', p)}>
                              <ArrowUpCircle size={14} /> Saída
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {visible.length === 0 && (
                    <tr><td colSpan={4} className="text-center text-zinc-500 py-10">Nenhum produto com controle de estoque.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
          {movements.length === 0 ? (
            <p className="text-sm text-zinc-500 text-center py-14">Nenhuma movimentação registrada.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-left text-zinc-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Data/Hora</th>
                    <th className="px-4 py-3 font-medium">Produto</th>
                    <th className="px-4 py-3 font-medium">Tipo</th>
                    <th className="px-4 py-3 font-medium">Qtd.</th>
                    <th className="px-4 py-3 font-medium hidden md:table-cell">Descrição</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-2.5 whitespace-nowrap text-zinc-500">{formatDateTime(m.created_at)}</td>
                      <td className="px-4 py-2.5">{products.find((p) => p.id === m.product_id)?.name ?? '—'}</td>
                      <td className="px-4 py-2.5">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          m.type === 'in' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400' : 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400'}`}>
                          {typeLabel[m.type]}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">{m.quantity}</td>
                      <td className="px-4 py-2.5 hidden md:table-cell text-zinc-500">{m.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Modal open={!!movModal} onClose={() => setMovModal(null)} title={movModal === 'in' ? 'Registrar entrada' : 'Registrar saída'}>
        <div className="space-y-4">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Produto: <strong className="text-zinc-900 dark:text-white">{movProduct?.name}</strong> — atual: {movProduct?.current_stock} {movProduct?.unit}
          </p>
          <Input label={`Quantidade (${movProduct?.unit ?? 'un'}) *`} value={movQty} onChange={(e) => setMovQty(e.target.value)} type="number" min="0" step="any" />
          <Input label="Descrição" value={movDesc} onChange={(e) => setMovDesc(e.target.value)} />
          {!isAdmin && (
            <p className="text-xs text-amber-600">
              A saída não pode deixar o estoque negativo sem autorização de administrador.
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMovModal(null)}>Cancelar</Button>
            <Button onClick={handleMovement} disabled={busy}>
              {busy && <Loader2 size={16} className="animate-spin" />} Registrar
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
