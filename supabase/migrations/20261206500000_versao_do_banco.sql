/*
  Situação das migrations: lista as versões já aplicadas no banco (somente administradores),
  para a tela de Configurações mostrar o que está pendente.
*/
BEGIN;

CREATE OR REPLACE FUNCTION applied_migrations() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores'; END IF;
  RETURN coalesce((SELECT jsonb_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations), '[]'::jsonb);
END;
$$;
REVOKE EXECUTE ON FUNCTION applied_migrations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION applied_migrations() TO authenticated;

COMMIT;