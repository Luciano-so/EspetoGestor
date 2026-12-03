import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { PublicMenuPage } from './pages/PublicMenuPage';
import './index.css';

/** Cardápio online público: /cardapio (ou /#cardapio, para hospedagens sem redirecionamento). */
function isPublicMenu(): boolean {
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  return path.endsWith('/cardapio') || window.location.hash.replace(/^#\/?/, '').toLowerCase() === 'cardapio';
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isPublicMenu() ? <PublicMenuPage /> : <App />}
  </StrictMode>
);
