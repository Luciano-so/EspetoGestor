import { useEffect, useState } from 'react';

const format = (v: number) => (v ? v.toFixed(2).replace('.', ',') : '');

/** Valor em reais (R$) que guarda número com 2 casas; seleciona tudo ao focar. */
export function AmountInput({ value, onChange, label }: { value: number; onChange: (v: number) => void; label?: string }) {
  const [text, setText] = useState(format(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setText(format(value)); }, [value, focused]);
  return (
    <div className="relative w-32 shrink-0">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-zinc-500 dark:text-zinc-400">R$</span>
      <input
        inputMode="decimal"
        aria-label={label ?? 'Valor'}
        value={text}
        placeholder="0,00"
        onFocus={(e) => { setFocused(true); e.target.select(); }}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const t = e.target.value.replace(/[^\d,.]/g, '');
          setText(t);
          const n = parseFloat(t.replace(',', '.'));
          onChange(isNaN(n) ? 0 : Math.round(n * 100) / 100);
        }}
        className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 pl-9 pr-3 py-2 text-right text-sm font-semibold tabular-nums text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
      />
    </div>
  );
}
