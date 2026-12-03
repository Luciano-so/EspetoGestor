import { Flame } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { LogOut, Menu, Sun, Moon, Monitor } from 'lucide-react';
import { useTheme, type ThemePreference } from '../../lib/theme';

const THEME_NEXT: Record<ThemePreference, ThemePreference> = { system: 'light', light: 'dark', dark: 'system' };
const THEME_LABEL: Record<ThemePreference, string> = { system: 'Tema automático (do sistema)', light: 'Tema claro', dark: 'Tema escuro' };
import { useState } from 'react';

interface HeaderProps {
  onMenuClick: () => void;
  title: string;
}

export function Header({ onMenuClick, title }: HeaderProps) {
  const { user, signOut, isAdmin } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const { preference, setTheme } = useTheme();
  const ThemeIcon = preference === 'light' ? Sun : preference === 'dark' ? Moon : Monitor;

  return (
    <header className="sticky top-0 z-30 flex items-center gap-3 bg-zinc-900 text-white px-4 py-3 sm:px-6">
      <button
        onClick={onMenuClick}
        className="lg:hidden p-2 rounded-lg hover:bg-zinc-800 transition-colors"
        aria-label="Abrir menu"
      >
        <Menu size={22} />
      </button>
      <div className="flex items-center gap-2 min-w-0">
        <Flame size={22} className="text-orange-500 shrink-0" />
        <h1 className="text-base sm:text-lg font-semibold truncate">{title}</h1>
      </div>
      <div className="flex-1" />
      <div className="flex items-center gap-3">
        <button
          onClick={() => setTheme(THEME_NEXT[preference])}
          className="p-2 rounded-lg hover:bg-zinc-800 transition-colors text-zinc-300 hover:text-white"
          title={`${THEME_LABEL[preference]} — clique para trocar`}
          aria-label={THEME_LABEL[preference]}
        >
          <ThemeIcon size={20} />
        </button>
        <div className="text-right hidden sm:block">
          <p className="text-sm font-medium leading-tight">{user?.name}</p>
          <p className="text-xs text-zinc-400 leading-tight">
            {isAdmin ? 'Administrador' : 'Operador'}
          </p>
        </div>
        <div className="w-9 h-9 rounded-full bg-orange-600 flex items-center justify-center font-semibold text-sm uppercase">
          {user?.name?.charAt(0) ?? '?'}
        </div>
        <button
          onClick={async () => { setSigningOut(true); await signOut(); setSigningOut(false); }}
          className="p-2 rounded-lg hover:bg-zinc-800 transition-colors text-zinc-300 hover:text-white"
          title="Encerrar sessão"
          disabled={signingOut}
        >
          <LogOut size={20} />
        </button>
      </div>
    </header>
  );
}
