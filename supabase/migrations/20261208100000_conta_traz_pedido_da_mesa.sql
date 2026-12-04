/*
  A conta pelo código (/conta/123456) passa a abrir a mesma página da mesa (/mesa/<token>): a resposta da conta traz também
  o endereço do pedido da mesa (order_token), se a mesa existir, e se o pedido pelo celular está liberado.
*/
BEGIN;

CREATE OR REPLACE FUNCTION public_account(p_code text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_c comandas;
  v_number int;
  v_token text;
  v_cfg jsonb := _customer_account_cfg();
BEGIN
  v_c := _comanda_by_code(p_code);
  IF v_c.id IS NULL THEN RETURN NULL; END IF;
  SELECT number, qr_token INTO v_number, v_token FROM dining_tables WHERE id = v_c.table_id;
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
    'establishment', coalesce((SELECT value #>> '{}' FROM settings WHERE key = 'establishment_name'), 'Cardápio'),
    'ordering_enabled', coalesce((SELECT (value ->> 'enabled')::boolean FROM settings WHERE key = 'qr_ordering'), true),
    'order_token', v_token,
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

COMMIT;
