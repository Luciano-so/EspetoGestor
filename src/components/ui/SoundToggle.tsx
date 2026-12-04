import { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { Button } from './Button';
import { audioReady, playAlert, type AlertKind } from '../../lib/alerts';
import { useAlertPrefs } from '../../lib/useAlerts';

/** Liga e desliga o som e a vibração deste aparelho, com botão de teste. */
export function SoundToggle({ testKind = 'new_grill' }: { testKind?: AlertKind }) {
  const { prefs, update } = useAlertPrefs();
  const [unlocked, setUnlocked] = useState(audioReady());

  useEffect(() => {
    if (!prefs.enabled || unlocked) return;
    const id = window.setInterval(() => setUnlocked(audioReady()), 800);
    return () => window.clearInterval(id);
  }, [prefs.enabled, unlocked]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant={prefs.enabled ? 'primary' : 'outline'} pressed={prefs.enabled}
        onClick={() => { update({ enabled: !prefs.enabled }); if (!prefs.enabled) window.setTimeout(() => { setUnlocked(audioReady()); playAlert(testKind, true); }, 50); }}>
        {prefs.enabled ? <Volume2 size={18} /> : <VolumeX size={18} />} Som {prefs.enabled ? 'ligado' : 'desligado'}
      </Button>
      {prefs.enabled && <Button variant="outline" onClick={() => playAlert(testKind, true)}>Testar</Button>}
      {prefs.enabled && !unlocked && (
        <span role="status" className="text-xs font-medium text-amber-700 dark:text-amber-400">Toque em qualquer lugar da tela para liberar o som.</span>
      )}
    </div>
  );
}
