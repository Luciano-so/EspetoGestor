// Login por usuário (ou e-mail) + senha.
// O e-mail real nunca é devolvido ao navegador: o servidor resolve o usuário,
// autentica e retorna apenas a sessão (ou um erro genérico).
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

const GENERIC_ERROR = 'Usuário ou senha inválidos';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);

  let login = '';
  let password = '';
  try {
    const body = await req.json();
    login = String(body.login ?? '').trim().toLowerCase();
    password = String(body.password ?? '');
  } catch {
    return json({ error: 'Requisição inválida' }, 400);
  }
  if (!login || !password) return json({ error: GENERIC_ERROR }, 401);

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  let email = login;
  if (!login.includes('@')) {
    const { data } = await admin
      .from('app_users')
      .select('email, active')
      .eq('username', login)
      .maybeSingle();
    if (!data?.email || !data.active) return json({ error: GENERIC_ERROR }, 401);
    email = data.email;
  }

  const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } });
  const { data, error } = await anon.auth.signInWithPassword({ email, password });
  if (error || !data.session) return json({ error: GENERIC_ERROR }, 401);

  const { data: profile } = await admin.from('app_users').select('active').eq('id', data.user.id).maybeSingle();
  if (!profile?.active) return json({ error: 'Usuário inativo. Contate o administrador.' }, 403);

  return json({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
});
