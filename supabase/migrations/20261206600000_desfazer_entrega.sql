/*
  Desfazer a última entrega de um item (toque errado no "Entregue").
    - Só quem entregou (ou um administrador), em até 3 minutos e com a comanda ainda em uso
    - Devolve a quantidade à fila de entrega e registra o desfazer no histórico da comanda
*/
BEGIN;

CREATE OR REPLACE FUNCTION undo_item_delivery(p_item_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_admin boolean;
  v_item comanda_items;
  v_del comanda_item_deliveries;
  v_status text;
BEGIN
  SELECT name, (role = 'admin') INTO v_name, v_admin FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;

  SELECT * INTO v_item FROM comanda_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  SELECT status INTO v_status FROM comandas WHERE id = v_item.comanda_id;
  IF v_status NOT IN ('open', 'awaiting_payment') THEN RAISE EXCEPTION 'A comanda já foi encerrada'; END IF;

  SELECT * INTO v_del FROM comanda_item_deliveries WHERE comanda_item_id = p_item_id ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Não há entrega para desfazer'; END IF;
  IF v_del.user_id IS DISTINCT FROM v_uid AND NOT v_admin THEN RAISE EXCEPTION 'Só quem fez a entrega pode desfazer'; END IF;
  IF v_del.created_at < clock_timestamp() - interval '3 minutes' THEN RAISE EXCEPTION 'O prazo para desfazer a entrega (3 minutos) já passou'; END IF;

  PERFORM set_config('app.prep_status_rpc', '1', true);
  PERFORM set_config('app.comanda_rpc', '1', true);
  UPDATE comanda_items SET
    delivered_quantity = greatest(0, delivered_quantity - v_del.quantity),
    prep_status = 'ready',
    delivered_at = NULL, delivered_by = NULL, delivered_by_name = NULL,
    prep_updated_at = clock_timestamp()
  WHERE id = p_item_id;
  PERFORM set_config('app.prep_status_rpc', '', true);
  PERFORM set_config('app.comanda_rpc', '', true);

  DELETE FROM comanda_item_deliveries WHERE id = v_del.id;
  IF v_item.prep_status = 'delivered' THEN
    INSERT INTO comanda_item_status_history (comanda_item_id, comanda_id, prep_sector, stage, from_status, to_status, user_id, user_name)
    VALUES (p_item_id, v_item.comanda_id, v_item.prep_sector, NULL, 'delivered', 'ready', v_uid, v_name);
  END IF;
  PERFORM log_comanda_event(v_item.comanda_id, 'prep_status',
    'Entrega desfeita: ' || fmt_qty(v_del.quantity) || '× ' || v_item.product_name,
    jsonb_build_object('item_id', p_item_id, 'status', 'ready', 'quantity', v_del.quantity));
  RETURN jsonb_build_object('restored', v_del.quantity);
END;
$$;
REVOKE EXECUTE ON FUNCTION undo_item_delivery(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION undo_item_delivery(uuid) TO authenticated;

COMMIT;