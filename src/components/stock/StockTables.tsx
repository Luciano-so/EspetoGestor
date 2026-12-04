import { AlertTriangle, ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import { Button } from '../ui/Button';
import { DataTable, type Column } from '../ui/DataTable';
import { formatDateTime } from '../../lib/format';
import type { Product, StockMovementType } from '../../lib/types';
import type { StockMovementRow } from './useStock';


const TYPE_LABEL: Record<StockMovementType, string> = { in: 'Entrada', out: 'Saída', sale: 'Venda', adjustment: 'Ajuste' };

/** Aviso com os produtos abaixo do mínimo. */
export function LowStockAlert({ products }: { products: Product[] }) {
  if (products.length === 0) return null;
  return (
    <div role="status" className="rounded-xl bg-amber-50 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/30 p-4 flex items-start gap-3">
      <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
      <div>
        <p className="font-medium text-amber-800 dark:text-amber-300 text-sm">{products.length} produto(s) abaixo do estoque mínimo</p>
        <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">{products.map((p) => p.name).join(', ')}</p>
      </div>
    </div>
  );
}

/** Saldo de cada produto com os botões de entrada e saída. */
export function StockTable({ products, onMove, resetKey }: { products: Product[]; onMove: (type: 'in' | 'out', product: Product) => void; resetKey?: unknown }) {
  const columns: Column<Product>[] = [
    { key: 'name', header: 'Produto', cell: (p) => <span className="font-medium">{p.name} {p.current_stock <= p.min_stock && <span className="text-amber-600" title="Abaixo do mínimo">⚠</span>}</span> },
    { key: 'stock', header: 'Estoque atual', cell: (p) => <span className={p.current_stock <= p.min_stock ? 'font-semibold text-amber-600' : ''}>{p.current_stock} {p.unit}</span> },
    { key: 'min', header: 'Mínimo', cell: (p) => `${p.min_stock} ${p.unit}`, hideBelow: 'sm', className: 'text-zinc-500 dark:text-zinc-400' },
    {
      key: 'actions', header: 'Ações', align: 'right',
      cell: (p) => (
        <div className="flex justify-end gap-1.5">
          <Button size="sm" variant="outline" onClick={() => onMove('in', p)}><ArrowDownCircle size={14} /> Entrada</Button>
          <Button size="sm" variant="outline" onClick={() => onMove('out', p)}><ArrowUpCircle size={14} /> Saída</Button>
        </div>
      ),
    },
  ];
  return <DataTable columns={columns} rows={products} rowKey={(p) => p.id} empty="Nenhum produto com controle de estoque." paginate={{ itemLabel: 'produtos', storageKey: 'espeto.stock.pageSize', resetKey }} />;
}

const historyColumns = (products: Product[]): Column<StockMovementRow>[] => [
  { key: 'when', header: 'Data/Hora', cell: (m) => formatDateTime(m.created_at), className: 'whitespace-nowrap text-zinc-500 dark:text-zinc-400' },
  { key: 'product', header: 'Produto', cell: (m) => products.find((p) => p.id === m.product_id)?.name ?? '—' },
  {
    key: 'type', header: 'Tipo',
    cell: (m) => (
      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${m.type === 'in'
        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
        : 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400'}`}>{TYPE_LABEL[m.type]}</span>
    ),
  },
  { key: 'qty', header: 'Qtd.', cell: (m) => m.quantity, className: 'tabular-nums' },
  { key: 'desc', header: 'Descrição', cell: (m) => m.description, hideBelow: 'md', className: 'text-zinc-500 dark:text-zinc-400' },
];

/** Histórico de entradas, saídas, vendas e ajustes. */
export function MovementHistoryTable({ movements, products }: { movements: StockMovementRow[]; products: Product[] }) {
  return <DataTable columns={historyColumns(products)} rows={movements} rowKey={(m) => m.id} empty="Nenhuma movimentação registrada." paginate={{ itemLabel: 'movimentações', storageKey: 'espeto.stock.history.pageSize' }} />;
}