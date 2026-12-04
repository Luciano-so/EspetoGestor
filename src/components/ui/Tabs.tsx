interface TabsProps<K extends string> {
  tabs: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  label?: string;
}

/** Abas horizontais com sublinhado (relatórios, caixa…). */
export function Tabs<K extends string>({ tabs, value, onChange, label }: TabsProps<K>) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-2 border-b border-zinc-200 dark:border-zinc-800 overflow-x-auto">
      {tabs.map((t) => (
        <button key={t.key} type="button" role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}
          className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500
            ${value === t.key ? 'border-orange-600 text-orange-600' : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}