import { type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  size?: 'md' | 'lg' | 'xl';
}

export function Modal({ open, title, onClose, children, wide, size = 'md' }: ModalProps) {
  if (!open) return null;
  // Portal no <body>: a janela aberta por último fica por cima das que já estavam abertas
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
      <div
        className={`bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full ${wide || size === 'xl' ? 'max-w-3xl' : size === 'lg' ? 'max-w-xl' : 'max-w-md'} max-h-[92dvh] flex flex-col min-w-0 animate-[modalIn_0.18s_ease-out]`}
      >
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 sm:py-4 border-b border-zinc-200 dark:border-zinc-700">
          <h2 className="min-w-0 truncate text-lg font-semibold text-zinc-900 dark:text-zinc-100">{title}</h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            aria-label="Fechar"
          >
            <X size={20} />
          </button>
        </div>
        <div className="overflow-y-auto overflow-x-hidden px-4 sm:px-5 py-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
