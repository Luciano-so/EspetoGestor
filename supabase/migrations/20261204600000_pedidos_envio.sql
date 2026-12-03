/*
# Envio confirmado para a produção e pedidos separados por rodada

Antes: cada item lançado já ia direto para a churrasqueira/cozinha.
Agora:
  - O item lançado fica como RASCUNHO (prep_status = 'draft', "Não enviado"):
    pode ser alterado ou removido livremente, sem gerar nada na produção.
  - "Enviar para produção" (send_comanda_order) junta todos os rascunhos da comanda
    num PEDIDO numerado (#1, #2, ...) com horário e usuário, e só então cria as etapas.
  - Não é possível pedir a conta nem fechar a comanda com itens não enviados.

comanda_orders: um registro por envio (rodada) da comanda.
comanda_items.order_id / sent_at: a qual pedido o item pertence e quando foi enviado.
*/

CREATE TABLE IF NOT EXISTS comanda_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comanda_id uuid NOT NULL REFERENCES comandas(id) ON DELETE CASCADE,
  number int NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  sent_by uuid,
  sent_by_name text,
  UNIQUE (comanda_id, number)
);
CREATE INDEX IF NOT EXISTS comanda_orders_comanda_idx ON comanda_orders (comanda_id, number);

ALTER TABLE comanda_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "co_select" ON comanda_orders;
CREATE POLICY "co_select" ON comanda_orders FOR SELECT TO authenticated USING (true);

ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS order_id uuid REFERENCES comanda_orders(id) ON DELETE SET NULL;
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS sent_at timestamptz;
CREATE INDEX IF NOT EXISTS comanda_items_order_idx ON comanda_items (order_id);

-- Novo status 'draft'
ALTER TABLE comanda_items DROP CONSTRAINT IF EXISTS comanda_items_prep_status_check;
ALTER TABLE comanda_items ADD CONSTRAINT comanda_items_prep_status_check
  CHECK (prep_status IN ('draft', 'none', 'waiting_production', 'in_production', 'waiting_kitchen', 'waiting_grill', 'ready', 'delivered'));

-- Itens que já existiam: considerados enviados, cada comanda ganha o "Pedido #1"
INSERT INTO comanda_orders (comanda_id, number, sent_at, sent_by, sent_by_name)
SELECT c.id, 1, min(i.created_at), c.opened_by, u.name
FROM comandas c
JOIN comanda_items i ON i.comanda_id = c.id
LEFT JOIN app_users u ON u.id = c.opened_by
WHERE NOT EXISTS (SELECT 1 FROM comanda_orders o WHERE o.comanda_id = c.id)
GROUP BY c.id, c.opened_by, u.name;

ALTER TABLE comanda_items DISABLE TRIGGER comanda_item_prep_guard_trg;
ALTER TABLE comanda_items DISABLE TRIGGER comanda_item_events_trg;
UPDATE comanda_items i SET order_id = o.id, sent_at = coalesce(i.sent_at, i.created_at)
FROM comanda_orders o
WHERE o.comanda_id = i.comanda_id AND o.number = 1 AND i.order_id IS NULL;
ALTER TABLE comanda_items ENABLE TRIGGER comanda_item_events_trg;
ALTER TABLE comanda_items ENABLE TRIGGER comanda_item_prep_guard_trg;

-- Protege também os campos de envio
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
    OR NEW.sent_at IS DISTINCT FROM OLD.sent_at) THEN
    RAISE EXCEPTION 'O status de produção só pode ser alterado pelos painéis';
  END IF;
  RETURN NEW;
END;
$$;

-- Lançamento: entra como rascunho (sem etapas)
CREATE OR REPLACE FUNCTION trg_comanda_item_prep_defaults() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_flow text;
BEGIN
  SELECT p.prep_sector, coalesce(v.prep_flow, p.prep_flow), coalesce(nullif(v.description, ''), nullif(p.description, ''))
    INTO NEW.prep_sector, v_flow, NEW.item_description
  FROM products p
  LEFT JOIN product_variants v ON v.product_id = p.id AND v.name = NEW.variant_label
  WHERE p.id = NEW.product_id;

  NEW.prep_sector := coalesce(NEW.prep_sector, 'other');
  NEW.prep_flow := coalesce(v_flow, 'none');
  NEW.prep_status := 'draft';
  NEW.order_id := NULL;
  NEW.sent_at := NULL;
  NEW.preparing_at := NULL;
  NEW.ready_at := NULL;
  NEW.delivered_at := NULL;
  NEW.delivered_by := NULL;
  NEW.delivered_by_name := NULL;
  NEW.prep_updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

-- As etapas passam a ser criadas no envio, não no lançamento
DROP TRIGGER IF EXISTS comanda_item_prep_history_trg ON comanda_items;

-- A lógica central ignora rascunhos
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
  IF NOT FOUND OR v_item.prep_status IN ('draft', 'none', 'delivered') THEN
    RETURN v_item.prep_status;
  END IF;

  SELECT count(*), count(*) FILTER (WHERE status = 'done'), count(*) FILTER (WHERE status <> 'pending'),
         max(status) FILTER (WHERE sector = 'grill'), max(status) FILTER (WHERE sector = 'kitchen')
    INTO v_total, v_done, v_started, v_grill, v_kitchen
  FROM comanda_item_stages WHERE comanda_item_id = p_item_id;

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

-- Envio: cria o pedido, marca os itens e gera as etapas de produção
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
      prep_status = CASE WHEN prep_flow = 'none' THEN 'none' ELSE 'waiting_production' END,
      prep_updated_at = clock_timestamp()
    WHERE id = v_item.id;
    PERFORM set_config('app.prep_status_rpc', '', true);

    IF v_item.prep_flow IN ('grill', 'grill_kitchen') THEN
      INSERT INTO comanda_item_stages (comanda_item_id, comanda_id, sector, created_at) VALUES (v_item.id, p_comanda_id, 'grill', v_order.sent_at);
    END IF;
    IF v_item.prep_flow IN ('kitchen', 'grill_kitchen') THEN
      INSERT INTO comanda_item_stages (comanda_item_id, comanda_id, sector, created_at) VALUES (v_item.id, p_comanda_id, 'kitchen', v_order.sent_at);
    END IF;
    IF v_item.prep_flow <> 'none' THEN
      INSERT INTO comanda_item_status_history (comanda_item_id, comanda_id, prep_sector, stage, from_status, to_status, user_id, user_name)
      VALUES (v_item.id, p_comanda_id, v_item.prep_sector, NULL, 'draft', 'waiting_production', v_uid, v_name);
    END IF;
  END LOOP;

  PERFORM log_comanda_event(p_comanda_id, 'order_sent',
    'Pedido #' || v_order.number || ' enviado para a produção: ' || v_list,
    jsonb_build_object('order_id', v_order.id, 'number', v_order.number, 'items', v_count));

  RETURN jsonb_build_object('order_id', v_order.id, 'number', v_order.number, 'items', v_count);
END;
$$;
REVOKE EXECUTE ON FUNCTION send_comanda_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION send_comanda_order(uuid) TO authenticated;

-- Não pede a conta / não fecha com itens não enviados
CREATE OR REPLACE FUNCTION trg_comanda_block_drafts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status IN ('awaiting_payment', 'closed') AND OLD.status = 'open'
     AND EXISTS (SELECT 1 FROM comanda_items WHERE comanda_id = NEW.id AND prep_status = 'draft') THEN
    RAISE EXCEPTION 'Há itens não enviados nesta comanda. Envie para a produção ou remova antes de continuar.';
  END IF;
  IF NEW.status = 'closed' AND OLD.status = 'awaiting_payment'
     AND EXISTS (SELECT 1 FROM comanda_items WHERE comanda_id = NEW.id AND prep_status = 'draft') THEN
    RAISE EXCEPTION 'Há itens não enviados nesta comanda. Envie para a produção ou remova antes de fechar.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS comanda_block_drafts_trg ON comandas;
CREATE TRIGGER comanda_block_drafts_trg BEFORE UPDATE ON comandas
FOR EACH ROW EXECUTE FUNCTION trg_comanda_block_drafts();

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE comanda_orders;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
