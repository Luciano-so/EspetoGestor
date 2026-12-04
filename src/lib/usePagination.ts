import { useEffect, useMemo, useState } from 'react';

/**
 * Paginação no navegador para listas já carregadas (produtos, estoque, usuários…).
 * Volta para a página 1 quando `resetKey` muda (ex.: texto da busca) e acompanha a lista quando ela encolhe.
 * Use junto com o componente `Pagination`.
 */
export function usePagination<T>(items: T[], opts: { initialSize?: number; resetKey?: unknown; storageKey?: string } = {}) {
  const { initialSize = 25, resetKey, storageKey } = opts;
  const [page, setPage] = useState(1);
  const [pageSize, setSize] = useState(() => {
    try { return (storageKey && Number(localStorage.getItem(storageKey))) || initialSize; } catch { return initialSize; }
  });
  useEffect(() => { setPage(1); }, [resetKey]);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, pages);
  const pageItems = useMemo(() => items.slice((current - 1) * pageSize, current * pageSize), [items, current, pageSize]);
  const setPageSize = (n: number) => {
    setSize(n);
    setPage(1);
    try { if (storageKey) localStorage.setItem(storageKey, String(n)); } catch { /* ok */ }
  };
  return { page: current, setPage, pageSize, setPageSize, pageItems, total: items.length };
}