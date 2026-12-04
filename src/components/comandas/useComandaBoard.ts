import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import type { Comanda, Product, TableWithState } from '../../lib/types';
import { listBoard } from '../../services/comandaService';
import { listProducts } from '../../services/productService';

/**
 * Mesas, vendas sem mesa e produtos, atualizados em tempo real.
 * `onQrOrder` avisa quando o cliente faz um pedido pelo QR Code; `onError` mostra falhas de carregamento.
 */
export function useComandaBoard(onQrOrder: (message: string) => void, onError: (message: string) => void) {
  const [tables, setTables] = useState<TableWithState[]>([]);
  const [others, setOthers] = useState<Comanda[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const [board, ps] = await Promise.all([listBoard(), listProducts(false)]);
      setTables(board.tables);
      setOthers(board.others);
      setProducts(ps.filter((p) => p.active));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao carregar dados');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  // O tempo real chama sempre a versão mais recente de reload
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  const qrRef = useRef(onQrOrder);
  qrRef.current = onQrOrder;

  useEffect(() => {
    void reloadRef.current();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => void reloadRef.current(), 400); };
    const channel = supabase
      .channel('comandas-board')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'comanda_items' }, (payload) => {
        const row = payload.new as { origin?: string; product_name: string; quantity: number };
        if (row.origin === 'qr') qrRef.current(`Novo pedido pelo QR Code: ${row.quantity}× ${row.product_name}`);
        refresh();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'comanda_items' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'comandas' }, refresh)
      .subscribe();
    return () => { if (timer) clearTimeout(timer); void supabase.removeChannel(channel); };
  }, []);

  const allOpen = useMemo(
    () => [...tables.map((t) => t.comanda).filter((c): c is Comanda => !!c), ...others],
    [tables, others],
  );

  return { tables, others, products, loading, reload, allOpen };
}

export type ComandaBoard = ReturnType<typeof useComandaBoard>;
