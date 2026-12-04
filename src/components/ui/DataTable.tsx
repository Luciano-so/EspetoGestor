import type { ReactNode } from 'react';
import { usePagination } from '../../lib/usePagination';
import { Pagination } from './Pagination';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: 'left' | 'right' | 'center';
  /** Esconde a coluna em telas menores que o ponto indicado (a tabela rola na horizontal se precisar). */
  hideBelow?: 'sm' | 'md' | 'lg' | 'xl';
  /** Classes extras da célula (ex.: whitespace-nowrap, font-semibold, largura). */
  className?: string;
}

interface PaginateOptions {
  /** Nome dos itens no resumo, ex.: "produtos". */
  itemLabel: string;
  /** Guarda o "por página" escolhido neste aparelho. */
  storageKey?: string;
  sizes?: number[];
  initialSize?: number;
  /** Volta para a página 1 quando muda (ex.: busca e filtros). */
  resetKey?: unknown;
}

const HIDE: Record<NonNullable<Column<unknown>['hideBelow']>, string> = {
  sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell',
};
const ALIGN = { left: 'text-left', right: 'text-right', center: 'text-center' } as const;

/**
 * Tabela padrão do sistema: cabeçalho fixo no visual, linhas com divisórias, clique na linha opcional,
 * mensagem de lista vazia e paginação embutida (`paginate`). Para listas muito grandes, pagine no servidor
 * e use só o componente `Pagination`.
 *
 * `printAll`: ao imprimir/gerar PDF (relatórios) todas as linhas saem, mesmo as de outras páginas.
 */
export function DataTable<T>({ columns, rows, rowKey, onRowClick, rowClassName, empty = 'Nenhum registro.', paginate, printAll = false, bare = false }: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string;
  empty?: ReactNode;
  paginate?: PaginateOptions;
  printAll?: boolean;
  /** Sem moldura (para usar dentro de um cartão ou relatório). */
  bare?: boolean;
}) {
  const pg = usePagination(rows, { initialSize: paginate?.initialSize ?? 25, resetKey: paginate?.resetKey, storageKey: paginate?.storageKey });
  const shown = paginate ? pg.pageItems : rows;
  const visibleSet = new Set(shown.map(rowKey));
  const list = paginate && printAll ? rows : shown;

  return (
    <div className="space-y-3">
      <div className={`overflow-x-auto ${bare ? '' : 'rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm'}`}>
        <table className="w-full text-sm">
          <thead className={`text-left text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400 ${bare ? 'border-b border-zinc-200 dark:border-zinc-700' : 'border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/50'}`}>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={`px-3 py-2.5 font-semibold ${ALIGN[c.align ?? 'left']} ${c.hideBelow ? HIDE[c.hideBelow] : ''}`}>{c.header}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
            {list.length === 0 ? (
              <tr><td colSpan={columns.length} className="px-3 py-12 text-center text-zinc-500 dark:text-zinc-400">{empty}</td></tr>
            ) : list.map((row) => {
              const key = rowKey(row);
              const offPage = paginate && printAll && !visibleSet.has(key);
              return (
                <tr key={key} onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`${onRowClick ? 'cursor-pointer hover:bg-orange-50/60 dark:hover:bg-zinc-800/40' : ''} ${offPage ? 'hidden print:table-row' : ''} ${rowClassName?.(row) ?? ''}`}>
                  {columns.map((c) => (
                    <td key={c.key} className={`px-3 py-2.5 ${ALIGN[c.align ?? 'left']} ${c.hideBelow ? HIDE[c.hideBelow] : ''} ${c.className ?? ''}`}>{c.cell(row)}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {paginate && rows.length > 0 && (
        <div className={`print:hidden ${bare ? 'px-3 pb-3' : ''}`}>
          <Pagination page={pg.page} pageSize={pg.pageSize} total={pg.total} onPage={pg.setPage} onPageSize={pg.setPageSize} sizes={paginate.sizes} itemLabel={paginate.itemLabel} />
        </div>
      )}
    </div>
  );
}