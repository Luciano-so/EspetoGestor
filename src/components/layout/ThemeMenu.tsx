import { useState } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemePreference } from '../../lib/theme';

const OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
  { value: 'system', label: 'Automático (do aparelho)', icon: Monitor },
];

/** Escolha do tema: abre uma lista com as três opções (Claro, Escuro, Automático). */
export function ThemeMenu() {
  const { preference, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const Current = OPTIONS.find((o) => o.value === preference)?.icon ?? Monitor;

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} aria-label="Escolher tema" title="Tema"
        className="h-10 w-10 flex items-center justify-center rounded-lg hover:bg-zinc-800 transition-colors text-zinc-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">
        <Current size={20} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden />
          <ul role="menu" className="absolute right-0 top-full z-50 mt-2 w-60 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-1 shadow-xl">
            {OPTIONS.map(({ value, label, icon: Icon }) => (
              <li key={value} role="none">
                <button type="button" role="menuitemradio" aria-checked={preference === value} onClick={() => { setTheme(value); setOpen(false); }}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                  <Icon size={18} /> <span className="flex-1 text-left">{label}</span>
                  {preference === value && <Check size={16} className="text-orange-600" />}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
