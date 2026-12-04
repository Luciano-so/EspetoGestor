import { BookOpen, Copy, ExternalLink } from 'lucide-react';
import { Button } from '../ui/Button';
import { SettingsCard } from './SettingsCard';

/** Link do cardápio público, com copiar e abrir. */
export function MenuLinkCard({ onNotify }: { onNotify: (type: 'success' | 'error', message: string) => void }) {
  const url = `${window.location.origin}/cardapio`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      onNotify('success', 'Link copiado');
    } catch {
      onNotify('error', 'Não foi possível copiar. Selecione o link e copie manualmente.');
    }
  }

  return (
    <SettingsCard title="Cardápio online" icon={<BookOpen size={18} className="text-orange-500" />}>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        Página pública (sem login) com os produtos ativos, preços e o que acompanha. É atualizada sozinha quando você altera os produtos.
        Use o link num QR Code nas mesas ou envie pelo WhatsApp.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="flex-1 min-w-0 truncate rounded-lg bg-zinc-100 dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-800 dark:text-zinc-200">{url}</code>
        <Button variant="outline" size="sm" onClick={() => void copy()}><Copy size={14} /> Copiar</Button>
        <a href={url} target="_blank" rel="noopener noreferrer"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 px-3 text-sm font-medium text-white">
          <ExternalLink size={14} /> Abrir
        </a>
      </div>
    </SettingsCard>
  );
}
