/*
  # Esteiras: tempo de preparo, cancelamento por quantidade e fila de entrega

  1. Tempo estimado por etapa
     - products / product_variants: prep_minutes_grill, prep_minutes_kitchen (variação sobrepõe o produto)
     - comanda_item_stages.estimated_minutes: copiado no envio (o contador usa started_at → finished_at da etapa)

  2. Cancelamento por quantidade (painéis e comanda)
     - comanda_items.quantity passa a ser a quantidade ATIVA; cancelled_quantity guarda o que foi cancelado
       (pedido original = quantity + cancelled_quantity). Item todo cancelado: quantity 0, status 'cancelled'.
     - comanda_item_cancellations: registro de cada cancelamento (quem, quando, onde, motivo, quantidade, valor)
     - cancel_item_units(item, quantidade, motivo, setor)

  3. Entrega
     - Itens sem produção entram como 'ready' (aguardando entrega) no envio — antes iam para 'none' e
       apareciam como entregues.
     - delivered_quantity + comanda_item_deliveries: entrega por unidade; deliver_item_units(item, quantidade)

  4. Fechamento ignora unidades canceladas no estoque.
*/

-- ============================== TEMPOS ==============================
ALTER TABLE products ADD COLUMN IF NOT EXISTS prep_minutes_grill int CHECK (prep_minutes_grill IS NULL OR prep_minutes_grill BETWEEN 1 AND 240);
ALTER TABLE products ADD COLUMN IF NOT EXISTS prep_minutes_kitchen int CHECK (prep_minutes_kitchen IS NULL OR prep_minutes_kitchen BETWEEN 1 AND 240);
ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS prep_minutes_grill int CHECK (prep_minutes_grill IS NULL OR prep_minutes_grill BETWEEN 1 AND 240);
ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS prep_minutes_kitchen int CHECK (prep_minutes_kitchen IS NULL OR prep_minutes_kitchen BETWEEN 1 AND 240);
ALTER TABLE comanda_item_stages ADD COLUMN IF NOT EXISTS estimated_minutes int;

CREATE OR REPLACE FUNCTION trg_stage_estimate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.estimated_minutes IS NULL THEN
    SELECT CASE NEW.sector
             WHEN 'grill' THEN coalesce(v.prep_minutes_grill, p.prep_minutes_grill)
             ELSE coalesce(v.prep_minutes_kitchen, p.prep_minutes_kitchen) END
      INTO NEW.estimated_minutes
    FROM comanda_items ci
    JOIN products p ON p.id = ci.product_id
    LEFT JOIN product_variants v ON v.product_id = p.id AND v.name = ci.variant_label
    WHERE ci.id = NEW.comanda_item_id;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS stage_estimate_trg ON comanda_item_stages;
CREATE TRIGGER stage_estimate_trg BEFORE INSERT ON comanda_item_stages
FOR EACH ROW EXECUTE FUNCTION trg_stage_estimate();

-- ============================== QUANTIDADES ==============================
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS cancelled_quantity numeric(10,3) NOT NULL DEFAULT 0 CHECK (cancelled_quantity >= 0);
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS delivered_quantity numeric(10,3) NOT NULL DEFAULT 0 CHECK (delivered_quantity >= 0);
ALTER TABLE comanda_items DROP CONSTRAINT IF EXISTS comanda_items_quantity_check;
ALTER TABLE comanda_items ADD CONSTRAINT comanda_items_quantity_check
  CHECK (quantity > 0 OR (quantity = 0 AND prep_status = 'cancelled'));
ALTER TABLE comanda_items DROP CONSTRAINT IF EXISTS comanda_items_delivered_le_qty;
ALTER TABLE comanda_items ADD CONSTRAINT comanda_items_delivered_le_qty CHECK (delivered_quantity <= quantity);
ALTER TABLE comanda_items DROP CONSTRAINT IF EXISTS comanda_items_prep_status_check;
ALTER TABLE comanda_items ADD CONSTRAINT comanda_items_prep_status_check
  CHECK (prep_status IN ('draft', 'none', 'waiting_production', 'in_production', 'waiting_kitchen', 'waiting_grill', 'ready', 'delivered', 'cancelled'));

-- Entregues antigos: quantidade entregue = quantidade
UPDATE comanda_items SET delivered_quantity = quantity WHERE prep_status = 'delivered' AND delivered_quantity = 0;

ALTER TABLE production_alerts DROP CONSTRAINT IF EXISTS production_alerts_kind_check;
ALTER TABLE production_alerts ADD CONSTRAINT production_alerts_kind_check
  CHECK (kind IN ('comanda_cancelled', 'item_removed', 'qty_reduced'));

CREATE TABLE IF NOT EXISTS comanda_item_cancellations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comanda_item_id uuid NOT NULL REFERENCES comanda_items(id) ON DELETE CASCADE,
  comanda_id uuid NOT NULL REFERENCES comandas(id) ON DELETE CASCADE,
  product_id uuid,
  product_name text NOT NULL,
  quantity numeric(10,3) NOT NULL CHECK (quantity > 0),
  quantity_before numeric(10,3) NOT NULL,
  quantity_after numeric(10,3) NOT NULL,
  unit_price numeric(10,2) NOT NULL,
  amount numeric(10,2) NOT NULL,
  prep_status_before text,
  sector text,
  reason text NOT NULL,
  user_id uuid,
  user_name text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS cic_comanda_idx ON comanda_item_cancellations (comanda_id, created_at);
CREATE INDEX IF NOT EXISTS cic_created_idx ON comanda_item_cancellations (created_at);
ALTER TABLE comanda_item_cancellations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "cic_select" ON comanda_item_cancellations;
CREATE POLICY "cic_select" ON comanda_item_cancellations FOR SELECT TO authenticated USING (true);

CREATE TABLE IF NOT EXISTS comanda_item_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comanda_item_id uuid NOT NULL REFERENCES comanda_items(id) ON DELETE CASCADE,
  comanda_id uuid NOT NULL REFERENCES comandas(id) ON DELETE CASCADE,
  quantity numeric(10,3) NOT NULL CHECK (quantity > 0),
  user_id uuid,
  user_name text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS cid_item_idx ON comanda_item_deliveries (comanda_item_id);
ALTER TABLE comanda_item_deliveries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "cid_select" ON comanda_item_deliveries;
CREATE POLICY "cid_select" ON comanda_item_deliveries FOR SELECT TO authenticated USING (true);

-- Campos de quantidade cancelada/entregue só pelas funções
CREATE OR REPLACE FUNCTION trg_comanda_item_prep_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('app.prep_status_rpc', true), '') <> '1' AND (
       NEW.prep_status IS DISTINCT FROM OLD.prep_status
    OR NEW.prep_flow IS DISTINCT FROM OLD.prep_flow
    OR NEW.prep_sector IS DISTINCT FROM OLD.prep_sector
    OR NEW.preparing_at IS DISTINCT FROM OLD.preparing_at
    OR NEW.ready_at IS DISTINCT FROM OLD.ready_at
    OR NEW.delivered_at IS DISTINCT FROM OLD.delivered_at
    OR NEW.delivered_by IS DISTINCT FROM OLD.delivered_by
    OR NEW.prep_updated_at IS DISTINCT FROM OLD.prep_updated_at
    OR NEW.order_id IS DISTINCT FROM OLD.order_id
    OR NEW.sent_at IS DISTINCT FROM OLD.sent_at
    OR NEW.cancelled_quantity IS DISTINCT FROM OLD.cancelled_quantity
    OR NEW.delivered_quantity IS DISTINCT FROM OLD.delivered_quantity) THEN
    RAISE EXCEPTION 'O status de produção só pode ser alterado pelos painéis';
  END IF;
  RETURN NEW;
END;
$$;

-- ============================== CANCELAR UNIDADES ==============================
CREATE OR REPLACE FUNCTION cancel_item_units(p_item_id uuid, p_quantity numeric, p_reason text, p_sector text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_item comanda_items;
  v_comanda comandas;
  v_cancelable numeric;
  v_new_qty numeric;
  v_new_status text;
  v_where text;
BEGIN
  SELECT name INTO v_name FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  IF p_sector IS NOT NULL AND p_sector NOT IN ('grill', 'kitchen', 'delivery') THEN RAISE EXCEPTION 'Setor inválido'; END IF;
  IF coalesce(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'Informe o motivo do cancelamento'; END IF;

  SELECT * INTO v_item FROM comanda_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  SELECT * INTO v_comanda FROM comandas WHERE id = v_item.comanda_id;
  IF v_comanda.status NOT IN ('open', 'awaiting_payment') THEN RAISE EXCEPTION 'A comanda deste item não está aberta'; END IF;
  IF v_item.prep_status = 'cancelled' THEN RAISE EXCEPTION 'Este item já foi cancelado'; END IF;
  IF v_item.prep_status = 'delivered' THEN RAISE EXCEPTION 'Este item já foi entregue e não pode ser cancelado'; END IF;

  v_cancelable := v_item.quantity - v_item.delivered_quantity;
  IF p_quantity IS NULL OR p_quantity <= 0 THEN RAISE EXCEPTION 'Informe a quantidade a cancelar'; END IF;
  IF p_quantity > v_cancelable THEN
    RAISE EXCEPTION 'Só é possível cancelar até % unidade(s) deste item', fmt_qty(v_cancelable);
  END IF;

  -- Pela comanda (garçom), respeita a trava "não cancelar depois que a produção começar"
  IF p_sector IS NULL
     AND EXISTS (SELECT 1 FROM products p WHERE p.id = v_item.product_id AND p.lock_after_production)
     AND EXISTS (SELECT 1 FROM comanda_item_stages s WHERE s.comanda_item_id = v_item.id AND s.status <> 'pending') THEN
    RAISE EXCEPTION 'Este item já entrou em produção e não pode ser cancelado pela comanda';
  END IF;

  v_new_qty := v_item.quantity - p_quantity;
  v_new_status := CASE
    WHEN v_new_qty = 0 THEN 'cancelled'
    WHEN v_item.delivered_quantity >= v_new_qty THEN 'delivered'
    ELSE v_item.prep_status END;

  PERFORM set_config('app.prep_status_rpc', '1', true);
  PERFORM set_config('app.comanda_rpc', '1', true);
  PERFORM set_config('app.item_cancel', '1', true);
  UPDATE comanda_items SET
    quantity = v_new_qty,
    cancelled_quantity = cancelled_quantity + p_quantity,
    total = CASE WHEN is_courtesy THEN 0 ELSE round(unit_price * v_new_qty, 2) END,
    prep_status = v_new_status,
    delivered_at = CASE WHEN v_new_status = 'delivered' THEN coalesce(delivered_at, clock_timestamp()) ELSE delivered_at END,
    prep_updated_at = clock_timestamp()
  WHERE id = p_item_id;
  PERFORM set_config('app.prep_status_rpc', '', true);
  PERFORM set_config('app.comanda_rpc', '', true);
  PERFORM set_config('app.item_cancel', '', true);

  -- Item todo cancelado: sai de todas as esteiras
  IF v_new_qty = 0 THEN
    UPDATE comanda_item_stages SET cancelled_at = clock_timestamp(), cancel_reason = trim(p_reason)
    WHERE comanda_item_id = p_item_id AND cancelled_at IS NULL;
  END IF;

  -- Avisa os outros setores que já estavam mexendo neste item
  INSERT INTO production_alerts (sector, kind, comanda_id, comanda_item_id, table_number, comanda_label, customer_name,
    product_name, variant_label, option_label, quantity, stage_status, reason, created_by, created_by_name)
  SELECT s.sector, CASE WHEN v_new_qty = 0 THEN 'item_removed' ELSE 'qty_reduced' END,
    v_item.comanda_id, v_item.id, t.number, v_comanda.label, v_comanda.customer_name,
    v_item.product_name, v_item.variant_label, v_item.option_label, p_quantity, s.status,
    trim(p_reason) || CASE WHEN v_new_qty > 0 THEN ' — restam ' || fmt_qty(v_new_qty) ELSE '' END,
    v_uid, v_name
  FROM comanda_item_stages s
  LEFT JOIN dining_tables t ON t.id = v_comanda.table_id
  WHERE s.comanda_item_id = v_item.id AND s.status IN ('in_progress', 'done')
    AND s.sector IS DISTINCT FROM p_sector;

  INSERT INTO comanda_item_cancellations (comanda_item_id, comanda_id, product_id, product_name, quantity, quantity_before,
    quantity_after, unit_price, amount, prep_status_before, sector, reason, user_id, user_name)
  VALUES (v_item.id, v_item.comanda_id, v_item.product_id, v_item.product_name, p_quantity, v_item.quantity, v_new_qty,
    v_item.unit_price, CASE WHEN v_item.is_courtesy THEN 0 ELSE round(v_item.unit_price * p_quantity, 2) END,
    v_item.prep_status, p_sector, trim(p_reason), v_uid, v_name);

  IF v_new_status IS DISTINCT FROM v_item.prep_status THEN
    INSERT INTO comanda_item_status_history (comanda_item_id, comanda_id, prep_sector, stage, from_status, to_status, user_id, user_name)
    VALUES (v_item.id, v_item.comanda_id, v_item.prep_sector, p_sector, v_item.prep_status, v_new_status, v_uid, v_name);
  END IF;

  v_where := CASE p_sector WHEN 'grill' THEN ' (Churrasqueira)' WHEN 'kitchen' THEN ' (Cozinha)' WHEN 'delivery' THEN ' (Entrega)' ELSE '' END;
  PERFORM log_comanda_event(v_item.comanda_id, 'item_cancelled',
    'Cancelado' || v_where || ': ' || fmt_qty(p_quantity) || '× ' || v_item.product_name || ' — ' || trim(p_reason)
      || CASE WHEN v_new_qty > 0 THEN '. Restam ' || fmt_qty(v_new_qty) || ' de ' || fmt_qty(v_item.quantity + v_item.cancelled_quantity) || ' pedidos' ELSE '' END,
    jsonb_build_object('item_id', v_item.id, 'cancelled', p_quantity, 'remaining', v_new_qty, 'sector', p_sector, 'reason', trim(p_reason)));

  RETURN jsonb_build_object('remaining', v_new_qty, 'cancelled', p_quantity, 'status', v_new_status);
END;
$$;
REVOKE EXECUTE ON FUNCTION cancel_item_units(uuid, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION cancel_item_units(uuid, numeric, text, text) TO authenticated;

-- ============================== ENTREGAR UNIDADES ==============================
CREATE OR REPLACE FUNCTION deliver_item_units(p_item_id uuid, p_quantity numeric DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_item comanda_items;
  v_comanda_status text;
  v_remaining numeric;
  v_qty numeric;
  v_done boolean;
BEGIN
  SELECT name INTO v_name FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;

  SELECT * INTO v_item FROM comanda_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  IF v_item.prep_status = 'cancelled' THEN RAISE EXCEPTION 'Este item foi cancelado e não pode ser entregue'; END IF;
  IF v_item.prep_status = 'delivered' THEN RAISE EXCEPTION 'Este item já foi entregue'; END IF;
  IF v_item.prep_status <> 'ready' THEN
    RAISE EXCEPTION 'O item ainda tem etapa de produção pendente e não pode ser entregue';
  END IF;
  SELECT status INTO v_comanda_status FROM comandas WHERE id = v_item.comanda_id;
  IF v_comanda_status = 'cancelled' THEN RAISE EXCEPTION 'A comanda deste item foi cancelada'; END IF;

  v_remaining := v_item.quantity - v_item.delivered_quantity;
  v_qty := coalesce(p_quantity, v_remaining);
  IF v_qty <= 0 OR v_qty > v_remaining THEN
    RAISE EXCEPTION 'Quantidade inválida: faltam entregar % unidade(s)', fmt_qty(v_remaining);
  END IF;
  v_done := v_item.delivered_quantity + v_qty >= v_item.quantity;

  PERFORM set_config('app.prep_status_rpc', '1', true);
  PERFORM set_config('app.comanda_rpc', '1', true);
  UPDATE comanda_items SET
    delivered_quantity = delivered_quantity + v_qty,
    prep_status = CASE WHEN v_done THEN 'delivered' ELSE prep_status END,
    delivered_at = CASE WHEN v_done THEN clock_timestamp() ELSE delivered_at END,
    delivered_by = CASE WHEN v_done THEN v_uid ELSE delivered_by END,
    delivered_by_name = CASE WHEN v_done THEN v_name ELSE delivered_by_name END,
    prep_updated_at = clock_timestamp()
  WHERE id = p_item_id;
  PERFORM set_config('app.prep_status_rpc', '', true);
  PERFORM set_config('app.comanda_rpc', '', true);

  INSERT INTO comanda_item_deliveries (comanda_item_id, comanda_id, quantity, user_id, user_name)
  VALUES (p_item_id, v_item.comanda_id, v_qty, v_uid, v_name);
  IF v_done THEN
    INSERT INTO comanda_item_status_history (comanda_item_id, comanda_id, prep_sector, stage, from_status, to_status, user_id, user_name)
    VALUES (p_item_id, v_item.comanda_id, v_item.prep_sector, NULL, 'ready', 'delivered', v_uid, v_name);
  END IF;
  PERFORM log_comanda_event(v_item.comanda_id, 'prep_status',
    'Entregue: ' || fmt_qty(v_qty) || '× ' || v_item.product_name
      || CASE WHEN v_done THEN '' ELSE ' (faltam ' || fmt_qty(v_item.quantity - v_item.delivered_quantity - v_qty) || ')' END,
    jsonb_build_object('item_id', p_item_id, 'status', CASE WHEN v_done THEN 'delivered' ELSE 'ready' END, 'quantity', v_qty));
  RETURN jsonb_build_object('delivered', v_qty, 'remaining', v_remaining - v_qty);
END;
$$;
REVOKE EXECUTE ON FUNCTION deliver_item_units(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION deliver_item_units(uuid, numeric) TO authenticated;

-- Compatibilidade: entregar tudo
CREATE OR REPLACE FUNCTION deliver_item(p_item_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM deliver_item_units(p_item_id, NULL);
  RETURN 'delivered';
END;
$$;

-- Etapa de item cancelado não pode mais ser movida
CREATE OR REPLACE FUNCTION trg_stage_block_cancelled() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.cancelled_at IS NOT NULL AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Este item foi cancelado e não pode mais ser produzido';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS stage_block_cancelled_trg ON comanda_item_stages;
CREATE TRIGGER stage_block_cancelled_trg BEFORE UPDATE ON comanda_item_stages
FOR EACH ROW EXECUTE FUNCTION trg_stage_block_cancelled();

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE comanda_item_cancellations;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;


-- ============================== STATUS / ENVIO ==============================
CREATE OR REPLACE FUNCTION recompute_item_prep_status(p_item_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_item comanda_items;
  v_total int;
  v_done int;
  v_started int;
  v_grill text;
  v_kitchen text;
  v_new text;
  v_name text;
BEGIN
  SELECT * INTO v_item FROM comanda_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND OR v_item.prep_status IN ('draft', 'none', 'delivered', 'cancelled') THEN
    RETURN v_item.prep_status;
  END IF;

  SELECT count(*), count(*) FILTER (WHERE status = 'done'), count(*) FILTER (WHERE status <> 'pending'),
         max(status) FILTER (WHERE sector = 'grill'), max(status) FILTER (WHERE sector = 'kitchen')
    INTO v_total, v_done, v_started, v_grill, v_kitchen
  FROM comanda_item_stages WHERE comanda_item_id = p_item_id AND cancelled_at IS NULL;

  IF v_total = 0 THEN
    RETURN v_item.prep_status;
  ELSIF v_done = v_total THEN
    v_new := 'ready';
  ELSIF v_grill = 'done' AND v_kitchen IS NOT NULL THEN
    v_new := 'waiting_kitchen';
  ELSIF v_kitchen = 'done' AND v_grill IS NOT NULL THEN
    v_new := 'waiting_grill';
  ELSIF v_started > 0 THEN
    v_new := 'in_production';
  ELSE
    v_new := 'waiting_production';
  END IF;

  IF v_new IS DISTINCT FROM v_item.prep_status THEN
    PERFORM set_config('app.prep_status_rpc', '1', true);
    UPDATE comanda_items SET
      prep_status = v_new,
      preparing_at = CASE WHEN v_new = 'waiting_production' THEN NULL ELSE coalesce(preparing_at, clock_timestamp()) END,
      ready_at = CASE WHEN v_new = 'ready' THEN clock_timestamp() ELSE NULL END,
      prep_updated_at = clock_timestamp()
    WHERE id = p_item_id;
    PERFORM set_config('app.prep_status_rpc', '', true);

    SELECT name INTO v_name FROM app_users WHERE id = auth.uid();
    INSERT INTO comanda_item_status_history (comanda_item_id, comanda_id, prep_sector, stage, from_status, to_status, user_id, user_name)
    VALUES (p_item_id, v_item.comanda_id, v_item.prep_sector, NULL, v_item.prep_status, v_new, auth.uid(), v_name);

    IF v_new = 'ready' THEN
      PERFORM log_comanda_event(v_item.comanda_id, 'prep_status',
        'Liberado para entrega: ' || fmt_qty(v_item.quantity) || '× ' || v_item.product_name,
        jsonb_build_object('item_id', p_item_id, 'status', v_new));
    END IF;
  END IF;
  RETURN v_new;
END;
$$;

CREATE OR REPLACE FUNCTION send_comanda_order(p_comanda_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_status text;
  v_order comanda_orders;
  v_count int;
  v_item comanda_items;
  v_list text;
BEGIN
  SELECT name INTO v_name FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;

  SELECT status INTO v_status FROM comandas WHERE id = p_comanda_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda não encontrada'; END IF;
  IF v_status NOT IN ('open', 'awaiting_payment') THEN
    RAISE EXCEPTION 'Esta comanda não está aberta';
  END IF;

  SELECT count(*), string_agg(fmt_qty(quantity) || '× ' || product_name, ', ' ORDER BY created_at)
    INTO v_count, v_list
  FROM comanda_items WHERE comanda_id = p_comanda_id AND prep_status = 'draft';
  IF v_count = 0 THEN RAISE EXCEPTION 'Não há itens para enviar'; END IF;

  INSERT INTO comanda_orders (comanda_id, number, sent_by, sent_by_name)
  VALUES (p_comanda_id,
          coalesce((SELECT max(number) FROM comanda_orders WHERE comanda_id = p_comanda_id), 0) + 1,
          v_uid, v_name)
  RETURNING * INTO v_order;

  FOR v_item IN SELECT * FROM comanda_items WHERE comanda_id = p_comanda_id AND prep_status = 'draft' ORDER BY created_at LOOP
    PERFORM set_config('app.prep_status_rpc', '1', true);
    UPDATE comanda_items SET
      order_id = v_order.id,
      sent_at = v_order.sent_at,
      prep_status = CASE WHEN prep_flow = 'none' THEN 'ready' ELSE 'waiting_production' END,
      ready_at = CASE WHEN prep_flow = 'none' THEN v_order.sent_at ELSE NULL END,
      prep_updated_at = clock_timestamp()
    WHERE id = v_item.id;
    PERFORM set_config('app.prep_status_rpc', '', true);

    IF v_item.prep_flow IN ('grill', 'grill_kitchen') THEN
      INSERT INTO comanda_item_stages (comanda_item_id, comanda_id, sector, created_at) VALUES (v_item.id, p_comanda_id, 'grill', v_order.sent_at);
    END IF;
    IF v_item.prep_flow IN ('kitchen', 'grill_kitchen') THEN
      INSERT INTO comanda_item_stages (comanda_item_id, comanda_id, sector, created_at) VALUES (v_item.id, p_comanda_id, 'kitchen', v_order.sent_at);
    END IF;
    INSERT INTO comanda_item_status_history (comanda_item_id, comanda_id, prep_sector, stage, from_status, to_status, user_id, user_name)
    VALUES (v_item.id, p_comanda_id, v_item.prep_sector, NULL, 'draft',
            CASE WHEN v_item.prep_flow = 'none' THEN 'ready' ELSE 'waiting_production' END, v_uid, v_name);
  END LOOP;

  PERFORM log_comanda_event(p_comanda_id, 'order_sent',
    'Pedido #' || v_order.number || ' enviado para a produção: ' || v_list,
    jsonb_build_object('order_id', v_order.id, 'number', v_order.number, 'items', v_count));

  RETURN jsonb_build_object('order_id', v_order.id, 'number', v_order.number, 'items', v_count);
END;
$$;
REVOKE EXECUTE ON FUNCTION send_comanda_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION send_comanda_order(uuid) TO authenticated;

-- Log: cancelamento já registra a própria mensagem
CREATE OR REPLACE FUNCTION trg_comanda_item_events() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_label text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_label := fmt_qty(OLD.quantity) || '× ' || OLD.product_name
      || coalesce(' — ' || nullif(OLD.option_label, ''), '');
    PERFORM log_comanda_event(OLD.comanda_id, 'item_removed', 'Item removido: ' || v_label,
      jsonb_build_object('product_id', OLD.product_id, 'product_name', OLD.product_name,
        'quantity', OLD.quantity, 'unit_price', OLD.unit_price, 'total', OLD.total,
        'option', OLD.option_label, 'notes', OLD.notes));
    RETURN OLD;
  END IF;

  v_label := fmt_qty(NEW.quantity) || '× ' || NEW.product_name
    || coalesce(' — ' || nullif(NEW.option_label, ''), '');

  IF TG_OP = 'INSERT' THEN
    PERFORM log_comanda_event(NEW.comanda_id, 'item_added',
      'Item lançado: ' || v_label || ' (R$ ' || replace(NEW.total::text, '.', ',') || ')'
        || coalesce(' — obs.: ' || nullif(NEW.notes, ''), ''),
      jsonb_build_object('product_id', NEW.product_id, 'product_name', NEW.product_name,
        'quantity', NEW.quantity, 'unit_price', NEW.unit_price, 'total', NEW.total,
        'option', NEW.option_label, 'notes', NEW.notes));
    RETURN NEW;
  END IF;

  -- UPDATE
  IF (NEW.quantity IS DISTINCT FROM OLD.quantity OR NEW.total IS DISTINCT FROM OLD.total)
     AND coalesce(current_setting('app.item_cancel', true), '') <> '1' THEN
    PERFORM log_comanda_event(NEW.comanda_id, 'item_changed',
      'Quantidade alterada: ' || NEW.product_name || ' de ' || fmt_qty(OLD.quantity) || ' para ' || fmt_qty(NEW.quantity),
      jsonb_build_object('old_quantity', OLD.quantity, 'new_quantity', NEW.quantity,
        'old_total', OLD.total, 'new_total', NEW.total));
  END IF;
  IF NEW.option_label IS DISTINCT FROM OLD.option_label THEN
    PERFORM log_comanda_event(NEW.comanda_id, 'item_changed',
      'Opção alterada: ' || NEW.product_name || ' — ' || coalesce(OLD.option_label, '(nenhuma)')
        || ' → ' || coalesce(NEW.option_label, '(nenhuma)'));
  END IF;
  IF NEW.notes IS DISTINCT FROM OLD.notes THEN
    PERFORM log_comanda_event(NEW.comanda_id, 'item_changed',
      CASE WHEN coalesce(NEW.notes, '') = '' THEN 'Observação removida: ' || NEW.product_name
           ELSE 'Observação em ' || NEW.product_name || ': ' || NEW.notes END);
  END IF;
  RETURN NEW;
END;
$$;

-- ============================== FECHAMENTO: ignora cancelados ==============================
CREATE OR REPLACE FUNCTION close_comanda(
  p_comanda_id uuid,
  p_payments jsonb,
  p_user_id uuid,
  p_user_role text,
  p_allow_negative_stock boolean
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_comanda comandas%ROWTYPE;
  v_items RECORD;
  v_sale_id uuid;
  v_session cash_sessions%ROWTYPE;
  v_cash numeric(10,2) := 0;
  v_pix numeric(10,2) := 0;
  v_debit numeric(10,2) := 0;
  v_credit numeric(10,2) := 0;
  v_paid numeric(10,2) := 0;
  v_payment jsonb;
  v_method text;
  v_amount numeric(10,2);
  v_uid uuid := auth.uid();
  v_uname text;
  v_is_admin boolean;
  v_allow_negative boolean;
  v_stock numeric;
  v_bill jsonb;
  v_total numeric(10,2);
  v_change numeric(10,2) := 0;
  v_cfg jsonb := coalesce((SELECT value FROM settings WHERE key = 'loyalty'), '{}'::jsonb);
  v_stamps int;
  v_balance int;
BEGIN
  SELECT (role = 'admin'), name INTO v_is_admin, v_uname FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  v_allow_negative := COALESCE(p_allow_negative_stock, false) AND v_is_admin;

  IF jsonb_typeof(p_payments) = 'string' THEN p_payments := (p_payments #>> '{}')::jsonb; END IF;
  IF jsonb_typeof(p_payments) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Formato de pagamento inválido'; END IF;

  SELECT * INTO v_comanda FROM comandas WHERE id = p_comanda_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda não encontrada'; END IF;
  IF v_comanda.status NOT IN ('open', 'awaiting_payment') THEN
    RAISE EXCEPTION 'Comanda já foi % — não é possível fechá-la novamente', v_comanda.status;
  END IF;
  IF EXISTS (SELECT 1 FROM sales WHERE comanda_id = p_comanda_id) THEN
    RAISE EXCEPTION 'Esta comanda já possui venda registrada';
  END IF;
  IF EXISTS (SELECT 1 FROM comanda_items WHERE comanda_id = p_comanda_id AND prep_status = 'draft') THEN
    RAISE EXCEPTION 'Há itens não enviados nesta comanda. Envie para a produção ou remova antes de fechar.';
  END IF;

  v_bill := comanda_bill(p_comanda_id);
  v_total := (v_bill->>'total')::numeric;

  FOR v_payment IN SELECT * FROM jsonb_array_elements(p_payments) LOOP
    v_method := v_payment->>'method';
    v_amount := (v_payment->>'amount')::numeric;
    IF v_amount IS NULL OR v_amount <= 0 THEN RAISE EXCEPTION 'Valor de pagamento inválido'; END IF;
    v_paid := v_paid + v_amount;
    CASE v_method
      WHEN 'cash' THEN v_cash := v_cash + v_amount;
      WHEN 'pix' THEN v_pix := v_pix + v_amount;
      WHEN 'card_debit' THEN v_debit := v_debit + v_amount;
      WHEN 'card_credit' THEN v_credit := v_credit + v_amount;
      ELSE RAISE EXCEPTION 'Forma de pagamento inválida: %', v_method;
    END CASE;
  END LOOP;

  IF v_total > 0 AND v_paid <= 0 THEN RAISE EXCEPTION 'Nenhum pagamento informado'; END IF;
  IF v_paid + 0.01 < v_total THEN
    RAISE EXCEPTION 'Pagamento insuficiente: recebido R$ % de R$ %', to_char(v_paid, 'FM999999990.00'), to_char(v_total, 'FM999999990.00');
  END IF;
  v_change := greatest(0, v_paid - v_total);
  IF v_change > 0 THEN
    IF v_change > v_cash + 0.001 THEN RAISE EXCEPTION 'Troco só pode ser dado em dinheiro'; END IF;
    v_cash := v_cash - v_change;
  END IF;

  SELECT * INTO v_session FROM cash_sessions WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Não há caixa aberto. Abra o caixa antes de fechar comandas'; END IF;

  FOR v_items IN
    SELECT ci.product_id, ci.quantity, p.track_stock, p.name AS product_name
    FROM comanda_items ci JOIN products p ON p.id = ci.product_id
    WHERE ci.comanda_id = p_comanda_id AND ci.prep_status <> 'cancelled' AND ci.quantity > 0
  LOOP
    IF v_items.track_stock THEN
      SELECT current_stock INTO v_stock FROM products WHERE id = v_items.product_id FOR UPDATE;
      IF v_stock < v_items.quantity AND NOT v_allow_negative THEN
        RAISE EXCEPTION 'Estoque insuficiente para "%" (disponível: %)', v_items.product_name, v_stock;
      END IF;
      UPDATE products SET current_stock = current_stock - v_items.quantity, updated_at = now() WHERE id = v_items.product_id;
      INSERT INTO stock_movements (product_id, type, quantity, description, user_id)
      VALUES (v_items.product_id, 'sale', v_items.quantity, 'Venda — ' || coalesce(v_comanda.label, 'comanda'), v_uid);
    END IF;
  END LOOP;

  INSERT INTO sales (comanda_id, total, payments, sold_by, subtotal, service_fee, discount, delivery_fee, change_amount)
  VALUES (p_comanda_id, v_total, p_payments, v_uid, (v_bill->>'subtotal')::numeric, (v_bill->>'service_fee')::numeric,
          (v_bill->>'discount')::numeric, (v_bill->>'delivery_fee')::numeric, v_change)
  RETURNING id INTO v_sale_id;

  IF v_cash > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_cash', 'Venda ' || coalesce(v_comanda.label, '') || ' — dinheiro', v_cash, p_comanda_id, v_uid);
  END IF;
  IF v_pix > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_pix', 'Venda ' || coalesce(v_comanda.label, '') || ' — PIX', v_pix, p_comanda_id, v_uid);
  END IF;
  IF v_debit > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_card_debit', 'Venda ' || coalesce(v_comanda.label, '') || ' — cartão débito', v_debit, p_comanda_id, v_uid);
  END IF;
  IF v_credit > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_card_credit', 'Venda ' || coalesce(v_comanda.label, '') || ' — cartão crédito', v_credit, p_comanda_id, v_uid);
  END IF;

  UPDATE cash_sessions SET
    total_sales_cash = total_sales_cash + v_cash,
    total_sales_pix = total_sales_pix + v_pix,
    total_sales_card_debit = total_sales_card_debit + v_debit,
    total_sales_card_credit = total_sales_card_credit + v_credit
  WHERE id = v_session.id;

  UPDATE comandas SET status = 'closed', closed_by = v_uid, closed_at = now() WHERE id = p_comanda_id;

  -- Fidelidade: selos pelos itens da categoria do programa (cortesias não contam)
  IF v_comanda.customer_id IS NOT NULL AND coalesce((v_cfg->>'enabled')::boolean, false) THEN
    SELECT coalesce(sum(ci.quantity), 0)::int INTO v_stamps
    FROM comanda_items ci
    JOIN products p ON p.id = ci.product_id
    JOIN product_categories pc ON pc.id = p.category_id
    WHERE ci.comanda_id = p_comanda_id AND NOT ci.is_courtesy AND pc.name = v_cfg->>'category';
    IF v_stamps > 0 THEN
      UPDATE customers SET loyalty_stamps = loyalty_stamps + v_stamps WHERE id = v_comanda.customer_id
      RETURNING loyalty_stamps INTO v_balance;
      INSERT INTO loyalty_transactions (customer_id, comanda_id, stamps, balance_after, reason, user_id, user_name)
      VALUES (v_comanda.customer_id, p_comanda_id, v_stamps, v_balance, 'Compra — ' || coalesce(v_comanda.label, 'comanda'), v_uid, v_uname);
    END IF;
  END IF;

  RETURN v_sale_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION close_comanda(uuid, jsonb, uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION close_comanda(uuid, jsonb, uuid, text, boolean) TO authenticated;
