import { useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { SoundPanel } from '../settings/SoundPanel';
import { Modal } from '../ui/Modal';
import { useAlertPrefs } from '../../lib/useAlerts';

/** Ícone de som no topo: abre os ajustes de aviso sonoro deste aparelho (para todos os usuários). */
export function SoundMenu() {
  const { prefs } = useAlertPrefs();
  const [open, setOpen] = useState(false);
  const Icon = prefs.enabled ? Volume2 : VolumeX;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title={prefs.enabled ? 'Sons ligados' : 'Sons desligados'} aria-label="Ajustes de som"
        className={`h-10 w-10 flex items-center justify-center rounded-lg hover:bg-zinc-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${prefs.enabled ? 'text-zinc-300 hover:text-white' : 'text-red-400'}`}>
        <Icon size={20} />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Sons deste aparelho"><SoundPanel /></Modal>
    </>
  );
}
