import { useEffect, useState } from 'react';
import { Bug, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Pagination } from '../ui/Pagination';
import { usePagination } from '../../lib/usePagination';
import { formatDateTime } from '../../lib/format';
import { clearClientErrors, listClientErrors, type ClientErrorRow } from '../../services/errorLogService';
import { SettingsCard } from './SettingsCard';

/** Últimos erros ocorridos nos navegadores (para o administrador acompanhar problemas reais). */
export function ClientErrorsPanel({ onNotify }: { onNotify: (type: 'success' | 'error', message: string) => void }) {
  const [rows, setRows] = useState<ClientErrorRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const pg = usePagination(rows ?? [], { initialSize: 10, storageKey: 'espeto.errors.pageSize' });

  async function load() {
    setLoading(true);
    try { setRows(await listClientErrors()); }
    catch (e) { onNotify('error', e instanceof Error ? e.message : 'Erro ao carregar'); setRows([]); }
    finally { setLoading(false); }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);

  async function clear() {
    setClearing(true);
    try { await clearClientErrors(); setConfirmClear(false); setRows([]); onNotify('success', 'Registro limpo'); }
    catch (e) { onNotify('error', e instanceof Error ? e.message : 'Erro ao limpar'); }
    finally { setClearing(false); }
  }

  return (
    <SettingsCard title="Erros registrados" icon={<Bug size={18} className="text-orange-500" />}>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        Falhas inesperadas nas telas do sistema aparecem aqui automaticamente (mensagem, página e aparelho).
      </p>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Atualizar
        </Button>
        <Button size="sm" variant="danger-ghost" onClick={() => setConfirmClear(true)} disabled={!rows?.length}><Trash2 size={14} /> Limpar</Button>
      </div>

      {rows && rows.length === 0 && <p className="text-sm text-zinc-500 dark:text-zinc-400">Nenhum erro registrado.</p>}
      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {pg.pageItems.map((r) => (
          <li key={r.id} className="py-2 text-sm">
            <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id} className="w-full text-left">
              <span className="block font-medium text-zinc-900 dark:text-white">{r.message}</span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">{formatDateTime(r.created_at)} · {r.url ?? '—'}{r.context ? ` · ${r.context}` : ''}</span>
            </button>
            {open === r.id && (
              <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-zinc-100 dark:bg-zinc-800 p-2 text-xs text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap">
                {r.stack ?? 'Sem detalhes'}{r.user_agent ? `\n\n${r.user_agent}` : ''}
              </pre>
            )}
          </li>
        ))}
      </ul>
      {pg.total > 0 && <Pagination page={pg.page} pageSize={pg.pageSize} total={pg.total} onPage={pg.setPage} onPageSize={pg.setPageSize} sizes={[10, 25, 50]} itemLabel="erros" />}

      <ConfirmModal open={confirmClear} title="Limpar registro de erros" danger confirmLabel="Limpar" busy={clearing} onCancel={() => setConfirmClear(false)} onConfirm={() => void clear()}>
        Apagar todos os erros registrados? Esta ação não pode ser desfeita.
      </ConfirmModal>
    </SettingsCard>
  );
}
