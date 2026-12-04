import { useEffect, useState } from 'react';
import { CheckCircle2, Circle, Database, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '../ui/Button';
import { getMigrationStatus, type MigrationStatus } from '../../services/migrationService';
import { SettingsCard } from './SettingsCard';
import { APP_COMMIT, builtAtLabel, versionLabel } from '../../lib/appVersion';

/** Quais migrations do projeto já rodaram no banco e quais estão pendentes. */
export function MigrationStatusCard() {
  const [status, setStatus] = useState<MigrationStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [showAll, setShowAll] = useState(false);

  async function load() {
    setLoading(true);
    try { setStatus(await getMigrationStatus()); } finally { setLoading(false); }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);

  const list = status ? (showAll ? status.expected : status.expected.filter((m) => !m.applied)) : [];
  const done = status ? status.expected.length - status.pending.length : 0;

  return (
    <SettingsCard title="Versão do sistema" icon={<Database size={18} className="text-orange-500" />}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-zinc-500 dark:text-zinc-400">Aplicação</dt>
        <dd className="font-mono font-semibold text-zinc-900 dark:text-white">{versionLabel}</dd>
        <dt className="text-zinc-500 dark:text-zinc-400">Publicado em</dt>
        <dd className="text-zinc-800 dark:text-zinc-200">{builtAtLabel()}{APP_COMMIT && <span className="ml-2 font-mono text-xs text-zinc-500">commit {APP_COMMIT}</span>}</dd>
      </dl>
      <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 pt-1">Banco de dados (migrations)</p>
      {!status ? (
        <div className="flex items-center text-sm text-zinc-500 dark:text-zinc-400"><Loader2 className="animate-spin mr-2" size={16} /> Verificando…</div>
      ) : !status.checkable ? (
        <p role="alert" className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300 px-3 py-2 text-sm">
          Não foi possível consultar o banco. Aplique a migration <b>20261206500000_versao_do_banco</b> (e as anteriores) com <code>supabase db push</code> ou pelo deploy do GitHub.
        </p>
      ) : (
        <p className={`text-sm font-medium ${status.pending.length === 0 ? 'text-emerald-600' : 'text-amber-700 dark:text-amber-400'}`}>
          {status.pending.length === 0
            ? `Banco em dia: ${done} de ${status.expected.length} migrations aplicadas.`
            : `${status.pending.length} migration(s) pendente(s): ${done} de ${status.expected.length} aplicadas.`}
        </p>
      )}

      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Verificar de novo
        </Button>
        {status?.checkable && <Button size="sm" variant="ghost" onClick={() => setShowAll((v) => !v)}>{showAll ? 'Mostrar só pendentes' : 'Mostrar todas'}</Button>}
      </div>

      {status?.checkable && list.length > 0 && (
        <ul className="max-h-64 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
          {list.map((m) => (
            <li key={m.version} className="flex items-center gap-2 py-1.5">
              {m.applied ? <CheckCircle2 size={15} className="text-emerald-600 shrink-0" /> : <Circle size={15} className="text-amber-600 shrink-0" />}
              <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">{m.version}</span>
              <span className="text-zinc-800 dark:text-zinc-200 truncate">{m.name}</span>
              <span className={`ml-auto text-xs font-semibold ${m.applied ? 'text-emerald-600' : 'text-amber-700 dark:text-amber-400'}`}>{m.applied ? 'aplicada' : 'pendente'}</span>
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  );
}
