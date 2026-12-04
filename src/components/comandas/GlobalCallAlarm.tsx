import { BellRing } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useServiceRequests } from './useServiceRequests';

/** Fora da tela de comandas: mantém o alarme tocando e mostra uma faixa para ir atender. */
export function GlobalCallAlarm() {
  const { pendingCount } = useServiceRequests(() => undefined);
  if (pendingCount === 0) return null;
  return (
    <Link to="/comandas" role="alert" className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-md animate-pulse items-center gap-2 rounded-xl bg-red-600 px-4 py-3 text-sm font-bold text-white shadow-lg print:hidden">
      <BellRing size={18} /> {pendingCount === 1 ? 'Um cliente está chamando' : `${pendingCount} clientes estão chamando`}
      <span className="ml-auto rounded-lg bg-white/20 px-2.5 py-1 text-xs">Atender</span>
    </Link>
  );
}
