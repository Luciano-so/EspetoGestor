import { WifiOff } from 'lucide-react';
import { AccountItems } from './AccountItems';
import { RequestPanel } from './RequestPanel';
import type { AccountState, useAccount } from './useAccount';

type AccountHook = ReturnType<typeof useAccount>;

/** Conteúdo da conta do cliente (sem cabeçalho): chamados, itens e totais. Usado na página da conta e na aba "Minha conta" da mesa. */
export function AccountBody({ acc }: { acc: AccountHook }) {
  const state: AccountState = acc.state;
  if (state.phase === 'loading') return <p className="py-10 text-center text-sm text-zinc-500">Carregando a conta…</p>;
  if (state.phase === 'error') return <p className="flex items-center justify-center gap-2 py-10 text-sm text-zinc-600"><WifiOff size={16} /> Sem conexão. Tentando de novo…</p>;
  if (state.phase === 'disabled') return <p className="py-10 text-center text-sm text-zinc-600">O acompanhamento da conta pelo celular não está disponível no momento. Fale com o garçom.</p>;
  if (state.phase === 'invalid') return <p className="py-10 text-center text-sm text-zinc-600">Esta conta não está mais aberta.</p>;
  const { account, offline } = state;
  return (
    <div className="space-y-4">
      {offline && <p role="status" className="flex items-center gap-2 rounded-xl bg-amber-100 px-3 py-2 text-sm font-medium text-amber-900"><WifiOff size={16} /> Sem conexão. Tentando de novo…</p>}
      {acc.message && (
        <button type="button" onClick={acc.dismissMessage} role="status"
          className={`w-full rounded-xl px-3 py-3 text-left text-sm font-medium ${acc.message.type === 'success' ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-800'}`}>
          {acc.message.text}
        </button>
      )}
      <RequestPanel requests={account.requests} features={account.features} busyKind={acc.busyKind} onRequest={(k) => void acc.request(k)} onCancel={(id) => void acc.cancel(id)} />
      <AccountItems account={account} />
      <p className="text-center text-xs text-zinc-500">Os valores se atualizam sozinhos. Para alterar itens, fale com o garçom.</p>
    </div>
  );
}