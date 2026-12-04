// Login por usuário (ou e-mail) + senha.
// O e-mail real nunca é devolvido ao navegador: o servidor resolve o usuário,
// autentica e retorna apenas a sessão (ou um erro genérico).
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

const MAX_FAILURES = Number(Deno.env.get('LOGIN_MAX_FAILURES') ?? 8);
const WINDOW_MIN = Number(Deno.env.get('LOGIN_WINDOW_MINUTES') ?? 10);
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

  // Limite de tentativas: muitas falhas recentes para o mesmo login bloqueiam temporariamente.
  const since = new Date(Date.now() - WINDOW_MIN * 60_000).toISOString();
  const { count: failures } = await admin.from('user_access_logs').select('id', { count: 'exact', head: true })
    .eq('event', 'login_failed').eq('login', login).gte('created_at', since);
  if ((failures ?? 0) >= MAX_FAILURES) return json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' }, 429);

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
  if (error || !data.session) {
    // O próprio servidor registra a falha (não depende do navegador) e alimenta o limite de tentativas.
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || null;
    await admin.from('user_access_logs').insert({
      login: login.slice(0, 80),
      event: 'login_failed',
      ip,
      user_agent: (req.headers.get('user-agent') ?? '').slice(0, 400) || null,
    });
    return json({ error: GENERIC_ERROR }, 401);
  }

  const { data: profile } = await admin.from('app_users').select('active').eq('id', data.user.id).maybeSingle();
  if (!profile?.active) return json({ error: 'Usuário inativo. Contate o administrador.' }, 403);

  return json({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
});
