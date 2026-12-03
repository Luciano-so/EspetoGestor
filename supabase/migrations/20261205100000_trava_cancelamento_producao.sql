/*
# Produto: não permitir cancelar o item depois que a produção começar

products.lock_after_production: quando ligado, o item lançado não pode mais ser removido
da comanda assim que alguma etapa (churrasqueira/cozinha) tiver sido iniciada.
Enquanto todas as etapas estiverem "aguardando", a remoção continua permitida.
Item entregue continua travado para qualquer produto.
*/

ALTER TABLE products ADD COLUMN IF NOT EXISTS lock_after_production boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION trg_comanda_item_lock_delivered() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_comanda_status text;
BEGIN
  SELECT status INTO v_comanda_status FROM comandas WHERE id = OLD.comanda_id;
  -- Só vale enquanto a comanda está em uso (permite manutenção de comandas encerradas)
  IF v_comanda_status NOT IN ('open', 'awaiting_payment') THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF OLD.prep_status = 'delivered' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Este item já foi entregue e não pode ser removido';
    ELSIF NEW.quantity IS DISTINCT FROM OLD.quantity OR NEW.total IS DISTINCT FROM OLD.total
       OR NEW.unit_price IS DISTINCT FROM OLD.unit_price OR NEW.notes IS DISTINCT FROM OLD.notes
       OR NEW.option_label IS DISTINCT FROM OLD.option_label OR NEW.product_id IS DISTINCT FROM OLD.product_id THEN
      RAISE EXCEPTION 'Este item já foi entregue e não pode ser alterado';
    END IF;
  END IF;

  IF TG_OP = 'DELETE'
     AND EXISTS (SELECT 1 FROM products p WHERE p.id = OLD.product_id AND p.lock_after_production)
     AND EXISTS (SELECT 1 FROM comanda_item_stages s WHERE s.comanda_item_id = OLD.id AND s.status <> 'pending') THEN
    RAISE EXCEPTION 'Este item já entrou em produção e não pode ser cancelado';
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
