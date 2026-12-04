/*
  Uma comanda não pode ser cancelada se algum item já foi enviado para a produção (esteiras) ou entregue.
  Nesse caso cada item deve ser cancelado individualmente (com aviso às esteiras); a regra vale no banco,
  mesmo que alguém tente cancelar por fora da tela.
*/
BEGIN;

CREATE OR REPLACE FUNCTION comandas_block_cancel_trg() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    IF EXISTS (
      SELECT 1 FROM comanda_items i
      WHERE i.comanda_id = NEW.id
        AND (i.prep_status IN ('waiting_production', 'in_production', 'waiting_kitchen', 'waiting_grill', 'ready', 'delivered')
             OR coalesce(i.delivered_quantity, 0) > 0)
    ) THEN
      RAISE EXCEPTION 'Esta comanda tem itens em produção ou já entregues e não pode ser cancelada. Cancele os itens um a um ou feche a conta.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS comandas_block_cancel ON comandas;
CREATE TRIGGER comandas_block_cancel BEFORE UPDATE OF status ON comandas
  FOR EACH ROW EXECUTE FUNCTION comandas_block_cancel_trg();

COMMIT;
