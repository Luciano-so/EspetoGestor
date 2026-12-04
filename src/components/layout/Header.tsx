import { useState } from 'react';
import { LogOut, Menu } from 'lucide-react';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Logo } from '../ui/Logo';
import { SoundMenu } from './SoundMenu';
import { ThemeMenu } from './ThemeMenu';
import { useAuth } from '../../context/AuthContext';
import type { CashSession } from '../../lib/types';

interface HeaderProps {
  onMenuClick: () => void;
  title: string;
  /** Caixa aberto no momento (para avisar antes de sair). */
  openCash: CashSession | null;
}

export function Header({ onMenuClick, title, openCash }: HeaderProps) {
  const { user, signOut, isAdmin } = useAuth();
  const [confirmOut, setConfirmOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function leave() {
    setSigningOut(true);
    try { await signOut(); } finally { setSigningOut(false); setConfirmOut(false); }
  }

  return (
    <header className="sticky top-0 z-30 flex items-center gap-2 sm:gap-3 bg-zinc-900 text-white px-3 py-2 sm:px-6 sm:py-3">
      <button type="button" onClick={onMenuClick} aria-label="Abrir menu"
        className="lg:hidden h-10 w-10 flex items-center justify-center rounded-lg hover:bg-zinc-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">
        <Menu size={22} />
      </button>
      <div className="flex items-center gap-2 min-w-0">
        <Logo size={28} />
        <h1 className="text-base sm:text-lg font-semibold truncate">{title}</h1>
      </div>
      <div className="flex-1" />
      <div className="flex items-center gap-2 sm:gap-3">
        <SoundMenu />
        <ThemeMenu />
        <div className="text-right max-w-[7rem] sm:max-w-none">
          <p className="text-sm font-medium leading-tight truncate">{user?.name}</p>
          <p className="text-xs text-zinc-400 leading-tight">{isAdmin ? 'Administrador' : 'Operador'}</p>
        </div>
        <div className="hidden sm:flex w-9 h-9 rounded-full bg-orange-600 items-center justify-center font-semibold text-sm uppercase" aria-hidden>
          {user?.name?.charAt(0) ?? '?'}
        </div>
        <button type="button" onClick={() => setConfirmOut(true)} title="Encerrar sessão" aria-label="Encerrar sessão"
          className="h-10 w-10 flex items-center justify-center rounded-lg hover:bg-zinc-800 transition-colors text-zinc-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">
          <LogOut size={20} />
        </button>
      </div>

      <ConfirmModal open={confirmOut} title="Encerrar sessão" confirmLabel="Sair" busy={signingOut} onCancel={() => setConfirmOut(false)} onConfirm={() => void leave()}>
        Deseja sair do sistema?
        {openCash && <span className="mt-2 block rounded-lg bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300">O caixa continua aberto. Sair não fecha o caixa.</span>}
      </ConfirmModal>
    </header>
  );
}
