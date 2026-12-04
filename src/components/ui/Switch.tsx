import type { ReactNode } from 'react';

interface SwitchProps {
  checked: boolean;
  onChange: (value: boolean) => void;
  title: string;
  hint?: ReactNode;
  disabled?: boolean;
  /** 'split': texto à esquerda e a chave no canto direito (cabeçalhos de cartão). */
  layout?: 'left' | 'split';
}

/** Chave liga/desliga acessível (checkbox com role="switch"). */
export function Switch({ checked, onChange, title, hint, disabled, layout = 'left' }: SwitchProps) {
  return (
    <label className={`flex items-start gap-3 ${layout === 'split' ? 'w-full flex-row-reverse justify-between' : ''} ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden
        className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full bg-zinc-300 dark:bg-zinc-600 transition-colors peer-checked:bg-orange-600 peer-focus-visible:ring-2 peer-focus-visible:ring-orange-500 peer-focus-visible:ring-offset-2 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4"
      />
      <span className="text-sm text-zinc-800 dark:text-zinc-200">
        {title}
        {hint && <span className="block text-xs text-zinc-500">{hint}</span>}
      </span>
    </label>
  );
}
