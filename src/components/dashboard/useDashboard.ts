import { useCallback, useEffect, useState } from 'react';
import { getOpenSession } from '../../services/cashService';
import { getDashboardSummary, listLowStock, subscribeDashboard, type DashboardSummary, type LowStockProduct } from '../../services/dashboardService';
import type { CashSession } from '../../lib/types';

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Dados do painel inicial, atualizados em tempo real. */
export function useDashboard() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [lowStock, setLowStock] = useState<LowStockProduct[]>([]);
  const [session, setSession] = useState<CashSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, low, open] = await Promise.all([getDashboardSummary(startOfToday()), listLowStock(), getOpenSession()]);
      setSummary(s);
      setLowStock(low);
      setSession(open);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return subscribeDashboard(() => void load());
  }, [load]);

  return { summary, lowStock, session, loading, error };
}