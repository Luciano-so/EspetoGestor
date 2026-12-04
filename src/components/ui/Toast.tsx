import { useEffect, useRef } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastState {
  type: 'success' | 'error' | 'info';
  message: string;
  /** Botão opcional no aviso (ex.: "Desfazer"). O aviso fica visível por mais tempo. */
  action?: { label: string; onClick: () => void };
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

/** Tempo em tela: erros ficam mais; avisos com botão ficam o bastante para dar tempo de tocar. */
const duration = (t: ToastState) => (t.action ? 8000 : t.type === 'error' ? 7000 : 4000);

export function Toast({ toast, onClose }: { toast: ToastState; onClose: () => void }) {
  const Icon = icons[toast.type];
  // onClose costuma mudar a cada renderização: guardamos numa ref para o tempo não reiniciar
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const id = window.setTimeout(() => closeRef.current(), duration(toast));
    return () => window.clearTimeout(id);
  }, [toast]);

  return (
    <div role={toast.type === 'error' ? 'alert' : 'status'} className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-full max-w-sm px-4 animate-[toastIn_0.25s_ease-out]">
      <div className={`flex items-center gap-3 rounded-xl px-4 py-3 shadow-xl ${styles[toast.type]}`}>
        <Icon size={20} className="shrink-0" />
        <span className="text-sm flex-1 leading-snug">{toast.message}</span>
        {toast.action && (
          <button type="button" onClick={() => { toast.action?.onClick(); onClose(); }}
            className="shrink-0 rounded-lg bg-white/20 hover:bg-white/30 px-3 py-2 text-sm font-bold">
            {toast.action.label}
          </button>
        )}
        <button type="button" onClick={onClose} className="shrink-0 p-1 opacity-70 hover:opacity-100" aria-label="Fechar aviso">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
