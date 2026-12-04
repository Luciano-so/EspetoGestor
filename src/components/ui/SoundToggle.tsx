import { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { Button } from './Button';
import { audioReady, playAlert, unlockAudio, type AlertKind } from '../../lib/alerts';
import { useAlertPrefs } from '../../lib/useAlerts';

/** Liga e desliga o som e a vibração deste aparelho, com botão de teste. */
export function SoundToggle({ testKind = 'new_grill' }: { testKind?: AlertKind }) {
  const { prefs, update } = useAlertPrefs();
  const [unlocked, setUnlocked] = useState(audioReady());

  // O navegador só libera o áudio depois de um toque: enquanto isso não acontece, mostramos um aviso bem visível
  useEffect(() => {
    if (!prefs.enabled || unlocked) return;
    const id = window.setInterval(() => setUnlocked(audioReady()), 500);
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
        <button type="button" onClick={() => { unlockAudio(); window.setTimeout(() => { setUnlocked(audioReady()); playAlert(testKind, true); }, 50); }}
          className="animate-pulse rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-600">
          Toque aqui para ativar o som dos pedidos
        </button>
      )}
    </div>
  );
}
