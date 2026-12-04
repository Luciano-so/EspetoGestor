import { supabase } from './supabase';

const MAX_PER_SESSION = 20;
const DEDUPE_MS = 30_000;

let sent = 0;
const recent = new Map<string, number>();

/** Envia o erro ao banco (sem nunca lançar outro erro nem travar a tela). */
export function reportError(error: unknown, context?: string): void {
  try {
    const err = error instanceof Error ? error : new Error(typeof error === 'string' ? error : JSON.stringify(error));
    const key = `${err.message}|${(err.stack ?? '').split('\n')[1] ?? ''}`;
    const now = Date.now();
    if (sent >= MAX_PER_SESSION || now - (recent.get(key) ?? 0) < DEDUPE_MS) return;
    recent.set(key, now);
    sent += 1;
    void supabase
      .rpc('log_client_error', {
        p_message: err.message || 'Erro sem mensagem',
        p_stack: err.stack ?? null,
        p_context: context ?? null,
        p_url: window.location.pathname,
        p_user_agent: navigator.userAgent,
      })
      .then(() => undefined, () => undefined);
  } catch {
    /* o relatório de erros nunca pode causar novos erros */
  }
}

/** Captura erros não tratados e promessas rejeitadas de toda a aplicação. */
export function installGlobalErrorHandlers(): void {
  window.addEventListener('error', (e) => reportError(e.error ?? e.message, 'window.error'));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason, 'unhandledrejection'));
}
