import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ToastState } from '../ui/Toast';
import type { Product, StockMovementType } from '../../lib/types';
import { listProducts, listStockMovements } from '../../services/productService';

export interface StockMovementRow {
  id: string;
  product_id: string;
  type: StockMovementType;
  quantity: number;
  description: string | null;
  created_at: string;
}

/** Produtos com estoque controlado e o histórico de movimentações. */
export function useStock() {
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<StockMovementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);

  const reload = useCallback(async () => {
    try {
      const [ps, ms] = await Promise.all([listProducts(true), listStockMovements()]);
      setProducts(ps.filter((p) => !p.deleted_at && p.track_stock));
      setMovements(ms as StockMovementRow[]);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao carregar estoque' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const lowStock = useMemo(() => products.filter((p) => p.current_stock <= p.min_stock), [products]);

  return { products, movements, lowStock, loading, toast, setToast, reload };
}
