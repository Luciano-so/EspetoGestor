import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

interface PaginationProps {
  /** Página atual (começa em 1). */
  page: number;
  pageSize: number;
  /** Total de registros (não só os da página). */
  total: number;
  onPage: (page: number) => void;
  /** Se informado, mostra o seletor "Por página". */
  onPageSize?: (size: number) => void;
  sizes?: number[];
  /** Nome dos itens no resumo, ex.: "clientes". */
  itemLabel?: string;
}

/** Números de página com reticências: 1 … 4 5 [6] 7 8 … 20. */
function pageList(page: number, pages: number): (number | 'gap-left' | 'gap-right')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const list: (number | 'gap-left' | 'gap-right')[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(pages - 1, page + 1);
  if (start > 2) list.push('gap-left');
  for (let p = start; p <= end; p++) list.push(p);
  if (end < pages - 1) list.push('gap-right');
  list.push(pages);
  return list;
}

const base = 'inline-flex h-10 min-w-10 items-center justify-center rounded-lg px-2 text-sm font-semibold tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500';
const idle = 'text-zinc-700 dark:text-zinc-200 hover:bg-orange-50 dark:hover:bg-zinc-800 hover:text-orange-600';

/**
 * Paginação reutilizável e centralizada para qualquer lista com muitos registros.
 * Mostra botões de primeira/anterior/próxima/última, números de página (no computador) e o resumo com o seletor de itens por página.
 */
export function Pagination({ page, pageSize, total, onPage, onPageSize, sizes = [25, 50, 100], itemLabel = 'registros' }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pages);
  const from = total === 0 ? 0 : (current - 1) * pageSize + 1;
  const to = Math.min(total, current * pageSize);
  const first = current <= 1;
  const last = current >= pages;
  const nav = (disabled: boolean) => `${base} ${disabled ? 'cursor-not-allowed text-zinc-300 dark:text-zinc-600' : idle}`;

  return (
    <nav aria-label="Paginação" className="flex flex-col items-center gap-3 py-2">
      <div className="flex items-center gap-1">
        <button type="button" className={`${nav(first)} hidden sm:inline-flex`} disabled={first} onClick={() => onPage(1)} aria-label="Primeira página"><ChevronsLeft size={18} /></button>
        <button type="button" className={nav(first)} disabled={first} onClick={() => onPage(current - 1)} aria-label="Página anterior"><ChevronLeft size={18} /></button>

        <ul className="hidden items-center gap-1 sm:flex">
          {pageList(current, pages).map((p, i) => (
            <li key={`${p}-${i}`}>
              {typeof p === 'number' ? (
                <button type="button" onClick={() => onPage(p)} aria-label={`Página ${p}`} aria-current={p === current ? 'page' : undefined}
                  className={`${base} ${p === current ? 'bg-orange-600 text-white shadow-sm' : idle}`}>{p}</button>
              ) : (
                <span className="inline-flex h-10 w-6 items-center justify-center text-zinc-400" aria-hidden>…</span>
              )}
            </li>
          ))}
        </ul>
        <span className="px-3 text-sm font-semibold tabular-nums text-zinc-700 dark:text-zinc-200 sm:hidden">{current} / {pages}</span>

        <button type="button" className={nav(last)} disabled={last} onClick={() => onPage(current + 1)} aria-label="Próxima página"><ChevronRight size={18} /></button>
        <button type="button" className={`${nav(last)} hidden sm:inline-flex`} disabled={last} onClick={() => onPage(pages)} aria-label="Última página"><ChevronsRight size={18} /></button>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-zinc-500 dark:text-zinc-400">
        <span>Mostrando <b className="font-semibold text-zinc-700 dark:text-zinc-200 tabular-nums">{from}–{to}</b> de <b className="font-semibold text-zinc-700 dark:text-zinc-200 tabular-nums">{total}</b> {itemLabel}</span>
        {onPageSize && (
          <label className="flex items-center gap-2">
            Por página
            <select value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))} aria-label="Registros por página"
              className="h-9 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">
              {sizes.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
        )}
      </div>
    </nav>
  );
}
