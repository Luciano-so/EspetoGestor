// Gestão de usuários (somente administradores ativos).
// Ações: create, update, set_password.
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const corsHeaders = {
  // Defina ALLOWED_ORIGIN (ex.: https://app.seudominio.com) nos secrets da função para restringir o acesso.
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

const USERNAME_RE = /^[a-z0-9._-]{3,30}$/;
const LOGIN_DOMAIN = 'usuarios.espetogestor.local';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  // Quem está chamando precisa ser admin ativo.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller?.user) return json({ error: 'Não autenticado' }, 401);
  const { data: callerProfile } = await admin
    .from('app_users').select('role, active').eq('id', caller.user.id).maybeSingle();
  if (callerProfile?.role !== 'admin' || !callerProfile.active) {
    return json({ error: 'Apenas administradores podem gerenciar usuários' }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Requisição inválida' }, 400);
  }

  const action = String(body.action ?? '');
  const str = (k: string) => (body[k] == null ? '' : String(body[k]).trim());

  if (action === 'create') {
    const name = str('name');
    const username = str('username').toLowerCase();
    const password = String(body.password ?? '');
    const role = str('role') === 'admin' ? 'admin' : 'operator';
    const email = str('email').toLowerCase() || `${username}@${LOGIN_DOMAIN}`;
    if (!name) return json({ error: 'Informe o nome' }, 400);
    if (!USERNAME_RE.test(username)) {
      return json({ error: 'Usuário deve ter 3 a 30 caracteres: letras minúsculas, números, ponto, hífen ou _' }, 400);
    }
    if (password.length < 6) return json({ error: 'A senha deve ter pelo menos 6 caracteres' }, 400);

    const { data: exists } = await admin.from('app_users').select('id').eq('username', username).maybeSingle();
    if (exists) return json({ error: 'Já existe um usuário com este nome de login' }, 409);

    const { data: created, error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { name, username },
    });
    if (error || !created.user) {
      const msg = error?.message ?? '';
      return json({ error: msg.includes('already') ? 'Já existe uma conta com este e-mail' : 'Erro ao criar usuário: ' + msg }, 400);
    }

    const { error: profileError } = await admin.from('app_users').upsert({
      id: created.user.id, name, username, email, role, active: body.active !== false,
    });
    if (profileError) {
      await admin.auth.admin.deleteUser(created.user.id);
      return json({ error: 'Erro ao criar perfil: ' + profileError.message }, 400);
    }
    return json({ id: created.user.id });
  }

  const id = str('id');
  if (!id) return json({ error: 'Usuário não informado' }, 400);

  if (action === 'set_password') {
    const password = String(body.password ?? '');
    if (password.length < 6) return json({ error: 'A senha deve ter pelo menos 6 caracteres' }, 400);
    const { error } = await admin.auth.admin.updateUserById(id, { password });
    if (error) return json({ error: 'Erro ao alterar senha: ' + error.message }, 400);
    return json({ ok: true });
  }

  if (action === 'update') {
    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) {
      if (!str('name')) return json({ error: 'Informe o nome' }, 400);
      updates.name = str('name');
    }
    if (body.username !== undefined) {
      const username = str('username').toLowerCase();
      if (!USERNAME_RE.test(username)) return json({ error: 'Nome de login inválido' }, 400);
      const { data: other } = await admin.from('app_users').select('id').eq('username', username).neq('id', id).maybeSingle();
      if (other) return json({ error: 'Já existe um usuário com este nome de login' }, 409);
      updates.username = username;
    }
    if (body.role !== undefined) updates.role = str('role') === 'admin' ? 'admin' : 'operator';
    if (body.active !== undefined) updates.active = body.active === true;

    if (id === caller.user.id && (updates.active === false || updates.role === 'operator')) {
      return json({ error: 'Você não pode remover seu próprio acesso de administrador' }, 400);
    }
    updates.updated_at = new Date().toISOString();
    const { error } = await admin.from('app_users').update(updates).eq('id', id);
    if (error) return json({ error: 'Erro ao atualizar usuário: ' + error.message }, 400);
    return json({ ok: true });
  }

  return json({ error: 'Ação inválida' }, 400);
});
