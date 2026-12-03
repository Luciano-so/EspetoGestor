import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { PublicMenuPage } from './pages/PublicMenuPage';
import { PublicOrderPage } from './pages/PublicOrderPage';
import './index.css';

/** Cardápio online público: /cardapio (ou /#cardapio, para hospedagens sem redirecionamento). */
function isPublicMenu(): boolean {
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  return path.endsWith('/cardapio') || window.location.hash.replace(/^#\/?/, '').toLowerCase() === 'cardapio';
}

/** Pedido pelo QR Code da mesa: /mesa/<token> (ou /#mesa/<token>). */
function tableToken(): string | null {
  const m = window.location.pathname.match(/\/mesa\/([a-z0-9]+)\/?$/i) ?? window.location.hash.match(/^#\/?mesa\/([a-z0-9]+)/i);
  return m ? m[1] : null;
}

const token = tableToken();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {token ? <PublicOrderPage token={token} /> : isPublicMenu() ? <PublicMenuPage /> : <App />}
  </StrictMode>
);
