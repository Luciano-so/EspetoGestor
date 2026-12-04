import { useState } from 'react';
import { Input } from './Input';

/** Campo numérico que aceita vírgula e guarda o número (inteiro ou decimal). */
export function NumberField({ label, value, onChange, integer = false, hint }: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  integer?: boolean;
  hint?: string;
}) {
  const [text, setText] = useState(String(value ?? '').replace('.', ','));
  return (
    <Input
      label={label}
      hint={hint}
      inputMode={integer ? 'numeric' : 'decimal'}
      value={text}
      onChange={(e) => {
        const raw = e.target.value.replace(integer ? /[^\d]/g : /[^\d.,]/g, '');
        setText(raw);
        const n = parseFloat(raw.replace(',', '.'));
        onChange(isNaN(n) ? 0 : integer ? Math.round(n) : n);
      }}
    />
  );
}