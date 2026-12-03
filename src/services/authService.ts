import { supabase } from '../lib/supabase';
import type { AppUser, UserRole } from '../lib/types';

export interface AuthState {
  user: AppUser | null;
  loading: boolean;
}

export async function signIn(emailOrUsername: string, password: string): Promise<AppUser> {
  let email = emailOrUsername.trim();

  // Allow signing in with a username instead of an email.
  // The username lookup runs before any session exists, so it goes through
  // a SECURITY DEFINER function instead of reading app_users directly.
  if (!email.includes('@')) {
    const { data: resolved, error: lookupError } = await supabase
      .rpc('lookup_login_email', { p_username: email });
    if (lookupError || !resolved) {
      throw new Error('Usuário não encontrado');
    }
    email = resolved;
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(translateAuthError(error.message));

  const profile = await ensureProfile(data.user.id, email);
  if (!profile.active) {
    await supabase.auth.signOut();
    throw new Error('Usuário inativo. Contate o administrador.');
  }
  return profile;
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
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

export async function ensureProfile(userId: string, email: string): Promise<AppUser> {
  const existing = await fetchProfile(userId);
  if (existing) return existing;

  // First user of the system becomes admin, rest become operators
  const { count } = await supabase.from('app_users').select('id', { count: 'exact', head: true });
  const role: UserRole = (count ?? 0) === 0 ? 'admin' : 'operator';
  const name = email.split('@')[0];

  const { data, error } = await supabase
    .from('app_users')
    .insert({ id: userId, name, email, username: name, role, active: true })
    .select()
    .single();
  if (error) throw new Error('Falha ao criar perfil do usuário: ' + error.message);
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

export async function createAppUser(input: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  active: boolean;
}): Promise<void> {
  // signUp replaces the current session when email confirmation is off,
  // so we save the admin session and restore it right after.
  const { data: current } = await supabase.auth.getSession();
  const adminSession = current.session;

  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
  });
  if (error) throw new Error(translateAuthError(error.message));
  if (!data.user) throw new Error('Não foi possível criar o usuário');

  const { error: profileError } = await supabase.from('app_users').insert({
    id: data.user.id,
    name: input.name,
    email: input.email,
    username: input.email.split('@')[0],
    role: input.role,
    active: input.active,
  });
  if (profileError) throw new Error('Erro ao criar perfil: ' + profileError.message);

  if (adminSession) {
    await supabase.auth.setSession(adminSession);
  }
}

export async function updateUser(
  id: string,
  updates: Partial<Pick<AppUser, 'name' | 'role' | 'active' | 'username'>>,
): Promise<void> {
  const { error } = await supabase.from('app_users').update(updates).eq('id', id);
  if (error) throw new Error('Erro ao atualizar usuário: ' + error.message);
}

export async function updateOwnPassword(newPassword: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error('Erro ao alterar senha: ' + error.message);
}

function translateAuthError(message: string): string {
  if (message.includes('Invalid login credentials')) return 'E-mail ou senha inválidos';
  if (message.includes('already registered')) return 'Já existe uma conta com este e-mail';
  if (message.includes('Password')) return 'A senha deve ter pelo menos 6 caracteres';
  if (message.includes('Database error')) return 'Erro de banco de dados. Tente novamente em instantes.';
  return message;
}
