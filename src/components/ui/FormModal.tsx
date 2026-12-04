import type { FormEvent, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from './Button';
import { Modal } from './Modal';

interface FormModalProps {
  title: string;
  /** Texto curto abaixo do título. */
  description?: ReactNode;
  size?: 'md' | 'lg' | 'xl';
  /** Salvando: bloqueia os botões e fechar a janela. */
  busy?: boolean;
  /** Mensagem de erro mostrada acima dos botões. */
  error?: string | null;
  submitLabel?: string;
  submitIcon?: ReactNode;
  submitVariant?: 'primary' | 'danger' | 'success';
  submitDisabled?: boolean;
  cancelLabel?: string;
  /** Ação extra no canto esquerdo do rodapé (ex.: Excluir). */
  leftAction?: ReactNode;
  onSubmit: () => void | Promise<void>;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Padrão de janela para cadastro, edição e ações com formulário.
 * Cabeçalho com título, corpo que rola, aviso de erro e rodapé fixo com Cancelar e a ação principal.
 * Enter envia o formulário e Esc fecha.
 */
export function FormModal({
  title, description, size = 'md', busy = false, error, submitLabel = 'Salvar', submitIcon, submitVariant = 'primary',
  submitDisabled = false, cancelLabel = 'Cancelar', leftAction, onSubmit, onClose, children,
}: FormModalProps) {
  const formId = `form-${title.replace(/\W+/g, '-').toLowerCase()}`;
  function handle(e: FormEvent) {
    e.preventDefault();
    if (!busy && !submitDisabled) void onSubmit();
  }
  const footer = (
    <>
      {leftAction && <div className="mr-auto">{leftAction}</div>}
      <Button variant="outline" onClick={onClose} disabled={busy}>{cancelLabel}</Button>
      <button type="submit" form={formId} disabled={busy || submitDisabled}
        className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium text-white shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
          submitVariant === 'danger' ? 'bg-red-600 hover:bg-red-700 focus-visible:ring-red-500'
            : submitVariant === 'success' ? 'bg-emerald-600 hover:bg-emerald-700 focus-visible:ring-emerald-500'
              : 'bg-orange-600 hover:bg-orange-700 focus-visible:ring-orange-500'}`}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : submitIcon} {submitLabel}
      </button>
    </>
  );
  return (
    <Modal open onClose={() => !busy && onClose()} title={title} description={description} size={size} footer={footer}>
      <form id={formId} onSubmit={handle} className="space-y-4">
        {children}
        {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">{error}</div>}
      </form>
    </Modal>
  );
}