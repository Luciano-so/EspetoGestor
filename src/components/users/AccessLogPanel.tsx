import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, LogIn, LogOut, MapPin, ShieldAlert, RefreshCw, Monitor, Smartphone } from 'lucide-react';
import { formatDateTime } from '../../lib/format';
import { useIpLocations } from '../../lib/ipLocation';
import { usePagination } from '../../lib/usePagination';
import { Pagination } from '../ui/Pagination';
import { listAccessLogs, ACCESS_EVENT_LABELS, type AccessEvent, type AccessLog } from '../../services/authService';
import type { AppUser } from '../../lib/types';

const EVENT_UI: Record<AccessEvent, { icon: typeof LogIn; chip: string }> = {
  login: { icon: LogIn, chip: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400' },
  session_resumed: { icon: RefreshCw, chip: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400' },
  logout: { icon: LogOut, chip: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200' },
  login_failed: { icon: ShieldAlert, chip: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400' },
};

const PERIODS = [
  { key: 'today', label: 'Hoje', days: 0 },
  { key: '7d', label: '7 dias', days: 7 },
  { key: '30d', label: '30 dias', days: 30 },
  { key: 'all', label: 'Tudo', days: -1 },
] as const;

function periodStart(days: number): string | undefined {
  if (days < 0) return undefined;
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

const selectCls = 'rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2.5 py-1.5 text-sm text-zinc-900 dark:text-white';

/** Log de acessos: entradas, saídas e tentativas de login com falha (somente administradores). */
export function AccessLogPanel({ users }: { users: AppUser[] }) {
  const [logs, setLogs] = useState<AccessLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userId, setUserId] = useState('');
  const [event, setEvent] = useState<AccessEvent | ''>('');
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['key']>('7d');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const days = PERIODS.find((p) => p.key === period)!.days;
      setLogs(await listAccessLogs({ userId: userId || undefined, event, from: periodStart(days) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao carregar');
    } finally {
      setLoading(false);
    }
  }, [userId, event, period]);

  useEffect(() => { void load(); }, [load]);

  // Último acesso por usuário (dentro do período carregado)
  const lastAccess = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of logs) {
      if (l.user_id && (l.event === 'login' || l.event === 'session_resumed') && !m.has(l.user_id)) m.set(l.user_id, l.created_at);
    }
    return m;
  }, [logs]);
  const pg = usePagination(logs, { resetKey: `|${event}|${period}`, storageKey: 'espeto.accesslog.pageSize' });
  const locations = useIpLocations(pg.pageItems.map((l) => l.ip ?? ''));
  const failed = logs.filter((l) => l.event === 'login_failed').length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select value={userId} onChange={(e) => setUserId(e.target.value)} className={selectCls} aria-label="Usuário">
          <option value="">Todos os usuários</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <select value={event} onChange={(e) => setEvent(e.target.value as AccessEvent | '')} className={selectCls} aria-label="Evento">
          <option value="">Todos os eventos</option>
          {(Object.keys(ACCESS_EVENT_LABELS) as AccessEvent[]).map((k) => <option key={k} value={k}>{ACCESS_EVENT_LABELS[k]}</option>)}
        </select>
        <div className="flex rounded-lg border border-zinc-300 dark:border-zinc-700 overflow-hidden">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" onClick={() => setPeriod(p.key)}
              className={`px-3 py-1.5 text-sm font-medium ${period === p.key ? 'bg-orange-600 text-white' : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'}`}>
              {p.label}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => void load()} title="Atualizar"
          className="p-2 rounded-lg text-zinc-500 hover:text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-500/10">
          <RefreshCw size={16} />
        </button>
        {failed > 0 && (
          <span className="ml-auto flex items-center gap-1 rounded-full bg-red-100 dark:bg-red-500/15 px-2.5 py-1 text-xs font-semibold text-red-700 dark:text-red-400">
            <ShieldAlert size={13} /> {failed} {failed === 1 ? 'tentativa com falha' : 'tentativas com falha'}
          </span>
        )}
      </div>

      {!userId && users.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {users.filter((u) => u.active).map((u) => (
            <button key={u.id} type="button" onClick={() => setUserId(u.id)}
              className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5 text-left text-xs hover:border-orange-400">
              <span className="block font-semibold text-zinc-900 dark:text-white">{u.name}</span>
              <span className="text-zinc-500">{lastAccess.has(u.id) ? `último acesso ${formatDateTime(lastAccess.get(u.id)!)}` : 'sem acesso no período'}</span>
            </button>
          ))}
        </div>
      )}

      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-zinc-500"><Loader2 className="animate-spin mr-2" size={18} /> Carregando…</div>
        ) : error ? (
          <p className="px-4 py-10 text-center text-sm text-red-600">{error}</p>
        ) : logs.length === 0 ? (
          <p className="px-4 py-16 text-center text-sm text-zinc-500">Nenhum acesso registrado no período.</p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {pg.pageItems.map((l) => {
              const ui = EVENT_UI[l.event];
              const Icon = ui.icon;
              const mobile = /celular/.test(l.device ?? '');
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                  <span className={`inline-flex w-36 shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${ui.chip}`}>
                    <Icon size={13} /> {ACCESS_EVENT_LABELS[l.event]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold text-zinc-900 dark:text-white">{l.user_name ?? 'Usuário desconhecido'}</span>
                    {l.login && <span className="ml-1.5 font-mono text-xs text-zinc-500">{l.login}</span>}
                  </span>
                  <span className="flex items-center gap-1 text-xs text-zinc-500" title={l.user_agent ?? undefined}>
                    {mobile ? <Smartphone size={13} /> : <Monitor size={13} />} {l.device ?? '—'}
                    {l.ip && <span className="ml-1 font-mono">· {l.ip}</span>}
                    {l.ip && locations[l.ip] && !locations[l.ip].unknown && (
                      <span className="ml-1 inline-flex items-center gap-0.5 font-sans font-medium text-zinc-700 dark:text-zinc-200" title={locations[l.ip].isp ? `Operadora: ${locations[l.ip].isp}. Localização aproximada pelo IP.` : 'Localização aproximada pelo IP'}>
                        · <MapPin size={11} /> {locations[l.ip].place}{locations[l.ip].isp ? <span className="ml-1 hidden text-zinc-500 md:inline">({locations[l.ip].isp})</span> : null}
                      </span>
                    )}
                  </span>
                  <span className="w-full sm:w-auto text-xs tabular-nums text-zinc-600 dark:text-zinc-300">{formatDateTime(l.created_at)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {!loading && !error && logs.length > 0 && <Pagination page={pg.page} pageSize={pg.pageSize} total={pg.total} onPage={pg.setPage} onPageSize={pg.setPageSize} itemLabel="acessos" />}
      <p className="text-xs text-zinc-500">Mostra até 300 registros mais recentes. "Retomou sessão" = app reaberto já conectado (registrado no máximo a cada 30 min).</p>
    </div>
  );
}
