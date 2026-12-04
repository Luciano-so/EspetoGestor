/*
  Cliente pelo celular em uma só entrada (o QR da mesa):
    - a página da mesa mostra as abas "Pedir" e "Minha conta" (a conta usa o código da comanda aberta da mesa)
    - novas opções em settings.customer_account: call_waiter, request_bill, request_interval_seconds
    - as funções públicas respeitam essas opções e informam à página o que está liberado
*/
BEGIN;

-- Opções padrão (a liberação geral continua como estava)
INSERT INTO settings (key, value) VALUES ('customer_account', '{"enabled": false}'::jsonb) ON CONFLICT (key) DO NOTHING;
UPDATE settings
SET value = '{"call_waiter": true, "request_bill": true, "request_interval_seconds": 30}'::jsonb || value, updated_at = now()
WHERE key = 'customer_account';

CREATE OR REPLACE FUNCTION _customer_account_cfg() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT '{"enabled": false, "call_waiter": true, "request_bill": true, "request_interval_seconds": 30}'::jsonb
         || coalesce((SELECT value FROM settings WHERE key = 'customer_account'), '{}'::jsonb);
$$;
REVOKE EXECUTE ON FUNCTION _customer_account_cfg() FROM PUBLIC, anon, authenticated;

-- Página da mesa: o que está aberto e, havendo comanda e conta liberada, o código dela
CREATE OR REPLACE FUNCTION public_table_info(p_token text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'table_number', t.number,
    'establishment', coalesce((SELECT value #>> '{}' FROM settings WHERE key = 'establishment_name'), 'Cardápio'),
    'has_open_comanda', c.id IS NOT NULL,
    'ordering_enabled', coalesce((SELECT (value ->> 'enabled')::boolean FROM settings WHERE key = 'qr_ordering'), true),
    'account_enabled', (_customer_account_cfg() ->> 'enabled')::boolean,
    'code', CASE WHEN (_customer_account_cfg() ->> 'enabled')::boolean THEN c.access_code END
  )
  FROM dining_tables t
  LEFT JOIN LATERAL (
    SELECT id, access_code FROM comandas WHERE table_id = t.id AND status IN ('open', 'awaiting_payment') LIMIT 1
  ) c ON true
  WHERE t.qr_token = p_token AND t.active;
$$;
REVOKE EXECUTE ON FUNCTION public_table_info(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_table_info(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public_account(p_code text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_c comandas;
  v_number int;
  v_cfg jsonb := _customer_account_cfg();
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
    'features', jsonb_build_object('call_waiter', (v_cfg ->> 'call_waiter')::boolean, 'request_bill', (v_cfg ->> 'request_bill')::boolean),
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
REVOKE EXECUTE ON FUNCTION public_account(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_account(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public_account_request(p_code text, p_kind text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_c comandas;
  v_id uuid;
  v_cfg jsonb := _customer_account_cfg();
  v_interval int := greatest(0, coalesce((v_cfg ->> 'request_interval_seconds')::int, 30));
BEGIN
  IF p_kind NOT IN ('waiter', 'bill') THEN RAISE EXCEPTION 'Tipo de solicitação inválido'; END IF;
  IF p_kind = 'waiter' AND NOT coalesce((v_cfg ->> 'call_waiter')::boolean, true) THEN
    RAISE EXCEPTION 'Chamar o garçom pelo celular não está disponível. Levante a mão ou chame o garçom.';
  END IF;
  IF p_kind = 'bill' AND NOT coalesce((v_cfg ->> 'request_bill')::boolean, true) THEN
    RAISE EXCEPTION 'Pedir a conta pelo celular não está disponível. Chame o garçom.';
  END IF;
  v_c := _comanda_by_code(p_code);
  IF v_c.id IS NULL THEN RETURN jsonb_build_object('invalid', true); END IF;
  IF v_interval > 0 AND EXISTS (SELECT 1 FROM service_requests WHERE comanda_id = v_c.id AND kind = p_kind
                                AND created_at > now() - make_interval(secs => v_interval)) THEN
    RETURN jsonb_build_object('created', false, 'throttled', true);
  END IF;
  INSERT INTO service_requests (comanda_id, kind) VALUES (v_c.id, p_kind)
  ON CONFLICT (comanda_id, kind) WHERE status IN ('pending', 'in_progress') DO NOTHING
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('created', v_id IS NOT NULL);
END;
$$;
REVOKE EXECUTE ON FUNCTION public_account_request(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_account_request(text, text) TO anon, authenticated;

COMMIT;
