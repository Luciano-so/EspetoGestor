import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastState {
  type: 'success' | 'error' | 'info';
  message: string;
}

const styles: Record<ToastState['type'], string> = {
  success: 'bg-emerald-600 text-white',
  error: 'bg-red-600 text-white',
  info: 'bg-zinc-800 text-white dark:bg-zinc-700',
};

const icons: Record<ToastState['type'], typeof Info> = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

export function Toast({ toast, onClose }: { toast: ToastState; onClose: () => void }) {
  const Icon = icons[toast.type];
  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-full max-w-sm px-4 animate-[toastIn_0.25s_ease-out]">
      <div className={`flex items-center gap-3 rounded-xl px-4 py-3 shadow-xl ${styles[toast.type]}`}>
        <Icon size={20} className="shrink-0" />
        <span className="text-sm flex-1 leading-snug">{toast.message}</span>
        <button onClick={onClose} className="shrink-0 opacity-70 hover:opacity-100" aria-label="Fechar aviso">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
