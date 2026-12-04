/*
  Chave nas configurações para liberar (ou não) a conta do cliente por código e os chamados de atendimento.
  Começa desligada. Com ela desligada, as funções públicas recusam qualquer consulta.
*/
BEGIN;

INSERT INTO settings (key, value) VALUES ('customer_account', '{"enabled": false}'::jsonb)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION _comanda_by_code(p_code text) RETURNS comandas
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_code text := regexp_replace(coalesce(p_code, ''), '[^0-9]', '', 'g');
  v_c comandas;
BEGIN
  IF NOT coalesce((SELECT (value ->> 'enabled')::boolean FROM settings WHERE key = 'customer_account'), false) THEN
    RAISE EXCEPTION 'O acompanhamento da conta pelo celular não está disponível neste estabelecimento.';
  END IF;
  IF (SELECT count(*) FROM access_failures WHERE at > now() - interval '1 minute') >= 20 THEN
    RAISE EXCEPTION 'Muitas tentativas. Aguarde um minuto e tente de novo.';
  END IF;
  IF length(v_code) = 6 THEN
    SELECT * INTO v_c FROM comandas WHERE access_code = v_code AND status IN ('open', 'awaiting_payment');
    IF FOUND THEN RETURN v_c; END IF;
  END IF;
  DELETE FROM access_failures WHERE at < now() - interval '1 hour';
  INSERT INTO access_failures DEFAULT VALUES;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION _comanda_by_code(text) FROM PUBLIC, anon, authenticated;

COMMIT;
