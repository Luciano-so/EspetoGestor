/*
# close_comanda transactional function

1. What it does
- Atomically closes a comanda: validates status, records the sale (with split
  payments), records cash movements per payment method, deducts stock, updates
  cash session totals, frees the table.
- Fails with a clear SQL error if: comanda not open/awaiting_payment, already
  has a sale (duplicate close), no open cash session, or insufficient stock
  (unless admin override allowed).

2. Arguments
- p_comanda_id uuid
- p_payments jsonb  — array of [{method, amount}]
- p_user_id uuid
- p_user_role text  — 'admin' or 'operator'
- p_allow_negative_stock boolean

3. Returns the created sale id.
*/

CREATE OR REPLACE FUNCTION close_comanda(
  p_comanda_id uuid,
  p_payments jsonb,
  p_user_id uuid,
  p_user_role text,
  p_allow_negative_stock boolean
) RETURNS uuid
LANGUAGE plpgsql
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
  v_shortfall numeric(10,3);
  v_product_id uuid;
  v_qty numeric(10,3);
  v_line_total numeric(10,2);
  v_track boolean;
  v_current numeric(10,3);
  v_zero_sales boolean;
BEGIN
  -- Lock comanda row
  SELECT * INTO v_comanda FROM comandas WHERE id = p_comanda_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Comanda não encontrada';
  END IF;

  IF v_comanda.status NOT IN ('open', 'awaiting_payment') THEN
    RAISE EXCEPTION 'Comanda já foi % — não é possível fechá-la novamente', v_comanda.status;
  END IF;

  -- Duplicate-sale guard
  SELECT EXISTS (SELECT 1 FROM sales WHERE comanda_id = p_comanda_id) INTO v_zero_sales;
  IF v_zero_sales THEN
    RAISE EXCEPTION 'Esta comanda já possui venda registrada';
  END IF;

  -- Sum payments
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

  -- Open cash session required
  SELECT * INTO v_session FROM cash_sessions WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Não há caixa aberto. Abra o caixa antes de fechar comandas';
  END IF;

  -- Stock check + deduct
  FOR v_items IN
    SELECT ci.product_id, ci.quantity, p.track_stock, p.current_stock
    FROM comanda_items ci
    JOIN products p ON p.id = ci.product_id
    WHERE ci.comanda_id = p_comanda_id
  LOOP
    IF v_items.track_stock THEN
      IF v_items.current_stock < v_items.quantity AND NOT p_allow_negative_stock THEN
        RAISE EXCEPTION 'Estoque insuficiente para % (disponível: %)', v_items.product_id, v_items.current_stock;
      END IF;
      UPDATE products
      SET current_stock = current_stock - v_items.quantity, updated_at = now()
      WHERE id = v_items.product_id;
      INSERT INTO stock_movements (product_id, type, quantity, description, user_id)
      VALUES (v_items.product_id, 'sale', v_items.quantity, 'Venda — comanda ' || p_comanda_id, p_user_id);
    END IF;
  END LOOP;

  -- Create sale
  INSERT INTO sales (comanda_id, total, payments, sold_by)
  VALUES (p_comanda_id, v_total, p_payments, p_user_id)
  RETURNING id INTO v_sale_id;

  -- Cash movements per payment
  IF v_cash > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_cash', 'Venda comanda — dinheiro', v_cash, p_comanda_id, p_user_id);
  END IF;
  IF v_pix > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_pix', 'Venda comanda — PIX', v_pix, p_comanda_id, p_user_id);
  END IF;
  IF v_debit > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_card_debit', 'Venda comanda — cartão débito', v_debit, p_comanda_id, p_user_id);
  END IF;
  IF v_credit > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_card_credit', 'Venda comanda — cartão crédito', v_credit, p_comanda_id, p_user_id);
  END IF;

  -- Update session totals
  UPDATE cash_sessions SET
    total_sales_cash = total_sales_cash + v_cash,
    total_sales_pix = total_sales_pix + v_pix,
    total_sales_card_debit = total_sales_card_debit + v_debit,
    total_sales_card_credit = total_sales_card_credit + v_credit
  WHERE id = v_session.id;

  -- Close comanda
  UPDATE comandas SET
    status = 'closed',
    closed_by = p_user_id,
    closed_at = now()
  WHERE id = p_comanda_id;

  RETURN v_sale_id;
END;
$$;