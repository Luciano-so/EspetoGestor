/*
# Segurança e estoque atômico

1. close_comanda
   - Não confia mais em p_user_id / p_user_role / p_allow_negative_stock vindos do navegador:
     usuário vem de auth.uid() e estoque negativo só é liberado para admin.
   - Trava a linha do produto (FOR UPDATE) antes de baixar estoque.
   - SECURITY DEFINER com search_path fixo (corrige aviso "search_path mutable").

2. register_stock_movement (nova)
   - Entrada/saída/ajuste de estoque em uma única transação, com trava da linha.

3. products_update
   - Somente admin altera produtos diretamente; operadores mexem no estoque só pelas funções.
*/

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
  v_total numeric(10,2) := 0;
  v_payment jsonb;
  v_method text;
  v_amount numeric(10,2);
  v_product_id uuid;
  v_zero_sales boolean;
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_allow_negative boolean;
  v_stock numeric;
BEGIN
  -- Identidade e permissão vêm da sessão, nunca dos parâmetros.
  SELECT (role = 'admin') INTO v_is_admin FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuário sem permissão';
  END IF;
  v_allow_negative := COALESCE(p_allow_negative_stock, false) AND v_is_admin;

  SELECT * INTO v_comanda FROM comandas WHERE id = p_comanda_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Comanda não encontrada';
  END IF;

  IF v_comanda.status NOT IN ('open', 'awaiting_payment') THEN
    RAISE EXCEPTION 'Comanda já foi % — não é possível fechá-la novamente', v_comanda.status;
  END IF;

  SELECT EXISTS (SELECT 1 FROM sales WHERE comanda_id = p_comanda_id) INTO v_zero_sales;
  IF v_zero_sales THEN
    RAISE EXCEPTION 'Esta comanda já possui venda registrada';
  END IF;

  FOR v_payment IN SELECT * FROM jsonb_array_elements(p_payments) LOOP
    v_method := v_payment->>'method';
    v_amount := (v_payment->>'amount')::numeric;
    IF v_amount IS NULL OR v_amount <= 0 THEN
      RAISE EXCEPTION 'Valor de pagamento inválido';
    END IF;
    v_total := v_total + v_amount;
    CASE v_method
      WHEN 'cash' THEN v_cash := v_cash + v_amount;
      WHEN 'pix' THEN v_pix := v_pix + v_amount;
      WHEN 'card_debit' THEN v_debit := v_debit + v_amount;
      WHEN 'card_credit' THEN v_credit := v_credit + v_amount;
      ELSE RAISE EXCEPTION 'Forma de pagamento inválida: %', v_method;
    END CASE;
  END LOOP;

  IF v_total <= 0 THEN
    RAISE EXCEPTION 'Nenhum pagamento informado';
  END IF;

  SELECT * INTO v_session FROM cash_sessions WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Não há caixa aberto. Abra o caixa antes de fechar comandas';
  END IF;

  FOR v_items IN
    SELECT ci.product_id, ci.quantity, p.track_stock, p.name AS product_name
    FROM comanda_items ci
    JOIN products p ON p.id = ci.product_id
    WHERE ci.comanda_id = p_comanda_id
  LOOP
    IF v_items.track_stock THEN
      SELECT current_stock INTO v_stock FROM products WHERE id = v_items.product_id FOR UPDATE;
      IF v_stock < v_items.quantity AND NOT v_allow_negative THEN
        RAISE EXCEPTION 'Estoque insuficiente para "%" (disponível: %)', v_items.product_name, v_stock;
      END IF;
      UPDATE products
      SET current_stock = current_stock - v_items.quantity, updated_at = now()
      WHERE id = v_items.product_id;
      INSERT INTO stock_movements (product_id, type, quantity, description, user_id)
      VALUES (v_items.product_id, 'sale', v_items.quantity, 'Venda — comanda ' || p_comanda_id, v_uid);
    END IF;
  END LOOP;

  INSERT INTO sales (comanda_id, total, payments, sold_by)
  VALUES (p_comanda_id, v_total, p_payments, v_uid)
  RETURNING id INTO v_sale_id;

  IF v_cash > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_cash', 'Venda comanda — dinheiro', v_cash, p_comanda_id, v_uid);
  END IF;
  IF v_pix > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_pix', 'Venda comanda — PIX', v_pix, p_comanda_id, v_uid);
  END IF;
  IF v_debit > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_card_debit', 'Venda comanda — cartão débito', v_debit, p_comanda_id, v_uid);
  END IF;
  IF v_credit > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_card_credit', 'Venda comanda — cartão crédito', v_credit, p_comanda_id, v_uid);
  END IF;

  UPDATE cash_sessions SET
    total_sales_cash = total_sales_cash + v_cash,
    total_sales_pix = total_sales_pix + v_pix,
    total_sales_card_debit = total_sales_card_debit + v_debit,
    total_sales_card_credit = total_sales_card_credit + v_credit
  WHERE id = v_session.id;

  UPDATE comandas SET
    status = 'closed',
    closed_by = v_uid,
    closed_at = now()
  WHERE id = p_comanda_id;

  RETURN v_sale_id;
END;
$$;


REVOKE EXECUTE ON FUNCTION close_comanda(uuid, jsonb, uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION close_comanda(uuid, jsonb, uuid, text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION register_stock_movement(
  p_product_id uuid,
  p_type text,
  p_quantity numeric,
  p_description text,
  p_allow_negative boolean DEFAULT false
) RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_stock numeric;
  v_new numeric;
BEGIN
  SELECT (role = 'admin') INTO v_is_admin FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuário sem permissão';
  END IF;
  IF p_type NOT IN ('in', 'out', 'adjustment') THEN
    RAISE EXCEPTION 'Tipo de movimentação inválido: %', p_type;
  END IF;
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantidade deve ser maior que zero';
  END IF;

  SELECT current_stock INTO v_stock FROM products
  WHERE id = p_product_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto não encontrado';
  END IF;

  v_new := v_stock + CASE WHEN p_type = 'in' THEN p_quantity ELSE -p_quantity END;
  IF v_new < 0 AND NOT (COALESCE(p_allow_negative, false) AND v_is_admin) THEN
    RAISE EXCEPTION 'Estoque insuficiente. Apenas administradores podem autorizar estoque negativo.';
  END IF;

  UPDATE products SET current_stock = v_new, updated_at = now() WHERE id = p_product_id;
  INSERT INTO stock_movements (product_id, type, quantity, description, user_id)
  VALUES (p_product_id, p_type, p_quantity, p_description, v_uid);

  RETURN v_new;
END;
$$;

REVOKE EXECUTE ON FUNCTION register_stock_movement(uuid, text, numeric, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION register_stock_movement(uuid, text, numeric, text, boolean) TO authenticated;

DROP POLICY IF EXISTS "products_update" ON products;
CREATE POLICY "products_update" ON products FOR UPDATE
TO authenticated
USING (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active))
WITH CHECK (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active));

-- Movimentações de estoque passam a ser gravadas só pelas funções acima.
DROP POLICY IF EXISTS "sm_insert" ON stock_movements;
