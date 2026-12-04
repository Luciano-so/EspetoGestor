import { useCallback, useEffect, useRef, useState } from 'react';
import { cancelRequest, fetchAccount, requestService, type Account } from '../../services/accountService';
import type { RequestKind } from '../../lib/serviceRequests';

export type AccountState =
  | { phase: 'loading' }
  | { phase: 'invalid' }
  | { phase: 'disabled' }
  | { phase: 'ready'; account: Account; offline: boolean };

const POLL_MS = 4000;

/** Conta do cliente: atualiza sozinha a cada poucos segundos (e ao voltar para a aba) e executa as solicitações. */
export function useAccount(code: string) {
  const [state, setState] = useState<AccountState>({ phase: 'loading' });
  const [busyKind, setBusyKind] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const account = await fetchAccount(code);
      if (!alive.current) return;
      setState(account ? { phase: 'ready', account, offline: false } : { phase: 'invalid' });
    } catch (err) {
      if (!alive.current) return;
      if (err instanceof Error && /não está disponível/.test(err.message)) { setState({ phase: 'disabled' }); return; }
      // Mantém o que já estava na tela e avisa que a conexão falhou
      setState((s) => (s.phase === 'ready' ? { ...s, offline: true } : { phase: 'invalid' }));
    }
  }, [code]);

  useEffect(() => {
    alive.current = true;
    setState({ phase: 'loading' });
    void load();
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive.current = false; window.clearInterval(poll); document.removeEventListener('visibilitychange', onVisible); };
  }, [load]);

  async function run(key: string, action: () => Promise<void>, success: string) {
    setBusyKind(key);
    setMessage(null);
    try {
      await action();
      setMessage({ type: 'success', text: success });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Não foi possível concluir' });
    } finally {
      setBusyKind(null);
      void load();
    }
  }

  return {
    state, busyKind, message, dismissMessage: () => setMessage(null),
    request: (kind: RequestKind) => run(kind, () => requestService(code, kind), kind === 'waiter' ? 'Garçom chamado. Já já ele chega!' : 'Conta solicitada. O garçom vai até você.'),
    cancel: (id: string) => run(`cancel-${id}`, () => cancelRequest(code, id), 'Solicitação cancelada'),
  };
}
