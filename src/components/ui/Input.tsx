import { type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, type ReactNode } from 'react';

const base =
  'w-full rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 px-3 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-colors';

interface FieldProps {
  label: string;
  children: ReactNode;
  hint?: string;
}

export function Field({ label, children, hint }: FieldProps) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">{label}</span>
      {children}
      {hint && <span className="block mt-1 text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
}

export function Input({ label, hint, ...props }: InputProps) {
  const input = <input {...props} className={`${base} ${props.className ?? ''}`} />;
  if (label) return <Field label={label} hint={hint}>{input}</Field>;
  return input;
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
}

export function Select({ label, hint, children, ...props }: SelectProps) {
  const select = (
    <select {...props} className={`${base} ${props.className ?? ''}`}>
      {children}
    </select>
  );
  if (label) return <Field label={label} hint={hint}>{select}</Field>;
  return select;
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
}

export function Textarea({ label, hint, ...props }: TextareaProps) {
  const area = <textarea {...props} className={`${base} ${props.className ?? ''}`} />;
  if (label) return <Field label={label} hint={hint}>{area}</Field>;
  return area;
}

interface MoneyInputProps {
  label?: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
}

/** Valor em reais com vírgula (guarda texto; use parseMoney para converter). */
export function MoneyInput({ label, hint, value, onChange, required, disabled, placeholder = '0,00' }: MoneyInputProps) {
  const input = (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400">R$</span>
      <input
        inputMode="decimal"
        value={value}
        required={required}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value.replace(/[^\d,.]/g, ''))}
        className={`${base} pl-10 tabular-nums disabled:opacity-60`}
      />
    </div>
  );
  if (label) return <Field label={label} hint={hint}>{input}</Field>;
  return input;
}

/** Converte "12,50" ou "12.50" em número (NaN se vazio/inválido). */
export function parseMoney(v: string): number {
  return parseFloat(v.replace(',', '.'));
}

/** Número como texto com vírgula, para os campos de valor. */
export function moneyText(n: number | string | null | undefined): string {
  return n == null || n === '' ? '' : String(n).replace('.', ',');
}