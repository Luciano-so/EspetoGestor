/*
  Código da conta do cliente com 6 dígitos (fácil de falar e digitar).
  Como o espaço de códigos é pequeno, o código só vale enquanto a comanda está em uso (poucas ao mesmo tempo)
  e há limite de tentativas erradas: depois de 20 erros em 1 minuto, as consultas ficam bloqueadas até esfriar.
*/
BEGIN;

CREATE OR REPLACE FUNCTION gen_access_code() RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  v text;
BEGIN
  LOOP
    v := lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint % 1000000)::text, 6, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM comandas WHERE access_code = v);
  END LOOP;
  RETURN v;
END;
$$;

-- Comandas em uso passam a ter o código novo
UPDATE comandas SET access_code = gen_access_code() WHERE status IN ('open', 'awaiting_payment');

CREATE TABLE IF NOT EXISTS access_failures (at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS access_failures_at_idx ON access_failures (at);
ALTER TABLE access_failures ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION _comanda_by_code(p_code text) RETURNS comandas
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_code text := regexp_replace(coalesce(p_code, ''), '[^0-9]', '', 'g');
  v_c comandas;
BEGIN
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

-- Volátil: registra as tentativas erradas
CREATE OR REPLACE FUNCTION public_account(p_code text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_c comandas;
  v_number int;
BEGIN
  v_c := _comanda_by_code(p_code);
  IF v_c.id IS NULL THEN RETURN NULL; END IF;
  SELECT number INTO v_number FROM dining_tables WHERE id = v_c.table_id;
  RETURN jsonb_build_object(
    'comanda', jsonb_build_object(
      'label', coalesce(v_c.label, 'Mesa ' || v_number::text),
      'table_number', v_number,
      'status', v_c.status,
      'opened_at', v_c.opened_at,
      'service_fee_enabled', v_c.service_fee_enabled,
      'service_fee_percent', v_c.service_fee_percent,
      'delivery_fee', v_c.delivery_fee,
      'discount_amount', v_c.discount_amount
    ),
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.product_name, 'quantity', i.quantity, 'unit_price', i.unit_price, 'total', i.total,
        'option', i.option_label, 'notes', i.notes, 'description', i.item_description, 'sides', i.sides,
        'takeaway', i.takeaway, 'courtesy', i.is_courtesy, 'status', i.prep_status
      ) ORDER BY i.created_at)
      FROM comanda_items i WHERE i.comanda_id = v_c.id AND i.prep_status NOT IN ('draft', 'cancelled')), '[]'::jsonb),
    'requests', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', r.id, 'kind', r.kind, 'status', r.status, 'created_at', r.created_at, 'started_at', r.started_at,
        'done_at', r.done_at, 'cancelled_at', r.cancelled_at, 'cancelled_by_role', r.cancelled_by_role
      ) ORDER BY r.created_at DESC)
      FROM (SELECT * FROM service_requests WHERE comanda_id = v_c.id ORDER BY created_at DESC LIMIT 8) r), '[]'::jsonb)
  );
END;
$$;

-- Código errado devolve {"invalid": true} em vez de erro, para a tentativa ficar registrada
CREATE OR REPLACE FUNCTION public_account_request(p_code text, p_kind text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_c comandas;
  v_id uuid;
BEGIN
  IF p_kind NOT IN ('waiter', 'bill') THEN RAISE EXCEPTION 'Tipo de solicitação inválido'; END IF;
  v_c := _comanda_by_code(p_code);
  IF v_c.id IS NULL THEN RETURN jsonb_build_object('invalid', true); END IF;
  INSERT INTO service_requests (comanda_id, kind) VALUES (v_c.id, p_kind)
  ON CONFLICT (comanda_id, kind) WHERE status IN ('pending', 'in_progress') DO NOTHING
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('created', v_id IS NOT NULL);
END;
$$;

DROP FUNCTION IF EXISTS public_account_cancel_request(text, uuid);
CREATE FUNCTION public_account_cancel_request(p_code text, p_request_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_c comandas;
  v_status text;
BEGIN
  v_c := _comanda_by_code(p_code);
  IF v_c.id IS NULL THEN RETURN jsonb_build_object('invalid', true); END IF;
  UPDATE service_requests SET status = 'cancelled', cancelled_at = now(), cancelled_by_role = 'customer'
  WHERE id = p_request_id AND comanda_id = v_c.id AND status = 'pending';
  IF NOT FOUND THEN
    SELECT status INTO v_status FROM service_requests WHERE id = p_request_id AND comanda_id = v_c.id;
    IF v_status = 'in_progress' THEN RAISE EXCEPTION 'O atendimento já começou. Peça o cancelamento ao garçom.'; END IF;
    RAISE EXCEPTION 'Esta solicitação não está mais pendente';
  END IF;
  RETURN jsonb_build_object('cancelled', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public_account(text), public_account_request(text, text), public_account_cancel_request(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_account(text), public_account_request(text, text), public_account_cancel_request(text, uuid) TO anon, authenticated;

COMMIT;
