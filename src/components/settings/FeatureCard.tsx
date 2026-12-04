import type { ReactNode } from 'react';
import { Switch } from '../ui/Switch';

/** Bloco de uma funcionalidade: título, explicação e chave no cabeçalho; as opções aparecem abaixo quando está ligada. */
export function FeatureCard({ title, description, enabled, onToggle, children }: {
  title: string;
  description?: ReactNode;
  enabled: boolean;
  onToggle: (value: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-700">
      <div className="p-4">
        <Switch layout="split" checked={enabled} onChange={onToggle} title={title} hint={description} />
      </div>
      {enabled && children && <div className="space-y-4 border-t border-zinc-200 dark:border-zinc-700 bg-zinc-50/60 dark:bg-zinc-800/30 p-4">{children}</div>}
    </div>
  );
}

/** Grade padrão para os campos de uma funcionalidade (1 coluna no celular, 3 no computador). */
export function FieldGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{children}</div>;
}

/** Lista de opções liga/desliga com divisórias. */
export function OptionList({ children }: { children: ReactNode }) {
  return <div className="space-y-3">{children}</div>;
}