/*
  Pedido pelo QR Code:
    - confere a QUANTIDADE pedida contra o estoque (somando o que a mesa já pediu), em vez de só ver se o estoque zerou;
      antes o erro só aparecia na hora de fechar a conta
    - duas pessoas lendo o QR de uma mesa livre ao mesmo tempo não geram mais erro técnico: a segunda usa a comanda da primeira
*/
BEGIN;

CREATE OR REPLACE FUNCTION public_place_order(p_token text, p_customer_name text, p_items jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cfg jsonb := coalesce((SELECT value FROM settings WHERE key = 'qr_ordering'), '{}'::jsonb);
  v_max_items int := coalesce((v_cfg->>'max_items')::int, 30);
  v_max_qty int := coalesce((v_cfg->>'max_qty')::int, 20);
  v_cooldown int := coalesce((v_cfg->>'cooldown_seconds')::int, 15);
  v_table dining_tables;
  v_c comandas;
  v_it jsonb;
  v_p products;
  v_variant text;
  v_option text;
  v_price numeric;
  v_qty int;
  v_already numeric;
  v_count int := 0;
  v_list text := '';
BEGIN
  IF NOT coalesce((v_cfg->>'enabled')::boolean, true) THEN
    RAISE EXCEPTION 'Os pedidos pelo celular estão pausados. Chame o garçom.';
  END IF;
  SELECT * INTO v_table FROM dining_tables WHERE qr_token = p_token AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Mesa não encontrada. Leia o QR Code novamente.'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Pedido vazio'; END IF;
  IF jsonb_array_length(p_items) > v_max_items THEN RAISE EXCEPTION 'Pedido muito grande; chame o garçom'; END IF;

  SELECT * INTO v_c FROM comandas WHERE table_id = v_table.id AND status IN ('open', 'awaiting_payment') FOR UPDATE;
  IF NOT FOUND THEN
    BEGIN
      INSERT INTO comandas (table_id, order_type, customer_name, origin, status)
      VALUES (v_table.id, 'table', nullif(trim(p_customer_name), ''), 'qr', 'open')
      RETURNING * INTO v_c;
    EXCEPTION WHEN unique_violation THEN
      -- outra pessoa abriu a mesa no mesmo instante: usa a comanda dela
      SELECT * INTO v_c FROM comandas WHERE table_id = v_table.id AND status IN ('open', 'awaiting_payment') FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Não foi possível abrir a mesa agora. Tente de novo.'; END IF;
    END;
  END IF;
  IF v_c.status <> 'open' THEN RAISE EXCEPTION 'A conta desta mesa já foi pedida. Chame o garçom.'; END IF;
  IF EXISTS (SELECT 1 FROM comanda_items WHERE comanda_id = v_c.id AND origin = 'qr'
             AND created_at > now() - make_interval(secs => v_cooldown)) THEN
    RAISE EXCEPTION 'Seu pedido anterior acabou de ser enviado. Aguarde alguns segundos.';
  END IF;

  FOR v_it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := greatest(1, least(v_max_qty, coalesce((v_it->>'quantity')::int, 1)));
    SELECT * INTO v_p FROM products
    WHERE id = (v_it->>'product_id')::uuid AND active AND deleted_at IS NULL AND sellable AND show_on_menu;
    IF NOT FOUND THEN RAISE EXCEPTION 'Um dos produtos não está mais disponível'; END IF;
    IF v_p.track_stock THEN
      -- o estoque só baixa no fechamento da conta: considera o que a mesa já pediu (inclusive neste mesmo pedido)
      SELECT coalesce(sum(quantity), 0) INTO v_already FROM comanda_items
      WHERE comanda_id = v_c.id AND product_id = v_p.id AND prep_status <> 'cancelled';
      IF v_p.current_stock <= 0 THEN
        RAISE EXCEPTION '"%" está indisponível no momento', v_p.name;
      ELSIF v_already + v_qty > v_p.current_stock THEN
        RAISE EXCEPTION 'Só restam % unidade(s) de "%"', greatest(0, trunc(v_p.current_stock - v_already))::int, v_p.name;
      END IF;
    END IF;

    v_variant := nullif(v_it->>'variant', '');
    IF EXISTS (SELECT 1 FROM product_variants WHERE product_id = v_p.id) THEN
      SELECT price INTO v_price FROM product_variants WHERE product_id = v_p.id AND name = v_variant;
      IF NOT FOUND THEN RAISE EXCEPTION 'Escolha o tipo de "%"', v_p.name; END IF;
    ELSE
      v_variant := NULL;
      v_price := v_p.sale_price;
    END IF;
    v_option := nullif(v_it->>'option', '');
    IF EXISTS (SELECT 1 FROM product_options WHERE product_id = v_p.id) THEN
      IF NOT EXISTS (SELECT 1 FROM product_options WHERE product_id = v_p.id AND label = v_option) THEN
        RAISE EXCEPTION 'Escolha uma opção para "%"', v_p.name;
      END IF;
    ELSE
      v_option := NULL;
    END IF;

    INSERT INTO comanda_items (comanda_id, product_id, product_name, unit_price, quantity, total,
                               variant_label, option_label, notes, origin)
    VALUES (v_c.id, v_p.id, v_p.name || coalesce(' (' || v_variant || ')', ''), v_price, v_qty, round(v_price * v_qty, 2),
            v_variant, v_option, nullif(left(trim(coalesce(v_it->>'notes', '')), 120), ''), 'qr');
    v_count := v_count + 1;
    v_list := v_list || CASE WHEN v_list = '' THEN '' ELSE ', ' END || v_qty || '× ' || v_p.name || coalesce(' (' || v_variant || ')', '');
  END LOOP;

  PERFORM log_comanda_event(v_c.id, 'qr_order',
    'Pedido do cliente pelo QR Code' || coalesce(' (' || nullif(trim(p_customer_name), '') || ')', '') || ': ' || v_list, NULL);
  RETURN jsonb_build_object('items', v_count, 'table_number', v_table.number);
END;
$$;
REVOKE EXECUTE ON FUNCTION public_place_order(text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_place_order(text, text, jsonb) TO anon, authenticated;

COMMIT;
