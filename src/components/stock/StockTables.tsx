import { AlertTriangle, ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import { Button } from '../ui/Button';
import { formatDateTime } from '../../lib/format';
import type { Product, StockMovementType } from '../../lib/types';
import type { StockMovementRow } from './useStock';

const card = 'bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-x-auto';
const head = 'bg-zinc-50 dark:bg-zinc-800/60 text-left text-zinc-500 dark:text-zinc-400';
const body = 'divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200';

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
export function StockTable({ products, onMove }: { products: Product[]; onMove: (type: 'in' | 'out', product: Product) => void }) {
  return (
    <div className={card}>
      <table className="w-full text-sm">
        <thead className={head}>
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">Produto</th>
            <th scope="col" className="px-4 py-3 font-medium">Estoque atual</th>
            <th scope="col" className="px-4 py-3 font-medium hidden sm:table-cell">Mínimo</th>
            <th scope="col" className="px-4 py-3 font-medium text-right">Ações</th>
          </tr>
        </thead>
        <tbody className={body}>
          {products.map((p) => {
            const low = p.current_stock <= p.min_stock;
            return (
              <tr key={p.id}>
                <td className="px-4 py-3 font-medium">{p.name} {low && <span className="text-amber-600" title="Abaixo do mínimo">⚠</span>}</td>
                <td className={`px-4 py-3 ${low ? 'text-amber-600 font-semibold' : ''}`}>{p.current_stock} {p.unit}</td>
                <td className="px-4 py-3 hidden sm:table-cell text-zinc-500 dark:text-zinc-400">{p.min_stock} {p.unit}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => onMove('in', p)}><ArrowDownCircle size={14} /> Entrada</Button>
                    <Button size="sm" variant="outline" onClick={() => onMove('out', p)}><ArrowUpCircle size={14} /> Saída</Button>
                  </div>
                </td>
              </tr>
            );
          })}
          {products.length === 0 && <tr><td colSpan={4} className="text-center text-zinc-500 dark:text-zinc-400 py-10">Nenhum produto com controle de estoque.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** Histórico de entradas, saídas, vendas e ajustes. */
export function MovementHistoryTable({ movements, products }: { movements: StockMovementRow[]; products: Product[] }) {
  if (movements.length === 0) return <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-14">Nenhuma movimentação registrada.</p>;
  return (
    <div className={card}>
      <table className="w-full text-sm">
        <thead className={head}>
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">Data/Hora</th>
            <th scope="col" className="px-4 py-3 font-medium">Produto</th>
            <th scope="col" className="px-4 py-3 font-medium">Tipo</th>
            <th scope="col" className="px-4 py-3 font-medium">Qtd.</th>
            <th scope="col" className="px-4 py-3 font-medium hidden md:table-cell">Descrição</th>
          </tr>
        </thead>
        <tbody className={body}>
          {movements.map((m) => (
            <tr key={m.id}>
              <td className="px-4 py-2.5 whitespace-nowrap text-zinc-500 dark:text-zinc-400">{formatDateTime(m.created_at)}</td>
              <td className="px-4 py-2.5">{products.find((p) => p.id === m.product_id)?.name ?? '—'}</td>
              <td className="px-4 py-2.5">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${m.type === 'in'
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                  : 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400'}`}>{TYPE_LABEL[m.type]}</span>
              </td>
              <td className="px-4 py-2.5">{m.quantity}</td>
              <td className="px-4 py-2.5 hidden md:table-cell text-zinc-500 dark:text-zinc-400">{m.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
