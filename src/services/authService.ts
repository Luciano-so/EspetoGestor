import { supabase } from '../lib/supabase';
import type { AppUser, UserRole } from '../lib/types';

export interface AuthState {
  user: AppUser | null;
  loading: boolean;
}

export async function signIn(login: string, password: string): Promise<AppUser> {
  // A autenticação por usuário acontece no servidor (Edge Function "login"),
  // que nunca expõe o e-mail interno: devolve só a sessão ou um erro genérico.
  const { data, error } = await supabase.functions.invoke<{ access_token?: string; refresh_token?: string; error?: string }>(
    'login',
    { body: { login: login.trim(), password } },
  );
  if (error || !data?.access_token || !data.refresh_token) {
    // A falha é registrada pela própria Edge Function.
    throw new Error(await functionErrorMessage(error, data?.error ?? 'Usuário ou senha inválidos'));
  }
  const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
  });
  if (sessionError || !sessionData.user) throw new Error('Não foi possível iniciar a sessão');

  const profile = await fetchProfile(sessionData.user.id);
  if (!profile || !profile.active) {
    await supabase.auth.signOut();
    void logFailedLogin(login);
    throw new Error('Usuário inativo. Contate o administrador.');
  }
  await logAccess('login');
  return profile;
}

export async function signOut(): Promise<void> {
  await logAccess('logout');
  await supabase.auth.signOut();
}

// ---------- Log de acessos ----------
export type AccessEvent = 'login' | 'logout' | 'login_failed' | 'session_resumed';

export const ACCESS_EVENT_LABELS: Record<AccessEvent, string> = {
  login: 'Entrou',
  logout: 'Saiu',
  login_failed: 'Falha no login',
  session_resumed: 'Retomou sessão',
};

export interface AccessLog {
  id: string;
  user_id: string | null;
  user_name: string | null;
  login: string | null;
  event: AccessEvent;
  ip: string | null;
  user_agent: string | null;
  device: string | null;
  created_at: string;
}

/** Registra entrada/saída; nunca bloqueia o login se o log falhar. */
export async function logAccess(event: 'login' | 'logout' | 'session_resumed'): Promise<void> {
  try {
    await supabase.rpc('log_access', { p_event: event, p_user_agent: navigator.userAgent });
  } catch { /* log é auxiliar */ }
}

async function logFailedLogin(login: string): Promise<void> {
  try {
    await supabase.rpc('log_failed_login', { p_login: login, p_user_agent: navigator.userAgent });
  } catch { /* log é auxiliar */ }
}

export async function listAccessLogs(filters: { userId?: string; event?: AccessEvent | ''; from?: string; to?: string; limit?: number }): Promise<AccessLog[]> {
  let q = supabase.from('user_access_logs').select('*').order('created_at', { ascending: false }).limit(filters.limit ?? 300);
  if (filters.userId) q = q.eq('user_id', filters.userId);
  if (filters.event) q = q.eq('event', filters.event);
  if (filters.from) q = q.gte('created_at', filters.from);
  if (filters.to) q = q.lt('created_at', filters.to);
  const { data, error } = await q;
  if (error) throw new Error('Erro ao carregar log de acessos: ' + error.message);
  return (data ?? []) as AccessLog[];
}

export async function fetchProfile(userId: string): Promise<AppUser | null> {
  const { data, error } = await supabase
    .from('app_users')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) return null;
  return data;
}

export async function listUsers(): Promise<AppUser[]> {
  const { data, error } = await supabase
    .from('app_users')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw new Error('Erro ao carregar usuários: ' + error.message);
  return data ?? [];
}

async function adminUsers(body: Record<string, unknown>): Promise<void> {
  const { data, error } = await supabase.functions.invoke<{ error?: string }>('admin-users', { body });
  if (error || data?.error) throw new Error(await functionErrorMessage(error, data?.error ?? 'Erro ao salvar usuário'));
}

export async function createAppUser(input: {
  name: string;
  username: string;
  email?: string;
  password: string;
  role: UserRole;
  active: boolean;
}): Promise<void> {
  await adminUsers({ action: 'create', ...input });
}

export async function updateUser(
  id: string,
  updates: Partial<Pick<AppUser, 'name' | 'role' | 'active' | 'username'>>,
): Promise<void> {
  await adminUsers({ action: 'update', id, ...updates });
}

export async function setUserPassword(id: string, password: string): Promise<void> {
  await adminUsers({ action: 'set_password', id, password });
}

/** Lê a mensagem de erro devolvida pela Edge Function (corpo JSON { error }). */
async function functionErrorMessage(error: unknown, fallback: string): Promise<string> {
  const ctx = (error as { context?: Response } | null)?.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.clone().json();
      if (body?.error) return String(body.error);
    } catch { /* corpo não é JSON */ }
  }
  return fallback;
}

export async function updateOwnPassword(newPassword: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error('Erro ao alterar senha: ' + error.message);
}
