import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';

// Páginas carregadas sob demanda (cada uma vira um arquivo separado no build)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const page = <K extends string>(load: () => Promise<Record<K, ComponentType<any>>>, name: K) => lazy(() => load().then((m) => ({ default: m[name] })));

const DashboardPage = page(() => import('../pages/DashboardPage'), 'DashboardPage');
const ComandasPage = page(() => import('../pages/ComandasPage'), 'ComandasPage');
const ComandaHistoryPage = page(() => import('../pages/ComandaHistoryPage'), 'ComandaHistoryPage');
const ProductionPanelPage = page(() => import('../pages/ProductionPanelPage'), 'ProductionPanelPage');
const DeliveryPage = page(() => import('../pages/DeliveryPage'), 'DeliveryPage');
const CashPage = page(() => import('../pages/CashPage'), 'CashPage');
const ProductsPage = page(() => import('../pages/ProductsPage'), 'ProductsPage');
const ProductConfigPage = page(() => import('../pages/ProductConfigPage'), 'ProductConfigPage');
const StockPage = page(() => import('../pages/StockPage'), 'StockPage');
const ReportsPage = page(() => import('../pages/ReportsPage'), 'ReportsPage');
const UsersPage = page(() => import('../pages/UsersPage'), 'UsersPage');
const CustomersPage = page(() => import('../pages/CustomersPage'), 'CustomersPage');
const SettingsPage = page(() => import('../pages/SettingsPage'), 'SettingsPage');

/** Só administradores acessam; operadores voltam ao início (o menu esconde, a rota também bloqueia). */
function AdminOnly({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  return isAdmin ? <>{children}</> : <Navigate to="/" replace />;
}

export function AppRoutes() {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary key={pathname}>
      <Suspense fallback={<div className="py-20 text-center text-zinc-500 dark:text-zinc-400">Carregando…</div>}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/comandas" element={<ComandasPage />} />
          <Route path="/churrasqueira" element={<ProductionPanelPage key="grill" sector="grill" />} />
          <Route path="/cozinha" element={<ProductionPanelPage key="kitchen" sector="kitchen" />} />
          <Route path="/entrega" element={<DeliveryPage />} />
          <Route path="/clientes" element={<CustomersPage />} />
          <Route path="/caixa" element={<CashPage />} />
          <Route path="/estoque" element={<StockPage />} />
          <Route path="/historico" element={<AdminOnly><ComandaHistoryPage /></AdminOnly>} />
          <Route path="/produtos" element={<AdminOnly><ProductsPage /></AdminOnly>} />
          <Route path="/configurar-produtos" element={<AdminOnly><ProductConfigPage /></AdminOnly>} />
          <Route path="/relatorios" element={<AdminOnly><ReportsPage /></AdminOnly>} />
          <Route path="/usuarios" element={<AdminOnly><UsersPage /></AdminOnly>} />
          <Route path="/configuracoes" element={<AdminOnly><SettingsPage /></AdminOnly>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
