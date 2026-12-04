/*
  Endurecimento de segurança, operações transacionais e configurações parametrizadas
    - Preço do item validado no banco (o navegador não define mais o valor cobrado)
    - Status da comanda só muda por transições válidas; comanda encerrada fica protegida
    - Caixa: fechamento por função (esperado calculado no banco); inserções diretas restritas
    - Vendas: sem INSERT direto (só close_comanda)
    - Configurações: save_settings (atômico, só admin) e novas chaves com padrão
    - Salvar variações/opções/acompanhamentos e exclusões em uma única transação
    - Pedido por QR Code e taxas lidos das configurações
*/
BEGIN;

CREATE OR REPLACE FUNCTION is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active);
$$;
REVOKE EXECUTE ON FUNCTION is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION is_admin() TO authenticated;

-- ============================== CONFIGURAÇÕES ==============================
INSERT INTO settings (key, value) VALUES
  ('service_fee_types', '["table"]'::jsonb),
  ('delivery_fee_default', '0'::jsonb),
  ('discount', '{"presets": [5, 10, 15], "require_reason": true}'::jsonb),
  ('payment', '{"enabled": ["cash", "pix", "card_debit", "card_credit"], "default": "cash"}'::jsonb),
  ('receipt', '{"header": "", "document": "", "address": "", "phone": "", "footer": "Obrigado pela preferência!", "paper_width_mm": 80}'::jsonb),
  ('qr_ordering', '{"enabled": true, "max_items": 30, "max_qty": 20, "cooldown_seconds": 15}'::jsonb)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION save_settings(p_values jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  v_fee numeric;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores podem alterar as configurações'; END IF;
  IF jsonb_typeof(p_values) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Configurações inválidas'; END IF;
  FOR r IN SELECT key, value FROM jsonb_each(p_values) LOOP
    IF r.key = 'service_fee_percent' THEN
      v_fee := (r.value #>> '{}')::numeric;
      IF v_fee < 0 OR v_fee > 30 THEN RAISE EXCEPTION 'Taxa de serviço deve ficar entre 0 e 30%%'; END IF;
    END IF;
    IF r.key = 'delivery_fee_default' AND (r.value #>> '{}')::numeric < 0 THEN
      RAISE EXCEPTION 'Taxa de entrega padrão inválida';
    END IF;
    INSERT INTO settings (key, value, updated_at) VALUES (r.key, r.value, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
  END LOOP;
END;
$$;
REVOKE EXECUTE ON FUNCTION save_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION save_settings(jsonb) TO authenticated;

-- Padrões de taxa de serviço e entrega vêm das configurações
CREATE OR REPLACE FUNCTION trg_comandas_defaults() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_table int;
  v_types jsonb := coalesce((SELECT value FROM settings WHERE key = 'service_fee_types'), '["table"]'::jsonb);
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.order_type <> 'table' AND NEW.code IS NULL THEN
      NEW.code := nextval('comanda_code_seq');
    END IF;
    NEW.service_fee_enabled := coalesce(v_types, '[]'::jsonb) ? NEW.order_type;
    NEW.service_fee_percent := coalesce((SELECT (value #>> '{}')::numeric FROM settings WHERE key = 'service_fee_percent'), 10);
    IF NEW.order_type <> 'delivery' THEN
      NEW.delivery_fee := 0;
    ELSIF coalesce(NEW.delivery_fee, 0) = 0 THEN
      NEW.delivery_fee := coalesce((SELECT (value #>> '{}')::numeric FROM settings WHERE key = 'delivery_fee_default'), 0);
    END IF;
    IF NEW.order_type = 'table' AND NEW.table_id IS NULL THEN
      RAISE EXCEPTION 'Informe a mesa';
    END IF;
  END IF;
  IF NEW.order_type = 'table' THEN
    SELECT number INTO v_table FROM dining_tables WHERE id = NEW.table_id;
    NEW.label := 'Mesa ' || coalesce(v_table::text, '?');
  ELSE
    NEW.label := CASE NEW.order_type WHEN 'counter' THEN 'Balcão' WHEN 'takeaway' THEN 'Viagem' ELSE 'Delivery' END
      || ' #' || NEW.code;
  END IF;
  RETURN NEW;
END;
$$;

-- ============================== COMANDAS ==============================
CREATE OR REPLACE FUNCTION trg_comandas_status_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT ((OLD.status = 'open' AND NEW.status IN ('awaiting_payment', 'cancelled'))
         OR (OLD.status = 'awaiting_payment' AND NEW.status IN ('open', 'cancelled'))) THEN
      RAISE EXCEPTION 'Mudança de status não permitida (% → %)', OLD.status, NEW.status;
    END IF;
    IF NEW.status = 'cancelled' AND coalesce(trim(NEW.cancel_reason), '') = '' THEN
      RAISE EXCEPTION 'A justificativa de cancelamento é obrigatória';
    END IF;
  ELSIF NEW.cancel_reason IS DISTINCT FROM OLD.cancel_reason THEN
    RAISE EXCEPTION 'A justificativa só pode ser definida ao cancelar';
  END IF;
  IF NEW.opened_by IS DISTINCT FROM OLD.opened_by OR NEW.closed_by IS DISTINCT FROM OLD.closed_by THEN
    RAISE EXCEPTION 'Responsável pela comanda não pode ser alterado';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS comandas_status_guard_trg ON comandas;
CREATE TRIGGER comandas_status_guard_trg BEFORE UPDATE ON comandas
FOR EACH ROW EXECUTE FUNCTION trg_comandas_status_guard();

-- Itens: só em comanda aberta e com preço conferido no cadastro
DROP POLICY IF EXISTS "ci_insert" ON comanda_items;
CREATE POLICY "ci_insert" ON comanda_items FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM comandas c WHERE c.id = comanda_items.comanda_id AND c.status = 'open'));

CREATE OR REPLACE FUNCTION trg_comanda_item_price_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_base numeric;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF coalesce(NEW.is_courtesy, false) OR coalesce(NEW.loyalty_reward, false) THEN
    RAISE EXCEPTION 'Cortesia e brinde só podem ser aplicados pelas opções da comanda';
  END IF;
  IF EXISTS (SELECT 1 FROM product_variants WHERE product_id = NEW.product_id) THEN
    SELECT price INTO v_base FROM product_variants WHERE product_id = NEW.product_id AND name = NEW.variant_label;
    IF NOT FOUND THEN RAISE EXCEPTION 'Escolha o tipo de "%"', NEW.product_name; END IF;
  ELSE
    SELECT sale_price INTO v_base FROM products WHERE id = NEW.product_id AND deleted_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Produto indisponível'; END IF;
  END IF;
  IF NEW.unit_price < v_base THEN RAISE EXCEPTION 'Preço do item diferente do cadastro de "%"', NEW.product_name; END IF;
  NEW.total := round(NEW.unit_price * NEW.quantity, 2);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS comanda_item_price_guard_trg ON comanda_items;
CREATE TRIGGER comanda_item_price_guard_trg BEFORE INSERT ON comanda_items
FOR EACH ROW EXECUTE FUNCTION trg_comanda_item_price_guard();

-- ============================== VENDAS E CAIXA ==============================
DROP POLICY IF EXISTS "sales_insert" ON sales;

DO $$ BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS cash_sessions_one_open ON cash_sessions ((true)) WHERE status = 'open';
EXCEPTION WHEN unique_violation THEN NULL; END $$;

DROP POLICY IF EXISTS "cs_insert" ON cash_sessions;
CREATE POLICY "cs_insert" ON cash_sessions FOR INSERT TO authenticated
WITH CHECK (auth.uid() = opened_by AND status = 'open' AND closing_amount IS NULL AND opening_amount >= 0);

DROP POLICY IF EXISTS "cs_update" ON cash_sessions;  -- fechamento agora é por close_cash_session

DROP POLICY IF EXISTS "cm_insert" ON cash_movements;
CREATE POLICY "cm_insert" ON cash_movements FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = user_id AND type IN ('entry', 'withdrawal', 'expense') AND amount > 0
  AND EXISTS (SELECT 1 FROM cash_sessions s WHERE s.id = session_id AND s.status = 'open')
);

CREATE OR REPLACE FUNCTION close_cash_session(p_session_id uuid, p_counted numeric) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_s cash_sessions;
  v_expected numeric(10,2);
  v_diff numeric(10,2);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_users WHERE id = auth.uid() AND active) THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  IF p_counted IS NULL OR p_counted < 0 THEN RAISE EXCEPTION 'Valor contado inválido'; END IF;
  SELECT * INTO v_s FROM cash_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Caixa não encontrado'; END IF;
  IF v_s.status <> 'open' THEN RAISE EXCEPTION 'Este caixa já está fechado'; END IF;
  SELECT v_s.opening_amount
       + coalesce(sum(amount) FILTER (WHERE type = 'sale_cash'), 0)
       + coalesce(sum(amount) FILTER (WHERE type = 'entry'), 0)
       - coalesce(sum(amount) FILTER (WHERE type IN ('withdrawal', 'expense')), 0)
  INTO v_expected FROM cash_movements WHERE session_id = p_session_id;
  v_diff := round(p_counted - v_expected, 2);
  UPDATE cash_sessions SET status = 'closed', closing_amount = p_counted, expected_amount = v_expected,
    difference = v_diff, closed_by = auth.uid(), closed_at = now()
  WHERE id = p_session_id;
  RETURN jsonb_build_object('expected', v_expected, 'difference', v_diff);
END;
$$;
REVOKE EXECUTE ON FUNCTION close_cash_session(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION close_cash_session(uuid, numeric) TO authenticated;

-- ============================== CADASTROS EM UMA TRANSAÇÃO ==============================
CREATE OR REPLACE FUNCTION replace_children(p_table text, p_key text, p_parent uuid, p_rows jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cols text;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores podem alterar o cadastro'; END IF;
  IF (p_table, p_key) NOT IN (
    ('product_options', 'product_id'), ('product_variants', 'product_id'),
    ('variation_template_categories', 'template_id'), ('variation_template_sides', 'template_id'),
    ('option_group_categories', 'group_id'), ('option_group_items', 'group_id')
  ) THEN RAISE EXCEPTION 'Tabela não permitida'; END IF;
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Dados inválidos'; END IF;
  EXECUTE format('DELETE FROM %I WHERE %I = $1', p_table, p_key) USING p_parent;
  IF jsonb_array_length(p_rows) = 0 THEN RETURN; END IF;
  SELECT string_agg(format('%I', k), ', ') INTO v_cols
  FROM jsonb_object_keys(p_rows -> 0) AS k WHERE k <> p_key;
  EXECUTE format(
    'INSERT INTO %1$I (%2$I%3$s) SELECT $1%3$s FROM jsonb_populate_recordset(null::%1$I, $2)',
    p_table, p_key, coalesce(', ' || v_cols, '')
  ) USING p_parent, p_rows;
END;
$$;
REVOKE EXECUTE ON FUNCTION replace_children(text, text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION replace_children(text, text, uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION delete_variation_template(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores podem alterar o cadastro'; END IF;
  UPDATE product_variants SET template_id = NULL WHERE template_id = p_id;
  UPDATE products SET template_id = NULL WHERE template_id = p_id;
  UPDATE variation_templates SET deleted_at = now(), active = false WHERE id = p_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION delete_variation_template(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION delete_variation_template(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION delete_option_group(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores podem alterar o cadastro'; END IF;
  UPDATE products SET option_group_id = NULL WHERE option_group_id = p_id;
  UPDATE option_groups SET deleted_at = now(), active = false WHERE id = p_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION delete_option_group(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION delete_option_group(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION remove_side(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores podem alterar o cadastro'; END IF;
  DELETE FROM variation_template_sides WHERE side_id = p_id;
  UPDATE sides SET active = false WHERE id = p_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION remove_side(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION remove_side(uuid) TO authenticated;

-- ============================== PEDIDO PELO QR CODE ==============================
CREATE OR REPLACE FUNCTION public_table_info(p_token text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'table_number', t.number,
    'establishment', coalesce((SELECT value #>> '{}' FROM settings WHERE key = 'establishment_name'), 'Cardápio'),
    'has_open_comanda', EXISTS (SELECT 1 FROM comandas c WHERE c.table_id = t.id AND c.status IN ('open', 'awaiting_payment')),
    'ordering_enabled', coalesce((SELECT (value ->> 'enabled')::boolean FROM settings WHERE key = 'qr_ordering'), true)
  )
  FROM dining_tables t WHERE t.qr_token = p_token AND t.active;
$$;
REVOKE EXECUTE ON FUNCTION public_table_info(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_table_info(text) TO anon, authenticated;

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
  IF FOUND THEN
    IF v_c.status <> 'open' THEN RAISE EXCEPTION 'A conta desta mesa já foi pedida. Chame o garçom.'; END IF;
    IF EXISTS (SELECT 1 FROM comanda_items WHERE comanda_id = v_c.id AND origin = 'qr'
               AND created_at > now() - make_interval(secs => v_cooldown)) THEN
      RAISE EXCEPTION 'Seu pedido anterior acabou de ser enviado. Aguarde alguns segundos.';
    END IF;
  ELSE
    INSERT INTO comandas (table_id, order_type, customer_name, origin, status)
    VALUES (v_table.id, 'table', nullif(trim(p_customer_name), ''), 'qr', 'open')
    RETURNING * INTO v_c;
  END IF;

  FOR v_it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := greatest(1, least(v_max_qty, coalesce((v_it->>'quantity')::int, 1)));
    SELECT * INTO v_p FROM products
    WHERE id = (v_it->>'product_id')::uuid AND active AND deleted_at IS NULL AND sellable AND show_on_menu;
    IF NOT FOUND THEN RAISE EXCEPTION 'Um dos produtos não está mais disponível'; END IF;
    IF v_p.track_stock AND v_p.current_stock <= 0 THEN RAISE EXCEPTION '"%" está indisponível no momento', v_p.name; END IF;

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
