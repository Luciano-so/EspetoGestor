import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom';
import App from './App.tsx';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { installGlobalErrorHandlers } from './lib/errorReporter';
import { hideHostBadge } from './lib/hideHostBadge';
import { PublicAccountPage } from './pages/PublicAccountPage';
import { PublicMenuPage } from './pages/PublicMenuPage';
import { PublicOrderPage } from './pages/PublicOrderPage';
import './index.css';

installGlobalErrorHandlers();
hideHostBadge();

/** QR Codes antigos usam /#mesa/<token> e /#cardapio: convertidos para os endereços novos. */
function legacyHashPath(): string | null {
  const hash = window.location.hash.replace(/^#\/?/, '');
  const table = hash.match(/^mesa\/([a-z0-9]+)/i);
  if (table) return `/mesa/${table[1]}`;
  return hash.toLowerCase() === 'cardapio' ? '/cardapio' : null;
}

function TableOrder() {
  const { token = '' } = useParams();
  return <PublicOrderPage token={token} />;
}

function AccountByCode() {
  const { code } = useParams();
  return <PublicAccountPage code={code} />;
}

const legacy = legacyHashPath();
if (legacy) window.history.replaceState(null, '', legacy);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/cardapio" element={<PublicMenuPage />} />
          <Route path="/mesa/:token" element={<TableOrder />} />
          <Route path="/conta" element={<PublicAccountPage />} />
          <Route path="/conta/:code" element={<AccountByCode />} />
          <Route path="/*" element={<App />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
