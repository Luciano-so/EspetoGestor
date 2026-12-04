import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Lock, WifiOff } from 'lucide-react';
import { AccountItems } from '../components/account/AccountItems';
import { RequestPanel } from '../components/account/RequestPanel';
import { useAccount } from '../components/account/useAccount';
import { Logo } from '../components/ui/Logo';
import { formatTime } from '../lib/format';
import { CODE_LENGTH, formatCode, isAccountEnabled, normalizeCode } from '../services/accountService';

const shell = 'min-h-screen bg-stone-100 text-zinc-900';

function Header({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header className="bg-zinc-950 text-white">
      <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-4">
        <Logo size={44} />
        <div className="min-w-0">
          <h1 className="truncate text-xl font-extrabold leading-tight">{title}</h1>
          {subtitle && <p className="text-xs text-zinc-300">{subtitle}</p>}
        </div>
      </div>
    </header>
  );
}

/** Aviso quando o estabelecimento não liberou a conta pelo celular. */
function Unavailable() {
  return (
    <div className={shell}>
      <Header title="Acompanhe sua conta" />
      <main className="mx-auto max-w-xl p-4">
        <div role="alert" className="rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-zinc-200">
          <Lock size={36} className="mx-auto mb-3 text-zinc-400" />
          <h2 className="text-lg font-bold text-zinc-900">Funcionalidade indisponível no momento</h2>
          <p className="mt-1 text-sm text-zinc-600">O acompanhamento da conta pelo celular não está disponível agora. Fale com o garçom para ver a conta ou pedir atendimento.</p>
        </div>
      </main>
    </div>
  );
}

/** Tela inicial: o cliente digita o código que o garçom informou (ou chega pelo QR Code direto na conta). */
function CodeForm({ initialError }: { initialError?: boolean }) {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const code = normalizeCode(text);
  function submit(e: FormEvent) { e.preventDefault(); if (code.length === CODE_LENGTH) navigate(`/conta/${code}`); }
  return (
    <div className={shell}>
      <Header title="Acompanhe sua conta" subtitle="Veja os itens e chame o garçom pelo celular" />
      <form onSubmit={submit} className="mx-auto max-w-xl space-y-4 p-4">
        {initialError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-700 ring-1 ring-red-200">Código inválido ou conta já encerrada. Confira os 6 números com o garçom.</p>}
        <label className="block">
          <span className="text-sm font-semibold text-zinc-700">Código da sua mesa</span>
          <input value={formatCode(code)} onChange={(e) => setText(e.target.value)} inputMode="numeric" pattern="[0-9]*" autoComplete="off" autoCorrect="off" spellCheck={false}
            maxLength={CODE_LENGTH} placeholder="000000" aria-label="Código da mesa"
            className="mt-1 h-16 w-full rounded-2xl border-2 border-zinc-300 bg-white px-4 text-center font-mono text-2xl font-black tracking-[0.5em] text-zinc-900 focus:border-orange-500 focus:outline-none" />
        </label>
        <button type="submit" disabled={code.length !== CODE_LENGTH} className="h-14 w-full rounded-2xl bg-orange-600 text-lg font-bold text-white disabled:opacity-40">Ver minha conta</button>
        <p className="text-center text-xs text-zinc-500">Você também pode escanear o QR Code que o garçom mostrar.</p>
      </form>
    </div>
  );
}

function AccountScreen({ code }: { code: string }) {
  const { state, busyKind, message, dismissMessage, request, cancel } = useAccount(code);

  if (state.phase === 'loading') return <div className={`${shell} flex items-center justify-center text-zinc-500`}><Loader2 className="mr-2 animate-spin" /> Carregando…</div>;
  if (state.phase === 'disabled') return <Unavailable />;
  if (state.phase === 'invalid') return <CodeForm initialError />;

  const { account, offline } = state;
  const { comanda } = account;
  return (
    <div className={`${shell} pb-10`}>
      <Header title={comanda.label} subtitle={`Aberta às ${formatTime(comanda.opened_at)}${comanda.status === 'awaiting_payment' ? ' · aguardando pagamento' : ''}`} />
      <main className="mx-auto max-w-xl space-y-4 p-4">
        {offline && <p role="status" className="flex items-center gap-2 rounded-xl bg-amber-100 px-3 py-2 text-sm font-medium text-amber-900"><WifiOff size={16} /> Sem conexão. Tentando de novo…</p>}
        {message && (
          <button type="button" onClick={dismissMessage} role="status"
            className={`w-full rounded-xl px-3 py-3 text-left text-sm font-medium ${message.type === 'success' ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-800'}`}>
            {message.text}
          </button>
        )}
        <RequestPanel requests={account.requests} busyKind={busyKind} onRequest={(k) => void request(k)} onCancel={(id) => void cancel(id)} />
        <AccountItems account={account} />
        <p className="text-center text-xs text-zinc-500">Os valores se atualizam sozinhos. Para pedir ou alterar itens, fale com o garçom.</p>
      </main>
    </div>
  );
}

/** Página pública da conta do cliente (/conta e /conta/:code). Somente leitura, mais as solicitações de atendimento. */
export function PublicAccountPage({ code }: { code?: string }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => { let alive = true; void isAccountEnabled().then((v) => { if (alive) setEnabled(v); }); return () => { alive = false; }; }, []);
  if (enabled === null) return <div className={`${shell} flex items-center justify-center text-zinc-500`}><Loader2 className="mr-2 animate-spin" /> Carregando…</div>;
  if (!enabled) return <Unavailable />;
  const normalized = normalizeCode(code ?? '');
  return normalized ? <AccountScreen code={normalized} /> : <CodeForm />;
}