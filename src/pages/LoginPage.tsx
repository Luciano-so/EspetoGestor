import { useState, type FormEvent } from 'react';
import { Flame, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { signIn } = useAuth();
  const [emailOrUsername, setEmailOrUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!emailOrUsername.trim() || !password) {
      setError('Informe o usuário/e-mail e a senha');
      return;
    }
    setLoading(true);
    try {
      await signIn(emailOrUsername, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao entrar');
    } finally {
      setLoading(false);
    }
  }

  const canSubmit = emailOrUsername.trim() !== '' && password !== '' && !loading;
  const display = { fontFamily: "'Barlow Condensed', sans-serif" };
  const inputCls =
    'w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 transition-colors';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row" style={{ fontFamily: "'Barlow', sans-serif" }}>
      {/* Painel esquerdo */}
      <aside
        className="relative lg:w-1/2 flex flex-col justify-between p-8 lg:p-12 text-white overflow-hidden"
        style={{
          background:
            'radial-gradient(ellipse 60% 45% at 50% 0%, rgba(154,52,18,0.55), transparent 70%), #100c0a',
        }}
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-orange-500 to-orange-600 flex items-center justify-center">
            <Flame size={20} className="text-white" />
          </div>
          <span className="text-2xl font-bold" style={display}>EspetoGestor</span>
        </div>

        <div className="my-12 lg:my-0 max-w-md">
          <h1 className="text-4xl lg:text-5xl font-bold leading-tight" style={display}>
            Mesas, comandas, caixa e estoque <span className="text-orange-500">na brasa.</span>
          </h1>
          <p className="mt-4 text-lg text-zinc-300">
            Abra a mesa, lance os espetinhos, feche a conta. O resto o sistema faz.
          </p>
        </div>

        <p className="hidden lg:block text-sm text-zinc-500">Gestão simples para espetarias</p>
      </aside>

      {/* Painel direito */}
      <main className="flex-1 bg-stone-100 flex items-center justify-center p-8">
        <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-5">
          <div>
            <h2 className="text-3xl font-bold text-zinc-900" style={display}>Entrar</h2>
            <p className="text-sm text-zinc-500 mt-1">Use seu usuário ou e-mail e senha.</p>
          </div>

          <label className="block">
            <span className="block text-sm font-medium text-zinc-800 mb-1.5">Usuário ou e-mail</span>
            <input
              type="text"
              value={emailOrUsername}
              onChange={(e) => setEmailOrUsername(e.target.value)}
              autoComplete="username"
              className={inputCls}
            />
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-zinc-800 mb-1.5">Senha</span>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                className={`${inputCls} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-800"
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2.5 text-sm text-red-600">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={!canSubmit}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-orange-600 hover:bg-orange-700 py-3 text-base font-semibold text-white shadow-sm transition-colors disabled:bg-orange-300 disabled:cursor-not-allowed"
          >
            {loading && <Loader2 size={16} className="animate-spin" />}
            Entrar
          </button>
        </form>
      </main>
    </div>
  );
}
