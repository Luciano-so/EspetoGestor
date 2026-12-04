import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AppRoutes } from './app/AppRoutes';
import { navItemFor } from './app/navigation';
import { StaleCashBanner } from './components/cash/StaleCashBanner';
import { useOpenCashStatus } from './components/cash/useOpenCashStatus';
import { GlobalCallAlarm } from './components/comandas/GlobalCallAlarm';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SettingsProvider, useSettings } from './context/SettingsContext';
import { BRAND_NAME } from './lib/appSettings';
import { LoginPage } from './pages/LoginPage';

function Shell() {
  const { user, loading, signOut } = useAuth();
  const { settings } = useSettings();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const { session: openCash, stale: cashStale } = useOpenCashStatus(!!user);
  const name = settings.establishment_name;

  if (loading) {
    return <div className="min-h-screen bg-zinc-100 dark:bg-zinc-950 flex items-center justify-center text-zinc-500 dark:text-zinc-400">Carregando…</div>;
  }
  if (!user) return <LoginPage />;

  return (
    <div className="min-h-screen bg-zinc-100 dark:bg-zinc-950 print:bg-white">
      <div className="flex">
        <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} onSignOut={signOut} />
        <div className="flex-1 min-w-0 flex flex-col">
          <Header onMenuClick={() => setMenuOpen(true)} title={navItemFor(pathname)?.title ?? BRAND_NAME} openCash={openCash} />
          {openCash && cashStale && pathname !== '/caixa' && <StaleCashBanner session={openCash} />}
          <main id="conteudo" className="flex-1 p-4 sm:p-6 print:p-0">
            <AppRoutes />
          </main>
          {settings.customer_account.enabled && pathname !== '/comandas' && <GlobalCallAlarm />}
          <footer className="px-6 py-3 text-xs text-zinc-500 dark:text-zinc-400 print:hidden">
            {name === BRAND_NAME ? BRAND_NAME : `${name} • ${BRAND_NAME}`}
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
