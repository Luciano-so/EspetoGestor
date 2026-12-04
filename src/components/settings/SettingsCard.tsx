import type { ReactNode } from 'react';

export function SettingsCard({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-5 shadow-sm space-y-4">
      <h2 className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-white">{icon}{title}</h2>
      {children}
    </section>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="pt-2 text-sm font-semibold text-zinc-900 dark:text-white">{children}</h3>;
}