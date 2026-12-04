import {
  type LucideIcon, BarChart3, Boxes, ChefHat, Contact, DollarSign, Flame, LayoutDashboard, Package, Salad, ScrollText, Settings, Truck, UtensilsCrossed, Users,
} from 'lucide-react';

export interface NavItem {
  path: string;
  /** Texto do menu. */
  label: string;
  /** Título mostrado no topo da página. */
  title: string;
  icon: LucideIcon;
  adminOnly?: boolean;
}

/** Fonte única do menu lateral, dos títulos e das permissões de acesso por rota. */
export const NAV_ITEMS: NavItem[] = [
  { path: '/', label: 'Dashboard', title: 'Dashboard', icon: LayoutDashboard },
  { path: '/comandas', label: 'Comandas / Mesas', title: 'Comandas / Mesas', icon: UtensilsCrossed },
  { path: '/churrasqueira', label: 'Churrasqueira', title: 'Painel da Churrasqueira', icon: Flame },
  { path: '/cozinha', label: 'Cozinha', title: 'Painel da Cozinha', icon: ChefHat },
  { path: '/entrega', label: 'Entrega', title: 'Fila de Entrega', icon: Truck },
  { path: '/clientes', label: 'Clientes', title: 'Clientes', icon: Contact },
  { path: '/historico', label: 'Histórico de comandas', title: 'Histórico de comandas', icon: ScrollText, adminOnly: true },
  { path: '/caixa', label: 'Caixa', title: 'Caixa', icon: DollarSign },
  { path: '/produtos', label: 'Produtos', title: 'Produtos', icon: Package, adminOnly: true },
  { path: '/configurar-produtos', label: 'Configurar produtos', title: 'Configurar produtos', icon: Salad, adminOnly: true },
  { path: '/estoque', label: 'Estoque', title: 'Estoque', icon: Boxes },
  { path: '/relatorios', label: 'Relatórios', title: 'Relatórios', icon: BarChart3, adminOnly: true },
  { path: '/usuarios', label: 'Usuários', title: 'Usuários', icon: Users, adminOnly: true },
  { path: '/configuracoes', label: 'Configurações', title: 'Configurações', icon: Settings, adminOnly: true },
];

export function navItemFor(pathname: string): NavItem | undefined {
  return NAV_ITEMS.find((i) => (i.path === '/' ? pathname === '/' : pathname === i.path || pathname.startsWith(i.path + '/')));
}
