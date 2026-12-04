/*
  Corrige a mensagem da trava de cancelamento da comanda: a migration 20261207400000 pode ter sido aplicada
  com os acentos trocados por "?". Esta recria a função com o texto correto (sem mudar a regra).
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

COMMIT;
