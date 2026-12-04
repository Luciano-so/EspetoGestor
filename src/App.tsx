import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Sidebar, type PageKey } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ComandasPage } from './pages/ComandasPage';
import { ComandaHistoryPage } from './pages/ComandaHistoryPage';
import { ProductionPanelPage } from './pages/ProductionPanelPage';
import { DeliveryPage } from './pages/DeliveryPage';
import { CashPage } from './pages/CashPage';
import { ProductsPage } from './pages/ProductsPage';
import { ProductConfigPage } from './pages/ProductConfigPage';
import { StockPage } from './pages/StockPage';
import { ReportsPage } from './pages/ReportsPage';
import { UsersPage } from './pages/UsersPage';
import { CustomersPage } from './pages/CustomersPage';
import { SettingsPage } from './pages/SettingsPage';
import { getSetting } from './services/settingsService';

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
  const [establishmentName, setEstablishmentName] = useState('EspetoGestor');

  useEffect(() => {
    if (user) {
      getSetting<string>('establishment_name').then((name) => {
        if (name) setEstablishmentName(name);
      });
    }
  }, [user]);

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
          </main>
          <footer className="px-6 py-3 text-xs text-zinc-400 print:hidden">
            {establishmentName} • EspetoGestor
          </footer>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
