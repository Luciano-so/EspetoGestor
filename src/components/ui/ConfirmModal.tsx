import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from './Button';
import { Modal } from './Modal';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirmação padrão do sistema (no lugar do confirm() do navegador). */
export function ConfirmModal({ open, title, children, confirmLabel = 'Confirmar', danger, busy, onConfirm, onCancel }: ConfirmModalProps) {
  return (
    <Modal open={open} onClose={() => !busy && onCancel()} title={title}>
      <div className="space-y-4">
        <div className="text-sm text-zinc-600 dark:text-zinc-300">{children}</div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel} disabled={busy}>Cancelar</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy}>
            {busy && <Loader2 size={16} className="animate-spin" />} {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
