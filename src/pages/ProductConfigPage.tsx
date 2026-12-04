import { useState } from 'react';
import { Beef, Layers, Loader2, Salad, Tag } from 'lucide-react';
import { CategoriesTab } from '../components/config/CategoriesTab';
import { ConfigGuide, type ConfigTab } from '../components/config/ConfigGuide';
import { GroupsTab } from '../components/config/GroupsTab';
import { TemplatesTab } from '../components/config/TemplatesTab';
import { useProductConfig } from '../components/config/useProductConfig';
import { Toast } from '../components/ui/Toast';
import { SidesPage } from './SidesPage';

const TABS: { key: ConfigTab; label: string; icon: typeof Tag }[] = [
  { key: 'sides', label: 'Acompanhamentos', icon: Salad },
  { key: 'templates', label: 'Pacotes', icon: Layers },
  { key: 'categories', label: 'Categorias', icon: Tag },
  { key: 'groups', label: 'Ponto da carne', icon: Beef },
];

/** Configuração de produtos: acompanhamentos, pacotes, categorias e ponto da carne. */
export function ProductConfigPage() {
  const [tab, setTab] = useState<ConfigTab>('sides');
  const config = useProductConfig();

  return (
    <div className="space-y-4 max-w-4xl">
      {!config.loading && <ConfigGuide config={config} onNavigate={setTab} />}

      <div role="tablist" className="flex flex-wrap gap-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/60 p-1 w-fit">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${tab === t.key
              ? 'bg-white dark:bg-zinc-900 text-orange-600 shadow-sm'
              : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'}`}>
            <t.icon size={15} /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'sides' ? <SidesPage /> : config.loading ? (
        <div className="flex items-center justify-center py-16 text-zinc-500"><Loader2 className="animate-spin mr-2" size={18} /> Carregando…</div>
      ) : tab === 'categories' ? (
        <CategoriesTab config={config} />
      ) : tab === 'templates' ? (
        <TemplatesTab config={config} />
      ) : (
        <GroupsTab config={config} />
      )}

      {config.toast && <Toast toast={config.toast} onClose={() => config.setToast(null)} />}
    </div>
  );
}
