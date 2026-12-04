import { useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { LowStockAlert, MovementHistoryTable, StockTable } from '../components/stock/StockTables';
import { StockMovementModal } from '../components/stock/StockMovementModal';
import { useStock } from '../components/stock/useStock';
import { Tabs } from '../components/ui/Tabs';
import { Toast } from '../components/ui/Toast';
import type { Product } from '../lib/types';

/** Estoque: saldo dos produtos controlados, entradas/saídas e histórico. */
export function StockPage() {
  const { products, movements, lowStock, loading, toast, setToast, reload } = useStock();
  const [tab, setTab] = useState<'stock' | 'history'>('stock');
  const [search, setSearch] = useState('');
  const [move, setMove] = useState<{ type: 'in' | 'out'; product: Product } | null>(null);

  const q = search.trim().toLowerCase();
  const visible = products.filter((p) => !q || p.name.toLowerCase().includes(q));

  return (
    <div className="space-y-4">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
        <div className="flex-1">
          <Tabs label="Estoque" value={tab} onChange={setTab} tabs={[{ key: 'stock', label: 'Estoque atual' }, { key: 'history', label: 'Histórico' }]} />
        </div>
        {tab === 'stock' && (
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar produto…" aria-label="Buscar produto"
              className="h-10 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 pl-9 pr-3 text-sm text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-orange-500" />
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-zinc-500 dark:text-zinc-400"><Loader2 className="animate-spin mr-2" size={20} /> Carregando…</div>
      ) : tab === 'stock' ? (
        <div className="space-y-4">
          <LowStockAlert products={lowStock} />
          <StockTable products={visible} resetKey={q} onMove={(type, product) => setMove({ type, product })} />
        </div>
      ) : (
        <div>
          <MovementHistoryTable movements={movements} products={products} />
        </div>
      )}

      {move && (
        <StockMovementModal type={move.type} product={move.product} onClose={() => setMove(null)} onError={(m) => setToast({ type: 'error', message: m })}
          onDone={() => { setMove(null); setToast({ type: 'success', message: 'Movimentação registrada' }); void reload(); }} />
      )}
    </div>
  );
}
