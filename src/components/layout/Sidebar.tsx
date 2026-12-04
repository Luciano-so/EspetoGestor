import { BookOpen, ExternalLink, LogOut, X } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { NAV_ITEMS } from '../../app/navigation';
import { useAuth } from '../../context/AuthContext';
import { versionDetails, versionLabel } from '../../lib/appVersion';
import { Logo } from '../ui/Logo';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  onSignOut: () => void;
}
export function Sidebar({ open, onClose, onSignOut }: SidebarProps) {
  const { isAdmin } = useAuth();

  const content = (
    <div className="flex flex-col h-full bg-zinc-900 text-zinc-300">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <Logo size={40} />
        <div>
          <p className="text-white font-bold leading-tight">EspetoGestor</p>
          <p className="text-xs text-zinc-500">Gestão de espetaria</p>
        </div>
        <button onClick={onClose} className="ml-auto lg:hidden p-1.5 hover:bg-zinc-800 rounded-lg" aria-label="Fechar menu">
          <X size={20} />
        </button>
      </div>

      <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
        {NAV_ITEMS.filter((i) => !i.adminOnly || isAdmin).map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              onClick={onClose}
              className={({ isActive }) => `w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500
                ${isActive ? 'bg-orange-600 text-white shadow-sm' : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'}`}
            >
              <Icon size={18} className="shrink-0" />
              {item.label}
            </NavLink>
          );
        })}
        <a
          href="/cardapio"
          target="_blank"
          rel="noopener noreferrer"
          onClick={onClose}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-zinc-300 hover:bg-zinc-800 hover:text-white"
          title="Abre o cardápio público em uma nova aba"
        >
          <BookOpen size={18} className="shrink-0" />
          Cardápio online
          <ExternalLink size={14} className="ml-auto opacity-60" />
        </a>
      </nav>

      <div className="px-3 py-4 border-t border-zinc-800">
        <button
          onClick={onSignOut}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors"
        >
          <LogOut size={18} />
          Sair
        </button>
        <p className="mt-2 px-3 text-[11px] text-zinc-500 tabular-nums" title={versionDetails()}>
          {versionLabel}
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {content}
      </aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={onClose} />
          <div className="absolute left-0 top-0 h-full w-72 shadow-2xl animate-[slideIn_0.2s_ease-out]">
            {content}
          </div>
        </div>
      )}
    </>
  );
}
