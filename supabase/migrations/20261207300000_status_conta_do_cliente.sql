-- Permite à página pública saber, antes de pedir o código, se a conta do cliente está liberada.
CREATE OR REPLACE FUNCTION public_account_enabled() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT (value ->> 'enabled')::boolean FROM settings WHERE key = 'customer_account'), false);
$$;
REVOKE EXECUTE ON FUNCTION public_account_enabled() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_account_enabled() TO anon, authenticated;
