import { Minus, Plus, Split, Users } from 'lucide-react';
import { Button } from '../ui/Button';
import { formatCurrency } from '../../lib/format';
import { splitShares } from './splitShares';

/** Divide a conta entre várias pessoas (gera uma linha de pagamento para cada). */
export function SplitBillCard({ total, people, onPeople, onApply }: {
  total: number;
  people: number;
  onPeople: (n: number) => void;
  onApply: () => void;
}) {
  const n = Math.max(1, Math.min(50, people));
  const shares = splitShares(total, n);
  const perPerson = shares[0] === shares[n - 1] ? formatCurrency(shares[0]) : `${formatCurrency(shares[n - 1])} a ${formatCurrency(shares[0])}`;
  const stepper = 'p-2.5 text-zinc-500 dark:text-zinc-400 hover:text-orange-500 disabled:opacity-30';

  return (
    <section className="rounded-2xl border border-zinc-200 dark:border-zinc-700 p-4 space-y-4">
      <div className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200"><Users size={16} className="text-orange-500" /> Dividir a conta</div>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800">
          <button type="button" className={stepper} disabled={n <= 1} onClick={() => onPeople(n - 1)} aria-label="Menos uma pessoa"><Minus size={16} /></button>
          <input type="number" min="1" max="50" step="1" value={people} aria-label="Número de pessoas" onChange={(e) => onPeople(parseInt(e.target.value, 10) || 1)}
            className="w-10 bg-transparent text-center text-base font-bold text-zinc-900 dark:text-white focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
          <button type="button" className={stepper} disabled={n >= 50} onClick={() => onPeople(n + 1)} aria-label="Mais uma pessoa"><Plus size={16} /></button>
        </div>
        <div className="text-right leading-tight">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">cada pessoa paga</p>
          <p className="text-lg font-bold text-orange-600 dark:text-orange-400">{perPerson}</p>
        </div>
      </div>
      <Button variant="outline" onClick={onApply} className="w-full"><Split size={15} /> Dividir em {n}</Button>
    </section>
  );
}
