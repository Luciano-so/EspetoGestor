import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ToastState } from '../ui/Toast';
import { computeSessionTotals, getOpenSession, listMovements, listSessions } from '../../services/cashService';
import type { CashMovement, CashSession } from '../../lib/types';

/** Dados do caixa: sessão aberta, movimentações, histórico e totais calculados. */
export function useCash() {
  const [session, setSession] = useState<CashSession | null>(null);
  const [sessions, setSessions] = useState<CashSession[]>([]);
  const [movements, setMovements] = useState<CashMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);

  const reload = useCallback(async () => {
    try {
      const [open, all] = await Promise.all([getOpenSession(), listSessions()]);
      setSession(open);
      setSessions(all);
      setMovements(open ? await listMovements(open.id) : []);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao carregar caixa' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const totals = useMemo(() => (session ? computeSessionTotals(session, movements) : null), [session, movements]);

  return { session, sessions, movements, totals, loading, toast, setToast, reload };
}

export type CashData = ReturnType<typeof useCash>;