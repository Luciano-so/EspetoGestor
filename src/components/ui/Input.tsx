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
