import {
  LayoutDashboard, UtensilsCrossed, DollarSign, Package, Boxes, BarChart3,
  Users, Settings, LogOut, Flame, X, ScrollText, ChefHat, Truck, BookOpen, ExternalLink, Contact, Salad,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export type PageKey =
  | 'dashboard' | 'comandas' | 'grill' | 'kitchen' | 'delivery' | 'history' | 'cash' | 'products' | 'sides' | 'stock'
  | 'reports' | 'users' | 'settings' | 'customers';

interface SidebarProps {
  page: PageKey;
  onNavigate: (page: PageKey) => void;
  open: boolean;
  onClose: () => void;
  onSignOut: () => void;
}

interface NavItem {
  key: PageKey;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}

const items: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'comandas', label: 'Comandas / Mesas', icon: UtensilsCrossed },
  { key: 'grill', label: 'Churrasqueira', icon: Flame },
  { key: 'kitchen', label: 'Cozinha', icon: ChefHat },
  { key: 'delivery', label: 'Entrega', icon: Truck },
  { key: 'customers', label: 'Clientes', icon: Contact },
  { key: 'history', label: 'Histórico de comandas', icon: ScrollText, adminOnly: true },
  { key: 'cash', label: 'Caixa', icon: DollarSign },
  { key: 'products', label: 'Produtos', icon: Package, adminOnly: true },
  { key: 'sides', label: 'Configurar produtos', icon: Salad, adminOnly: true },
  { key: 'stock', label: 'Estoque', icon: Boxes },
  { key: 'reports', label: 'Relatórios', icon: BarChart3, adminOnly: true },
  { key: 'users', label: 'Usuários', icon: Users, adminOnly: true },
  { key: 'settings', label: 'Configurações', icon: Settings, adminOnly: true },
];

export function Sidebar({ page, onNavigate, open, onClose, onSignOut }: SidebarProps) {
  const { isAdmin } = useAuth();

  const content = (
    <div className="flex flex-col h-full bg-zinc-900 text-zinc-300">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="w-9 h-9 rounded-xl bg-orange-600 flex items-center justify-center">
          <Flame size={20} className="text-white" />
        </div>
        <div>
          <p className="text-white font-bold leading-tight">EspetoGestor</p>
          <p className="text-xs text-zinc-500">Gestão de espetaria</p>
        </div>
        <button onClick={onClose} className="ml-auto lg:hidden p-1.5 hover:bg-zinc-800 rounded-lg" aria-label="Fechar menu">
          <X size={20} />
        </button>
      </div>

      <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
        {items.filter((i) => !i.adminOnly || isAdmin).map((item) => {
          const Icon = item.icon;
          const active = page === item.key;
          return (
            <button
              key={item.key}
              onClick={() => { onNavigate(item.key); onClose(); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors
                ${active
                  ? 'bg-orange-600 text-white shadow-sm'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-white'}`}
            >
              <Icon size={18} className="shrink-0" />
              {item.label}
            </button>
          );
        })}
        <a
          href="/cardapio"
          target="_blank"
          rel="noopener noreferrer"
          onClick={onClose}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-zinc-400 hover:bg-zinc-800 hover:text-white"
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
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors"
        >
          <LogOut size={18} />
          Sair
        </button>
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
