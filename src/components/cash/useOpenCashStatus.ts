import { useEffect, useState } from 'react';
import { getOpenSession } from '../../services/cashService';
import type { CashSession } from '../../lib/types';

/** Horas depois das quais um caixa aberto passa a ser considerado "esquecido". */
export const STALE_CASH_HOURS = 14;

const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** Caixa aberto no momento, atualizado a cada 5 minutos e quando a aba volta ao foco. `stale` = aberto em outro dia ou há muitas horas. */
export function useOpenCashStatus(enabled: boolean) {
  const [session, setSession] = useState<CashSession | null>(null);

  useEffect(() => {
    if (!enabled) { setSession(null); return; }
    let alive = true;
    const load = () => { getOpenSession().then((s) => { if (alive) setSession(s); }).catch(() => undefined); };
    load();
    const id = window.setInterval(load, 5 * 60_000);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; window.clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [enabled]);

  const opened = session ? new Date(session.opened_at) : null;
  const stale = !!opened && (!isSameDay(opened, new Date()) || Date.now() - opened.getTime() > STALE_CASH_HOURS * 3_600_000);
  return { session, stale };
}
