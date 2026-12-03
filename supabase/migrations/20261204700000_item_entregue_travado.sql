/*
# Item entregue não pode ser removido nem alterado

Depois de entregue ao cliente, o item fica travado na comanda (quantidade, valor, observação,
opção e remoção). Continua aparecendo na conta normalmente.
*/

CREATE OR REPLACE FUNCTION trg_comanda_item_lock_delivered() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_comanda_status text;
BEGIN
  IF OLD.prep_status <> 'delivered' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  SELECT status INTO v_comanda_status FROM comandas WHERE id = OLD.comanda_id;
  -- Só vale enquanto a comanda está em uso (permite manutenção de comandas encerradas)
  IF v_comanda_status IN ('open', 'awaiting_payment') THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Este item já foi entregue e não pode ser removido';
    ELSIF NEW.quantity IS DISTINCT FROM OLD.quantity OR NEW.total IS DISTINCT FROM OLD.total
       OR NEW.unit_price IS DISTINCT FROM OLD.unit_price OR NEW.notes IS DISTINCT FROM OLD.notes
       OR NEW.option_label IS DISTINCT FROM OLD.option_label OR NEW.product_id IS DISTINCT FROM OLD.product_id THEN
      RAISE EXCEPTION 'Este item já foi entregue e não pode ser alterado';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS comanda_item_lock_delivered_trg ON comanda_items;
CREATE TRIGGER comanda_item_lock_delivered_trg BEFORE UPDATE OR DELETE ON comanda_items
FOR EACH ROW EXECUTE FUNCTION trg_comanda_item_lock_delivered();
