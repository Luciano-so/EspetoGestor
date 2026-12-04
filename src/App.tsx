import { lazy, Suspense, useState, type ComponentType } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Sidebar, type PageKey } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { LoginPage } from './pages/LoginPage';
import { SettingsProvider, useSettings } from './context/SettingsContext';
import { BRAND_NAME } from './lib/appSettings';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lazyPage = <K extends string>(load: () => Promise<Record<K, ComponentType<any>>>, name: K) => lazy(() => load().then((m) => ({ default: m[name] })));
const DashboardPage = lazyPage(() => import('./pages/DashboardPage'), 'DashboardPage');
const ComandasPage = lazyPage(() => import('./pages/ComandasPage'), 'ComandasPage');
const ComandaHistoryPage = lazyPage(() => import('./pages/ComandaHistoryPage'), 'ComandaHistoryPage');
const ProductionPanelPage = lazyPage(() => import('./pages/ProductionPanelPage'), 'ProductionPanelPage');
const DeliveryPage = lazyPage(() => import('./pages/DeliveryPage'), 'DeliveryPage');
const CashPage = lazyPage(() => import('./pages/CashPage'), 'CashPage');
const ProductsPage = lazyPage(() => import('./pages/ProductsPage'), 'ProductsPage');
const ProductConfigPage = lazyPage(() => import('./pages/ProductConfigPage'), 'ProductConfigPage');
const StockPage = lazyPage(() => import('./pages/StockPage'), 'StockPage');
const ReportsPage = lazyPage(() => import('./pages/ReportsPage'), 'ReportsPage');
const UsersPage = lazyPage(() => import('./pages/UsersPage'), 'UsersPage');
const CustomersPage = lazyPage(() => import('./pages/CustomersPage'), 'CustomersPage');
const SettingsPage = lazyPage(() => import('./pages/SettingsPage'), 'SettingsPage');

const TITLES: Record<PageKey, string> = {
  dashboard: 'Dashboard',
  comandas: 'Comandas / Mesas',
  grill: 'Painel da Churrasqueira',
  kitchen: 'Painel da Cozinha',
  delivery: 'Fila de Entrega',
  history: 'Histórico de comandas',
  cash: 'Caixa',
  products: 'Produtos',
  sides: 'Configurar produtos',
  stock: 'Estoque',
  reports: 'Relatórios',
  users: 'Usuários',
  customers: 'Clientes',
  settings: 'Configurações',
};

function Shell() {
  const { user, loading, signOut } = useAuth();
  const [page, setPage] = useState<PageKey>('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const { settings } = useSettings();
  const establishmentName = settings.establishment_name;

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-100 dark:bg-zinc-950 flex items-center justify-center text-zinc-400">
        Carregando…
      </div>
    );
  }

  if (!user) return <LoginPage />;

  return (
    <div className="min-h-screen bg-zinc-100 dark:bg-zinc-950 print:bg-white">
      <div className="flex">
        <Sidebar
          page={page}
          onNavigate={setPage}
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          onSignOut={signOut}
        />
        <div className="flex-1 min-w-0 flex flex-col">
          <Header onMenuClick={() => setMenuOpen(true)} title={TITLES[page]} />
          <main className="flex-1 p-4 sm:p-6 print:p-0">
            <Suspense fallback={<div className="py-20 text-center text-zinc-400">Carregando…</div>}>
            {page === 'dashboard' && <DashboardPage />}
            {page === 'comandas' && <ComandasPage />}
            {page === 'grill' && <ProductionPanelPage key="grill" sector="grill" />}
            {page === 'kitchen' && <ProductionPanelPage key="kitchen" sector="kitchen" />}
            {page === 'delivery' && <DeliveryPage />}
            {page === 'history' && <ComandaHistoryPage />}
            {page === 'cash' && <CashPage />}
            {page === 'products' && <ProductsPage />}
            {page === 'sides' && <ProductConfigPage />}
            {page === 'stock' && <StockPage />}
            {page === 'reports' && <ReportsPage />}
            {page === 'users' && <UsersPage />}
            {page === 'customers' && <CustomersPage />}
            {page === 'settings' && <SettingsPage />}
            </Suspense>
          </main>
          <footer className="px-6 py-3 text-xs text-zinc-400 print:hidden">
            {establishmentName === BRAND_NAME ? BRAND_NAME : `${establishmentName} • ${BRAND_NAME}`}
          </footer>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <SettingsProvider>
        <Shell />
      </SettingsProvider>
    </AuthProvider>
  );
}
