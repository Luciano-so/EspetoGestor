import { useEffect, useState } from 'react';
import { AlertTriangle, ChefHat, Flame, Layers, Loader2, Maximize, Minimize, Monitor, Timer, WifiOff } from 'lucide-react';
import { CancelItemModal, type CancelTarget } from '../components/production/CancelItemModal';
import { ProductionAlerts } from '../components/production/ProductionAlerts';
import { StageCard } from '../components/production/StageCard';
import { groupStages, SpecialItemsLabel, StageGroupCard } from '../components/production/GroupedStages';
import { useProductionBoard } from '../components/production/useProductionBoard';
import { useScreenControls } from '../components/production/useScreenControls';
import { useNow, minutesSince, waitTone, LiveBadge, stageTimer } from '../components/production/shared';
import { Button } from '../components/ui/Button';
import { SoundToggle } from '../components/ui/SoundToggle';
import { Toast } from '../components/ui/Toast';
import { STAGE_SECTOR_LABELS, type StageSector, type StageStatus } from '../lib/types';
import type { StageOrder } from '../services/prepService';

const STATUSES: StageStatus[] = ['pending', 'in_progress', 'done'];
const COLUMN_TITLES: Record<StageSector, Record<StageStatus, string>> = {
  grill: { pending: 'Aguardando preparo', in_progress: 'Em preparo', done: 'Finalizados' },
  kitchen: { pending: 'Aguardando', in_progress: 'Em preparo', done: 'Prontos' },
};
const COLUMN_ACCENT: Record<StageStatus, string> = {
  pending: 'border-t-amber-500', in_progress: 'border-t-sky-500', done: 'border-t-emerald-500',
};
const RECENT_MS = 30 * 60 * 1000;

function useStoredFlag(key: string, initial: boolean) {
  const [value, setValue] = useState(() => { try { const v = localStorage.getItem(key); return v === null ? initial : v === '1'; } catch { return initial; } });
  const set = (on: boolean) => { setValue(on); try { localStorage.setItem(key, on ? '1' : '0'); } catch { /* ignora */ } };
  return [value, set] as const;
}

/** Painel de produção de um setor (Churrasqueira ou Cozinha). Cada setor só altera a própria etapa. */
export function ProductionPanelPage({ sector }: { sector: StageSector }) {
  const board = useProductionBoard(sector);
  const { columns, loading, live, busy, toast, setToast, move, load } = board;
  const now = useNow(1000);
  const screen = useScreenControls();
  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null);
  const [tab, setTab] = useState<StageStatus>('pending');
  const [grouped, setGrouped] = useStoredFlag(`espeto.group.${sector}`, sector === 'grill');
  const [showAllDone, setShowAllDone] = useState(false);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (loading || live) { setOffline(false); return; }
    const t = setTimeout(() => setOffline(true), 6000);
    return () => clearTimeout(t);
  }, [loading, live]);

  const SectorIcon = sector === 'grill' ? Flame : ChefHat;
  const isLate = (s: StageOrder) => {
    const t = stageTimer(s, now);
    return t.tone === 'late' || (t.tone === 'none' && waitTone(minutesSince(s.comanda_items.created_at, now)).late);
  };
  const lateCount = [...columns.pending, ...columns.in_progress].filter(isLate).length;
  const doneTimes = columns.done.map((s) => stageTimer(s, now)).filter((t) => t.started);
  const avgMin = doneTimes.length ? Math.round(doneTimes.reduce((a, t) => a + t.elapsedSec, 0) / doneTimes.length / 60) : null;

  const visible = (status: StageStatus) => status !== 'done' || showAllDone
    ? columns[status]
    : columns.done.filter((s) => now - new Date(s.finished_at ?? 0).getTime() <= RECENT_MS);

  const askCancel = (st: StageOrder) => setCancelTarget({
    id: st.comanda_items.id,
    label: st.comanda_items.comandas?.label ?? `Mesa ${st.comanda_items.comandas?.dining_tables?.number ?? '?'}`,
    productName: st.comanda_items.product_name,
    max: Number(st.comanda_items.quantity) - Number(st.comanda_items.delivered_quantity ?? 0),
  });

  const card = (s: StageOrder) => (
    <StageCard key={s.id} stage={s} sector={sector} now={now} busy={busy.has(s.id)} onMove={(st, status) => void move([st], status)} onCancel={askCancel} />
  );

  function renderList(status: StageStatus) {
    const list = visible(status);
    if (list.length === 0) return <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">Nenhum pedido</p>;
    if (status === 'pending' && grouped) {
      const { groups, singles } = groupStages(list);
      return (
        <>
          {groups.map((g) => <StageGroupCard key={g.key} group={g} now={now} busy={busy} onMove={(t, st) => void move(t, st)} />)}
          <SpecialItemsLabel count={singles.length} />
          {singles.map(card)}
        </>
      );
    }
    return list.map(card);
  }

  return (
    <div className="space-y-3">
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}

      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-zinc-900 dark:text-white">
          <SectorIcon size={20} className="text-orange-500" /> {STAGE_SECTOR_LABELS[sector]}
        </h2>
        <LiveBadge live={live} />
        {avgMin !== null && (
          <span className="flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400" title="Média do tempo de preparo das etapas finalizadas">
            <Timer size={13} /> média {avgMin} min
          </span>
        )}
        {lateCount > 0 && (
          <span className="flex items-center gap-1.5 rounded-full bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400 px-3 py-1 text-xs font-bold">
            <AlertTriangle size={14} /> {lateCount} atrasado{lateCount > 1 ? 's' : ''}
          </span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant={grouped ? 'primary' : 'outline'} size="sm" pressed={grouped} onClick={() => setGrouped(!grouped)} title="Juntar itens iguais na fila">
            <Layers size={14} /> Agrupar por produto
          </Button>
          {screen.supportsFullscreen && (
            <Button variant="outline" size="sm" onClick={screen.toggleFullscreen}>
              {screen.fullscreen ? <Minimize size={14} /> : <Maximize size={14} />} Tela cheia
            </Button>
          )}
          {screen.supportsWakeLock && (
            <Button variant={screen.keepAwake ? 'primary' : 'outline'} size="sm" pressed={screen.keepAwake} onClick={() => screen.setKeepAwake(!screen.keepAwake)} title="Impede a tela de apagar">
              <Monitor size={14} /> Manter ligada
            </Button>
          )}
          <SoundToggle testKind={sector === 'grill' ? 'new_grill' : 'new_kitchen'} />
        </div>
      </div>

      {offline && (
        <div role="alert" className="flex items-center gap-2 rounded-xl bg-red-600 px-3 py-2 text-sm font-bold text-white">
          <WifiOff size={16} /> Sem conexão: os pedidos novos podem não aparecer.
          <Button variant="outline" size="sm" className="ml-auto" onClick={() => void load()}>Recarregar</Button>
        </div>
      )}

      <ProductionAlerts alerts={board.alerts} busy={busy} onAck={(a) => void board.acknowledge(a)} />

      {loading ? (
        <div className="flex items-center justify-center py-24 text-zinc-500">
          <Loader2 className="animate-spin mr-2" size={20} /> Carregando pedidos…
        </div>
      ) : (
        <>
          <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 p-1 lg:hidden">
            {STATUSES.map((status) => (
              <button key={status} type="button" role="tab" aria-selected={tab === status} onClick={() => setTab(status)}
                className={`rounded-lg px-2 py-2.5 text-sm font-semibold ${tab === status ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow' : 'text-zinc-600 dark:text-zinc-300'}`}>
                {COLUMN_TITLES[sector][status]} <span className="tabular-nums">({visible(status).length})</span>
              </button>
            ))}
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            {STATUSES.map((status) => (
              <section key={status}
                className={`${tab === status ? 'flex' : 'hidden'} lg:flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 border-t-4 ${COLUMN_ACCENT[status]} bg-zinc-50 dark:bg-zinc-900/60 min-h-[8rem]`}>
                <header className="flex items-center justify-between gap-2 px-3 py-2">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white">{COLUMN_TITLES[sector][status]}</h3>
                  {status === 'done' && (
                    <button type="button" onClick={() => setShowAllDone(!showAllDone)} className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline">
                      {showAllDone ? 'Só últimos 30 min' : 'Ver todos'}
                    </button>
                  )}
                  <span className="rounded-full bg-zinc-200 dark:bg-zinc-800 px-2 py-0.5 text-xs font-bold tabular-nums text-zinc-700 dark:text-zinc-200">{visible(status).length}</span>
                </header>
                <div className="flex-1 space-y-1.5 px-2 pb-2 lg:max-h-[calc(100vh-12rem)] lg:overflow-y-auto thin-scroll">{renderList(status)}</div>
              </section>
            ))}
          </div>
        </>
      )}

      <CancelItemModal target={cancelTarget} sector={sector} onClose={() => setCancelTarget(null)}
        onDone={(msg) => { setCancelTarget(null); setToast({ type: 'success', message: msg }); void load(); }} />
    </div>
  );
}
