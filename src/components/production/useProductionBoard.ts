import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ToastState } from '../ui/Toast';
import { useNewItemAlert, useRepeatingAlert } from '../../lib/useAlerts';
import type { StageSector, StageStatus } from '../../lib/types';
import {
  ackProductionAlert, listStageBoard, setStageStatus, subscribeProduction, type ProductionAlert, type StageOrder,
} from '../../services/prepService';

/** Quadro de uma esteira: etapas, avisos de parada, andamento em tempo real e os sons. */
export function useProductionBoard(sector: StageSector) {
  const [stages, setStages] = useState<StageOrder[]>([]);
  const [alerts, setAlerts] = useState<ProductionAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<ToastState | null>(null);

  const load = useCallback(async () => {
    try {
      const board = await listStageBoard(sector);
      setStages(board.stages);
      setAlerts(board.alerts);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao carregar pedidos' });
    } finally {
      setLoading(false);
    }
  }, [sector]);

  useEffect(() => {
    setLoading(true);
    void load();
    return subscribeProduction(sector, () => { void load(); }, setLive);
  }, [sector, load]);

  const columns = useMemo(() => {
    const map: Record<StageStatus, StageOrder[]> = { pending: [], in_progress: [], done: [] };
    for (const s of stages) map[s.status].push(s);
    map.done.sort((a, b) => (b.finished_at ?? '').localeCompare(a.finished_at ?? ''));
    return map;
  }, [stages]);

  // Som próprio de cada esteira para pedido novo; alarme repetido enquanto houver aviso de parada sem confirmar
  useNewItemAlert(columns.pending.map((s) => s.id), !loading, sector === 'grill' ? 'new_grill' : 'new_kitchen');
  useRepeatingAlert(!loading && alerts.length > 0, 'cancel', 6000);

  const mark = (ids: string[], on: boolean) =>
    setBusy((b) => { const n = new Set(b); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });

  /** Muda a situação de uma ou várias etapas (otimista; volta atrás se falhar). */
  async function move(targets: StageOrder[], status: StageStatus) {
    const ids = targets.map((s) => s.id).filter((id) => !busy.has(id));
    if (ids.length === 0) return;
    mark(ids, true);
    const previous = stages;
    const now = new Date().toISOString();
    setStages((list) => list.map((s) => (ids.includes(s.id) ? { ...s, status, finished_at: status === 'done' ? now : null } : s)));
    try {
      for (const id of ids) await setStageStatus(id, sector, status);
      void load();
    } catch (err) {
      setStages(previous);
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao atualizar pedido' });
      void load();
    } finally {
      mark(ids, false);
    }
  }

  async function acknowledge(alert: ProductionAlert) {
    if (busy.has(alert.id)) return;
    mark([alert.id], true);
    try {
      await ackProductionAlert(alert.id, sector);
      setAlerts((list) => list.filter((a) => a.id !== alert.id));
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Erro ao confirmar' });
    } finally {
      mark([alert.id], false);
    }
  }

  return { stages, alerts, columns, loading, live, busy, toast, setToast, load, move, acknowledge };
}
