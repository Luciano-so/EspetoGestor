/*
  Registro de erros do navegador (observabilidade).
    - client_errors: mensagem, pilha, página e aparelho; só administradores leem
    - log_client_error(): gravação por função, com limite global para evitar abuso
*/
BEGIN;

CREATE TABLE IF NOT EXISTS client_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
  message text NOT NULL,
  stack text,
  context text,
  url text,
  user_agent text
);
CREATE INDEX IF NOT EXISTS client_errors_created_idx ON client_errors (created_at DESC);
ALTER TABLE client_errors ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS client_errors_admin_select ON client_errors;
CREATE POLICY client_errors_admin_select ON client_errors FOR SELECT TO authenticated USING (is_admin());
DROP POLICY IF EXISTS client_errors_admin_delete ON client_errors;
CREATE POLICY client_errors_admin_delete ON client_errors FOR DELETE TO authenticated USING (is_admin());
GRANT SELECT, DELETE ON client_errors TO authenticated;

CREATE OR REPLACE FUNCTION log_client_error(p_message text, p_stack text DEFAULT NULL, p_context text DEFAULT NULL,
                                           p_url text DEFAULT NULL, p_user_agent text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(trim(p_message), '') = '' THEN RETURN; END IF;
  -- Limite global: no máximo 100 registros a cada 10 minutos
  IF (SELECT count(*) FROM client_errors WHERE created_at > now() - interval '10 minutes') >= 100 THEN RETURN; END IF;
  INSERT INTO client_errors (user_id, message, stack, context, url, user_agent)
  VALUES (auth.uid(), left(p_message, 500), left(p_stack, 4000), left(p_context, 200), left(p_url, 300), left(p_user_agent, 300));
END;
$$;
REVOKE EXECUTE ON FUNCTION log_client_error(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION log_client_error(text, text, text, text, text) TO anon, authenticated;

COMMIT;