/*
# Cancelamento de comanda com itens em produção

Quando uma comanda é cancelada e algum item já estava EM PREPARO ou PRONTO (ainda não entregue),
a etapa de cada setor recebe um aviso de cancelamento. O painel do setor mostra o aviso
até alguém confirmar que viu (ciência), registrando quem confirmou e quando.
Etapas que ainda não tinham começado (aguardando) simplesmente saem da fila.
*/

ALTER TABLE comanda_item_stages ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
ALTER TABLE comanda_item_stages ADD COLUMN IF NOT EXISTS cancel_reason text;
ALTER TABLE comanda_item_stages ADD COLUMN IF NOT EXISTS cancel_ack_at timestamptz;
ALTER TABLE comanda_item_stages ADD COLUMN IF NOT EXISTS cancel_ack_by uuid;
ALTER TABLE comanda_item_stages ADD COLUMN IF NOT EXISTS cancel_ack_by_name text;

CREATE INDEX IF NOT EXISTS comanda_item_stages_cancel_pending_idx
  ON comanda_item_stages (sector, cancelled_at) WHERE cancelled_at IS NOT NULL AND cancel_ack_at IS NULL;

CREATE OR REPLACE FUNCTION trg_comanda_cancel_production() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    UPDATE comanda_item_stages s SET cancelled_at = clock_timestamp(), cancel_reason = NEW.cancel_reason
    FROM comanda_items i
    WHERE s.comanda_item_id = i.id
      AND s.comanda_id = NEW.id
      AND s.status IN ('in_progress', 'done')
      AND i.prep_status <> 'delivered'
      AND s.cancelled_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS comanda_cancel_production_trg ON comandas;
CREATE TRIGGER comanda_cancel_production_trg AFTER UPDATE ON comandas
FOR EACH ROW EXECUTE FUNCTION trg_comanda_cancel_production();

CREATE OR REPLACE FUNCTION ack_stage_cancellation(p_stage_id uuid, p_sector text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_stage comanda_item_stages;
  v_item comanda_items;
BEGIN
  SELECT name INTO v_name FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;

  SELECT * INTO v_stage FROM comanda_item_stages WHERE id = p_stage_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aviso não encontrado'; END IF;
  IF v_stage.sector <> p_sector THEN RAISE EXCEPTION 'Este aviso pertence a outro setor'; END IF;
  IF v_stage.cancelled_at IS NULL OR v_stage.cancel_ack_at IS NOT NULL THEN RETURN; END IF;

  UPDATE comanda_item_stages
  SET cancel_ack_at = clock_timestamp(), cancel_ack_by = v_uid, cancel_ack_by_name = v_name
  WHERE id = p_stage_id;

  SELECT * INTO v_item FROM comanda_items WHERE id = v_stage.comanda_item_id;
  INSERT INTO comanda_item_status_history (comanda_item_id, comanda_id, prep_sector, stage, from_status, to_status, user_id, user_name)
  VALUES (v_stage.comanda_item_id, v_stage.comanda_id, coalesce(v_item.prep_sector, 'other'), v_stage.sector,
          v_stage.status, 'cancel_ack', v_uid, v_name);
  PERFORM log_comanda_event(v_stage.comanda_id, 'prep_status',
    CASE v_stage.sector WHEN 'grill' THEN 'Churrasqueira' ELSE 'Cozinha' END
      || ' ciente do cancelamento: ' || fmt_qty(v_item.quantity) || '× ' || v_item.product_name,
    jsonb_build_object('item_id', v_stage.comanda_item_id, 'stage', v_stage.sector, 'status', 'cancel_ack'));
END;
$$;

REVOKE EXECUTE ON FUNCTION ack_stage_cancellation(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION ack_stage_cancellation(uuid, text) TO authenticated;
