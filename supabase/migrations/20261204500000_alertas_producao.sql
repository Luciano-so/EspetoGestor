/*
# Alertas de produção (cancelamento de comanda e remoção de item)

Unifica os avisos que o painel de cada setor precisa mostrar até alguém confirmar ("Ciente"):
  - comanda cancelada com item em preparo/pronto (antes: colunas em comanda_item_stages)
  - item removido da comanda enquanto estava em preparo/pronto (novo)

O alerta guarda uma cópia do item (mesa, produto, quantidade), porque um item removido
deixa de existir. Itens que ainda estavam "aguardando" apenas saem da fila, sem alerta.
*/

CREATE TABLE IF NOT EXISTS production_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sector text NOT NULL CHECK (sector IN ('grill', 'kitchen')),
  kind text NOT NULL CHECK (kind IN ('comanda_cancelled', 'item_removed')),
  comanda_id uuid REFERENCES comandas(id) ON DELETE CASCADE,
  comanda_item_id uuid,                 -- sem FK: o item pode ter sido removido
  table_number int,
  customer_name text,
  product_name text NOT NULL,
  variant_label text,
  option_label text,
  quantity numeric(10,3) NOT NULL,
  stage_status text NOT NULL,           -- situação da etapa quando o alerta foi gerado
  reason text,                          -- motivo do cancelamento, quando houver
  created_by uuid,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ack_at timestamptz,
  ack_by uuid,
  ack_by_name text
);
CREATE INDEX IF NOT EXISTS production_alerts_open_idx ON production_alerts (sector, created_at) WHERE ack_at IS NULL;

ALTER TABLE production_alerts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pa_select" ON production_alerts;
CREATE POLICY "pa_select" ON production_alerts FOR SELECT TO authenticated USING (true);
-- Sem escrita direta: só gatilhos e a função de ciência.

-- Gera alertas para as etapas iniciadas de um item (usado pelos dois gatilhos)
CREATE OR REPLACE FUNCTION create_production_alerts(p_item comanda_items, p_kind text, p_reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_table int;
  v_customer text;
  v_name text;
BEGIN
  IF p_item.prep_status = 'delivered' THEN RETURN; END IF;
  SELECT t.number, c.customer_name INTO v_table, v_customer
  FROM comandas c LEFT JOIN dining_tables t ON t.id = c.table_id WHERE c.id = p_item.comanda_id;
  SELECT name INTO v_name FROM app_users WHERE id = auth.uid();

  INSERT INTO production_alerts (sector, kind, comanda_id, comanda_item_id, table_number, customer_name,
    product_name, variant_label, option_label, quantity, stage_status, reason, created_by, created_by_name)
  SELECT s.sector, p_kind, p_item.comanda_id, p_item.id, v_table, v_customer,
    p_item.product_name, p_item.variant_label, p_item.option_label, p_item.quantity, s.status, p_reason, auth.uid(), v_name
  FROM comanda_item_stages s
  WHERE s.comanda_item_id = p_item.id AND s.status IN ('in_progress', 'done');
END;
$$;
REVOKE EXECUTE ON FUNCTION create_production_alerts(comanda_items, text, text) FROM PUBLIC, anon, authenticated;

-- Comanda cancelada
CREATE OR REPLACE FUNCTION trg_comanda_cancel_production() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_item comanda_items;
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    FOR v_item IN SELECT * FROM comanda_items WHERE comanda_id = NEW.id LOOP
      PERFORM create_production_alerts(v_item, 'comanda_cancelled', NEW.cancel_reason);
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

-- Item removido da comanda (antes de apagar, enquanto as etapas ainda existem)
CREATE OR REPLACE FUNCTION trg_comanda_item_removed_alert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_comanda_status text;
BEGIN
  SELECT status INTO v_comanda_status FROM comandas WHERE id = OLD.comanda_id;
  -- Só quando o item sai de uma comanda ativa (não ao apagar dados de uma comanda inteira)
  IF v_comanda_status IN ('open', 'awaiting_payment') THEN
    PERFORM create_production_alerts(OLD, 'item_removed', NULL);
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS comanda_item_removed_alert_trg ON comanda_items;
CREATE TRIGGER comanda_item_removed_alert_trg BEFORE DELETE ON comanda_items
FOR EACH ROW EXECUTE FUNCTION trg_comanda_item_removed_alert();

-- Ciência
CREATE OR REPLACE FUNCTION ack_production_alert(p_alert_id uuid, p_sector text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_alert production_alerts;
BEGIN
  SELECT name INTO v_name FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;

  SELECT * INTO v_alert FROM production_alerts WHERE id = p_alert_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aviso não encontrado'; END IF;
  IF v_alert.sector <> p_sector THEN RAISE EXCEPTION 'Este aviso pertence a outro setor'; END IF;
  IF v_alert.ack_at IS NOT NULL THEN RETURN; END IF;

  UPDATE production_alerts SET ack_at = clock_timestamp(), ack_by = v_uid, ack_by_name = v_name WHERE id = p_alert_id;

  IF v_alert.comanda_id IS NOT NULL THEN
    PERFORM log_comanda_event(v_alert.comanda_id, 'prep_status',
      CASE v_alert.sector WHEN 'grill' THEN 'Churrasqueira' ELSE 'Cozinha' END
        || CASE v_alert.kind WHEN 'item_removed' THEN ' ciente da remoção: ' ELSE ' ciente do cancelamento: ' END
        || fmt_qty(v_alert.quantity) || '× ' || v_alert.product_name,
      jsonb_build_object('alert_id', p_alert_id, 'stage', v_alert.sector, 'status', 'ack'));
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION ack_production_alert(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION ack_production_alert(uuid, text) TO authenticated;

-- Migra avisos de cancelamento ainda não confirmados do modelo anterior
INSERT INTO production_alerts (sector, kind, comanda_id, comanda_item_id, table_number, customer_name,
  product_name, variant_label, option_label, quantity, stage_status, reason, created_at)
SELECT s.sector, 'comanda_cancelled', s.comanda_id, i.id, t.number, c.customer_name,
  i.product_name, i.variant_label, i.option_label, i.quantity, s.status, s.cancel_reason, s.cancelled_at
FROM comanda_item_stages s
JOIN comanda_items i ON i.id = s.comanda_item_id
JOIN comandas c ON c.id = s.comanda_id
LEFT JOIN dining_tables t ON t.id = c.table_id
WHERE s.cancelled_at IS NOT NULL AND s.cancel_ack_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM production_alerts a WHERE a.comanda_item_id = i.id AND a.sector = s.sector);
UPDATE comanda_item_stages SET cancel_ack_at = clock_timestamp(), cancel_ack_by_name = 'migrado para production_alerts'
WHERE cancelled_at IS NOT NULL AND cancel_ack_at IS NULL;

DROP FUNCTION IF EXISTS ack_stage_cancellation(uuid, text);

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE production_alerts;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
