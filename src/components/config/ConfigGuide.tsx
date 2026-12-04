import { Check } from 'lucide-react';
import type { ProductConfig } from './useProductConfig';

export type ConfigTab = 'categories' | 'templates' | 'groups' | 'sides';

/** "Como funciona": a ordem recomendada para configurar, com o que já existe em cada passo. */
export function ConfigGuide({ config, onNavigate }: { config: ProductConfig; onNavigate: (tab: ConfigTab) => void }) {
  const { catalog, templates, categories } = config;
  const configured = categories.filter((c) => c.uses_sides || c.uses_option_group || c.uses_price_variants || c.uses_item_options || c.uses_grill || c.uses_kitchen).length;
  const steps: { tab: ConfigTab; title: string; text: string; count: number; unit: string }[] = [
    { tab: 'sides', title: 'Acompanhamentos', text: 'Cadastre cada item uma vez (mandioca, farofa, vinagrete…).', count: catalog.length, unit: 'cadastrados' },
    { tab: 'templates', title: 'Pacotes', text: 'Monte o que vem em cada tipo de prato e o que pode trocar ou acrescentar.', count: templates.filter((t) => t.active).length, unit: 'ativos' },
    { tab: 'categories', title: 'Categorias', text: 'Defina o que os produtos de cada categoria podem usar.', count: configured, unit: 'configuradas' },
  ];
  return (
    <details className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-3 text-sm" open={steps.some((s) => s.count === 0)}>
      <summary className="cursor-pointer font-medium text-zinc-800 dark:text-zinc-100">Como funciona</summary>
      <p className="mt-2 text-zinc-500">Siga a ordem abaixo. Depois, escolha o pacote e a categoria no cadastro do produto.</p>
      <ol className="mt-3 grid gap-2 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.tab}>
            <button type="button" onClick={() => onNavigate(s.tab)}
              className="flex h-full w-full flex-col items-start gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 p-3 text-left hover:border-orange-400">
              <span className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-white">
                <span className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ${s.count > 0 ? 'bg-emerald-600 text-white' : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300'}`}>
                  {s.count > 0 ? <Check size={12} /> : i + 1}
                </span>
                {s.title}
              </span>
              <span className="text-xs text-zinc-500">{s.text}</span>
              <span className="text-xs font-medium text-orange-600">{s.count} {s.unit}</span>
            </button>
          </li>
        ))}
      </ol>
    </details>
  );
}