/*
# Estoque só muda por movimentação

1. O saldo (products.current_stock) não pode ser alterado diretamente pelo app:
   só pelas funções do banco (register_stock_movement e close_comanda), que registram
   a movimentação com motivo e usuário. Produto novo nasce com saldo 0 — o estoque
   inicial entra como movimentação de entrada.
2. stock_movements guarda o saldo antes/depois e o nome de quem fez, para o histórico.
*/

ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS balance_before numeric(10,3);
ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS balance_after numeric(10,3);
ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS user_name text;
-- Horário exato de cada movimentação (várias na mesma operação ficam em ordem)
ALTER TABLE stock_movements ALTER COLUMN created_at SET DEFAULT clock_timestamp();

-- Preenche saldo e usuário no momento da movimentação (o saldo do produto já foi atualizado)
CREATE OR REPLACE FUNCTION trg_stock_movement_fill() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  SELECT current_stock INTO NEW.balance_after FROM products WHERE id = NEW.product_id;
  NEW.balance_before := CASE WHEN NEW.type = 'in' THEN NEW.balance_after - NEW.quantity
                             ELSE NEW.balance_after + NEW.quantity END;
  IF NEW.user_name IS NULL THEN
    SELECT name INTO NEW.user_name FROM app_users WHERE id = coalesce(NEW.user_id, auth.uid());
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS stock_movement_fill_trg ON stock_movements;
CREATE TRIGGER stock_movement_fill_trg BEFORE INSERT ON stock_movements
FOR EACH ROW EXECUTE FUNCTION trg_stock_movement_fill();

-- Nomes nas movimentações antigas
UPDATE stock_movements m SET user_name = u.name FROM app_users u WHERE u.id = m.user_id AND m.user_name IS NULL;

-- Bloqueia alteração direta do saldo pelo app (as funções rodam como dono e passam)
CREATE OR REPLACE FUNCTION trg_products_stock_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.current_stock := 0;  -- estoque inicial entra como movimentação
    ELSIF NEW.current_stock IS DISTINCT FROM OLD.current_stock THEN
      RAISE EXCEPTION 'O saldo de estoque só pode ser alterado por movimentação (entrada, saída ou ajuste)';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS products_stock_guard_trg ON products;
CREATE TRIGGER products_stock_guard_trg BEFORE INSERT OR UPDATE ON products
FOR EACH ROW EXECUTE FUNCTION trg_products_stock_guard();
