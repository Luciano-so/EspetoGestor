/*
  Log de acessos de usuários
    - user_access_logs: entrada, saída e tentativas de login com falha (quem, quando, IP, aparelho)
    - log_access(event, user_agent): usuário autenticado registra 'login' / 'logout' / 'session_resumed'
    - log_failed_login(login, user_agent): chamado sem sessão; limitado para evitar abuso
    - Leitura só para administradores; ninguém altera nem apaga pelo app
*/
BEGIN;

CREATE TABLE IF NOT EXISTS user_access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
  user_name text,
  login text,
  event text NOT NULL CHECK (event IN ('login', 'logout', 'login_failed', 'session_resumed')),
  ip text,
  user_agent text,
  device text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_access_logs_created_idx ON user_access_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS user_access_logs_user_idx ON user_access_logs (user_id, created_at DESC);

ALTER TABLE user_access_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_access_logs_admin_select ON user_access_logs;
CREATE POLICY user_access_logs_admin_select ON user_access_logs FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM app_users WHERE id = auth.uid() AND role = 'admin' AND active));

CREATE OR REPLACE FUNCTION access_request_ip() RETURNS text
LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE
  v_h json;
BEGIN
  BEGIN
    v_h := current_setting('request.headers', true)::json;
  EXCEPTION WHEN others THEN RETURN NULL; END;
  IF v_h IS NULL THEN RETURN NULL; END IF;
  RETURN left(trim(split_part(coalesce(v_h->>'cf-connecting-ip', v_h->>'x-real-ip', v_h->>'x-forwarded-for', ''), ',', 1)), 64);
END;
$$;

CREATE OR REPLACE FUNCTION access_device(p_ua text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_ua IS NULL OR p_ua = '' THEN NULL
    ELSE
      CASE WHEN p_ua ~* 'iphone|ipad' THEN 'iOS'
           WHEN p_ua ~* 'android' THEN 'Android'
           WHEN p_ua ~* 'windows' THEN 'Windows'
           WHEN p_ua ~* 'mac os' THEN 'Mac'
           WHEN p_ua ~* 'linux' THEN 'Linux'
           ELSE 'Outro' END
      || ' · ' ||
      CASE WHEN p_ua ~* 'edg/' THEN 'Edge'
           WHEN p_ua ~* 'opr/|opera' THEN 'Opera'
           WHEN p_ua ~* 'samsungbrowser' THEN 'Samsung Internet'
           WHEN p_ua ~* 'firefox|fxios' THEN 'Firefox'
           WHEN p_ua ~* 'chrome|crios' THEN 'Chrome'
           WHEN p_ua ~* 'safari' THEN 'Safari'
           ELSE 'Navegador' END
      || CASE WHEN p_ua ~* 'mobile|iphone|android' THEN ' (celular)' ELSE '' END
  END;
$$;

CREATE OR REPLACE FUNCTION log_access(p_event text, p_user_agent text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_user app_users;
  v_ua text := left(p_user_agent, 400);
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Sessão inválida'; END IF;
  IF p_event NOT IN ('login', 'logout', 'session_resumed') THEN RAISE EXCEPTION 'Evento inválido'; END IF;
  SELECT * INTO v_user FROM app_users WHERE id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  -- Retomada de sessão (app reaberto): no máximo um registro a cada 30 min por usuário
  IF p_event = 'session_resumed' AND EXISTS (
    SELECT 1 FROM user_access_logs WHERE user_id = v_uid AND event IN ('login', 'session_resumed')
      AND created_at > now() - interval '30 minutes') THEN
    RETURN;
  END IF;
  INSERT INTO user_access_logs (user_id, user_name, login, event, ip, user_agent, device)
  VALUES (v_uid, v_user.name, coalesce(v_user.username, v_user.email), p_event, access_request_ip(), v_ua, access_device(v_ua));
END;
$$;
REVOKE EXECUTE ON FUNCTION log_access(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION log_access(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION log_failed_login(p_login text, p_user_agent text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_login text := lower(left(trim(coalesce(p_login, '')), 80));
  v_ip text := access_request_ip();
  v_ua text := left(p_user_agent, 400);
  v_user app_users;
BEGIN
  IF v_login = '' THEN RETURN; END IF;
  -- Limite contra abuso: no máximo 30 registros de falha por IP (ou no total, sem IP) em 10 minutos
  IF (SELECT count(*) FROM user_access_logs WHERE event = 'login_failed'
        AND created_at > now() - interval '10 minutes'
        AND (v_ip IS NULL OR ip = v_ip)) >= 30 THEN
    RETURN;
  END IF;
  SELECT * INTO v_user FROM app_users WHERE lower(username) = v_login OR lower(email) = v_login LIMIT 1;
  INSERT INTO user_access_logs (user_id, user_name, login, event, ip, user_agent, device)
  VALUES (v_user.id, v_user.name, v_login, 'login_failed', v_ip, v_ua, access_device(v_ua));
END;
$$;
REVOKE EXECUTE ON FUNCTION log_failed_login(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION log_failed_login(text, text) TO anon, authenticated;

INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('20261205400000','log_acessos', ARRAY[]::text[]) ON CONFLICT (version) DO NOTHING;
COMMIT;
