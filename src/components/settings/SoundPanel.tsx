import { Play } from 'lucide-react';
import { Switch } from '../ui/Switch';
import { playAlert, type AlertKind } from '../../lib/alerts';
import { useAlertPrefs } from '../../lib/useAlerts';

const SOUNDS: { kind: AlertKind; label: string }[] = [
  { kind: 'new_grill', label: 'Pedido novo na churrasqueira' },
  { kind: 'new_kitchen', label: 'Pedido novo na cozinha' },
  { kind: 'ready', label: 'Item pronto para entrega' },
  { kind: 'call', label: 'Chamado de cliente' },
  { kind: 'cancel', label: 'Cancelamento (pare o preparo)' },
];

/** Som e vibração dos avisos, valem só para este aparelho. Um som diferente para cada tipo de aviso. */
export function SoundPanel() {
  const { prefs, update } = useAlertPrefs();
  return (
    <div className="space-y-3">
      <Switch checked={prefs.enabled} onChange={(enabled) => update({ enabled })} title="Avisos sonoros neste aparelho" hint="Vale para todas as esteiras, entrega e chamados. A vibração acompanha o som, quando o aparelho tem." />
      {prefs.enabled && (
        <>
          <label className="flex items-center gap-3 text-sm text-zinc-700 dark:text-zinc-300">
            Volume
            <input type="range" min={0.1} max={1} step={0.1} value={prefs.volume} onChange={(e) => update({ volume: Number(e.target.value) })}
              aria-label="Volume dos avisos" className="flex-1 accent-orange-600" />
          </label>
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-800">
            {SOUNDS.map((s) => (
              <li key={s.kind} className="flex items-center gap-2 px-3 py-1.5 text-sm text-zinc-700 dark:text-zinc-300">
                <span className="flex-1">{s.label}</span>
                <button type="button" onClick={() => playAlert(s.kind, true)} aria-label={`Testar: ${s.label}`} title="Testar"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-orange-600"><Play size={15} /></button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
