/*
  Formas de pagamento cadastráveis, relatórios agregados no banco e privacidade de usuários
    - payment_methods: formas de pagamento (as 4 antigas + novas, ex.: vale-refeição)
    - close_comanda / close_cash_session: usam a tabela; cada forma gera sua movimentação 'sale_<codigo>'
    - report_sales, report_cash, dashboard_summary: somas feitas no banco (não baixam mais as linhas)
    - app_users: operador enxerga só o próprio perfil (administrador vê todos)
*/
BEGIN;

-- ============================== USUÁRIOS ==============================
DROP POLICY IF EXISTS "app_users_select" ON app_users;
CREATE POLICY "app_users_select" ON app_users FOR SELECT TO authenticated
USING (auth.uid() = id OR is_admin());

-- ============================== FORMAS DE PAGAMENTO ==============================
CREATE TABLE IF NOT EXISTS payment_methods (
  code text PRIMARY KEY CHECK (code ~ '^[a-z0-9_]{2,30}$'),
  label text NOT NULL CHECK (length(trim(label)) > 0),
  short_label text,
  is_cash boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  builtin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE payment_methods ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payment_methods_select ON payment_methods;
CREATE POLICY payment_methods_select ON payment_methods FOR SELECT TO authenticated USING (true);
GRANT SELECT ON payment_methods TO authenticated;

INSERT INTO payment_methods (code, label, short_label, is_cash, sort_order, builtin) VALUES
  ('cash', 'Dinheiro', 'Dinheiro', true, 1, true),
  ('pix', 'PIX', 'Pix', false, 2, true),
  ('card_debit', 'Cartão de Débito', 'Débito', false, 3, true),
  ('card_credit', 'Cartão de Crédito', 'Crédito', false, 4, true)
ON CONFLICT (code) DO NOTHING;

CREATE OR REPLACE FUNCTION save_payment_method(p_code text, p_label text, p_short_label text, p_is_cash boolean, p_active boolean, p_sort int)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_existing payment_methods;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores podem alterar as formas de pagamento'; END IF;
  p_code := lower(trim(coalesce(p_code, '')));
  IF coalesce(trim(p_label), '') = '' THEN RAISE EXCEPTION 'Informe o nome da forma de pagamento'; END IF;
  SELECT * INTO v_existing FROM payment_methods WHERE code = p_code;
  IF FOUND THEN
    -- Dinheiro continua sendo dinheiro (troco e caixa dependem disso) e as formas padrão não são desativadas
    UPDATE payment_methods SET
      label = trim(p_label), short_label = nullif(trim(coalesce(p_short_label, '')), ''), sort_order = coalesce(p_sort, sort_order),
      is_cash = CASE WHEN builtin THEN is_cash ELSE coalesce(p_is_cash, is_cash) END,
      active = CASE WHEN code = 'cash' THEN true ELSE coalesce(p_active, active) END
    WHERE code = p_code;
  ELSE
    IF p_code !~ '^[a-z0-9_]{2,30}$' THEN RAISE EXCEPTION 'Código inválido (use letras minúsculas, números e _)'; END IF;
    INSERT INTO payment_methods (code, label, short_label, is_cash, active, sort_order)
    VALUES (p_code, trim(p_label), nullif(trim(coalesce(p_short_label, '')), ''), coalesce(p_is_cash, false), coalesce(p_active, true),
            coalesce(p_sort, (SELECT coalesce(max(sort_order), 0) + 1 FROM payment_methods)));
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION save_payment_method(text, text, text, boolean, boolean, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION save_payment_method(text, text, text, boolean, boolean, int) TO authenticated;

-- Movimentações de caixa passam a aceitar qualquer 'sale_<forma>'
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'cash_movements'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%sale_cash%'
  LOOP
    EXECUTE format('ALTER TABLE cash_movements DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;
DO $$ BEGIN
  ALTER TABLE cash_movements ADD CONSTRAINT cash_movements_type_check
    CHECK (type IN ('entry', 'withdrawal', 'expense') OR type LIKE 'sale\_%');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================== FECHAR COMANDA ==============================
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
  v_paid numeric(10,2) := 0;
  v_cash_paid numeric(10,2) := 0;
  v_by_method jsonb := '{}'::jsonb;
  v_payment jsonb;
  v_method text;
  v_pm payment_methods;
  v_amount numeric(10,2);
  v_uid uuid := auth.uid();
  v_uname text;
  v_is_admin boolean;
  v_allow_negative boolean;
  v_stock numeric;
  v_bill jsonb;
  v_total numeric(10,2);
  v_change numeric(10,2) := 0;
  v_change_code text;
  v_cfg jsonb := coalesce((SELECT value FROM settings WHERE key = 'loyalty'), '{}'::jsonb);
  v_stamps int;
  v_balance int;
  v_leg_cash numeric(10,2);
  v_leg_pix numeric(10,2);
  v_leg_debit numeric(10,2);
  v_leg_credit numeric(10,2);
  r record;
BEGIN
  SELECT (role = 'admin'), name INTO v_is_admin, v_uname FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  v_allow_negative := COALESCE(p_allow_negative_stock, false) AND v_is_admin;
  IF jsonb_typeof(p_payments) = 'string' THEN p_payments := (p_payments #>> '{}')::jsonb; END IF;
  IF jsonb_typeof(p_payments) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Formato de pagamento inválido'; END IF;
  SELECT * INTO v_comanda FROM comandas WHERE id = p_comanda_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda não encontrada'; END IF;
  IF v_comanda.status NOT IN ('open', 'awaiting_payment') THEN
    RAISE EXCEPTION 'Comanda já foi % — não é possível fechá-la novamente', v_comanda.status;
  END IF;
  IF EXISTS (SELECT 1 FROM sales WHERE comanda_id = p_comanda_id) THEN
    RAISE EXCEPTION 'Esta comanda já possui venda registrada';
  END IF;
  IF EXISTS (SELECT 1 FROM comanda_items WHERE comanda_id = p_comanda_id AND prep_status = 'draft') THEN
    RAISE EXCEPTION 'Há itens não enviados nesta comanda. Envie para a produção ou remova antes de fechar.';
  END IF;
  v_bill := comanda_bill(p_comanda_id);
  v_total := (v_bill->>'total')::numeric;

  FOR v_payment IN SELECT * FROM jsonb_array_elements(p_payments) LOOP
    v_method := v_payment->>'method';
    v_amount := (v_payment->>'amount')::numeric;
    IF v_amount IS NULL OR v_amount <= 0 THEN RAISE EXCEPTION 'Valor de pagamento inválido'; END IF;
    SELECT * INTO v_pm FROM payment_methods WHERE code = v_method AND active;
    IF NOT FOUND THEN RAISE EXCEPTION 'Forma de pagamento inválida ou desativada: %', v_method; END IF;
    v_paid := v_paid + v_amount;
    IF v_pm.is_cash THEN v_cash_paid := v_cash_paid + v_amount; END IF;
    v_by_method := jsonb_set(v_by_method, ARRAY[v_method], to_jsonb(coalesce((v_by_method->>v_method)::numeric, 0) + v_amount));
  END LOOP;

  IF v_total > 0 AND v_paid <= 0 THEN RAISE EXCEPTION 'Nenhum pagamento informado'; END IF;
  IF v_paid + 0.01 < v_total THEN
    RAISE EXCEPTION 'Pagamento insuficiente: recebido R$ % de R$ %', to_char(v_paid, 'FM999999990.00'), to_char(v_total, 'FM999999990.00');
  END IF;
  v_change := greatest(0, v_paid - v_total);
  IF v_change > 0 THEN
    IF v_change > v_cash_paid + 0.001 THEN RAISE EXCEPTION 'Troco só pode ser dado em dinheiro'; END IF;
    -- O troco sai da forma em dinheiro de maior valor recebido
    SELECT pm.code INTO v_change_code FROM payment_methods pm
    WHERE pm.is_cash AND v_by_method ? pm.code
    ORDER BY (v_by_method->>pm.code)::numeric DESC LIMIT 1;
    v_by_method := jsonb_set(v_by_method, ARRAY[v_change_code], to_jsonb((v_by_method->>v_change_code)::numeric - v_change));
  END IF;

  SELECT * INTO v_session FROM cash_sessions WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Não há caixa aberto. Abra o caixa antes de fechar comandas'; END IF;

  FOR v_items IN
    SELECT ci.product_id, ci.quantity, p.track_stock, p.name AS product_name
    FROM comanda_items ci JOIN products p ON p.id = ci.product_id
    WHERE ci.comanda_id = p_comanda_id AND ci.prep_status <> 'cancelled' AND ci.quantity > 0
  LOOP
    IF v_items.track_stock THEN
      SELECT current_stock INTO v_stock FROM products WHERE id = v_items.product_id FOR UPDATE;
      IF v_stock < v_items.quantity AND NOT v_allow_negative THEN
        RAISE EXCEPTION 'Estoque insuficiente para "%" (disponível: %)', v_items.product_name, v_stock;
      END IF;
      UPDATE products SET current_stock = current_stock - v_items.quantity, updated_at = now() WHERE id = v_items.product_id;
      INSERT INTO stock_movements (product_id, type, quantity, description, user_id)
      VALUES (v_items.product_id, 'sale', v_items.quantity, 'Venda — ' || coalesce(v_comanda.label, 'comanda'), v_uid);
    END IF;
  END LOOP;

  INSERT INTO sales (comanda_id, total, payments, sold_by, subtotal, service_fee, discount, delivery_fee, change_amount)
  VALUES (p_comanda_id, v_total, p_payments, v_uid, (v_bill->>'subtotal')::numeric, (v_bill->>'service_fee')::numeric,
          (v_bill->>'discount')::numeric, (v_bill->>'delivery_fee')::numeric, v_change)
  RETURNING id INTO v_sale_id;

  -- Uma movimentação de caixa por forma de pagamento (já sem o troco)
  FOR r IN SELECT pm.code, pm.label, (v_by_method->>pm.code)::numeric AS amount
           FROM payment_methods pm WHERE v_by_method ? pm.code
  LOOP
    IF r.amount > 0 THEN
      INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
      VALUES (v_session.id, 'sale_' || r.code, 'Venda ' || coalesce(v_comanda.label, '') || ' — ' || lower(r.label), r.amount, p_comanda_id, v_uid);
    END IF;
  END LOOP;

  -- Totais antigos da sessão continuam atualizados para as 4 formas padrão
  v_leg_cash := coalesce((v_by_method->>'cash')::numeric, 0);
  v_leg_pix := coalesce((v_by_method->>'pix')::numeric, 0);
  v_leg_debit := coalesce((v_by_method->>'card_debit')::numeric, 0);
  v_leg_credit := coalesce((v_by_method->>'card_credit')::numeric, 0);
  UPDATE cash_sessions SET
    total_sales_cash = total_sales_cash + v_leg_cash,
    total_sales_pix = total_sales_pix + v_leg_pix,
    total_sales_card_debit = total_sales_card_debit + v_leg_debit,
    total_sales_card_credit = total_sales_card_credit + v_leg_credit
  WHERE id = v_session.id;

  UPDATE comandas SET status = 'closed', closed_by = v_uid, closed_at = now() WHERE id = p_comanda_id;

  -- Fidelidade: selos pelos itens da categoria do programa (cortesias não contam)
  IF v_comanda.customer_id IS NOT NULL AND coalesce((v_cfg->>'enabled')::boolean, false) THEN
    SELECT coalesce(sum(ci.quantity), 0)::int INTO v_stamps
    FROM comanda_items ci
    JOIN products p ON p.id = ci.product_id
    JOIN product_categories pc ON pc.id = p.category_id
    WHERE ci.comanda_id = p_comanda_id AND NOT ci.is_courtesy AND pc.name = v_cfg->>'category';
    IF v_stamps > 0 THEN
      UPDATE customers SET loyalty_stamps = loyalty_stamps + v_stamps WHERE id = v_comanda.customer_id
      RETURNING loyalty_stamps INTO v_balance;
      INSERT INTO loyalty_transactions (customer_id, comanda_id, stamps, balance_after, reason, user_id, user_name)
      VALUES (v_comanda.customer_id, p_comanda_id, v_stamps, v_balance, 'Compra — ' || coalesce(v_comanda.label, 'comanda'), v_uid, v_uname);
    END IF;
  END IF;
  RETURN v_sale_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION close_comanda(uuid, jsonb, uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION close_comanda(uuid, jsonb, uuid, text, boolean) TO authenticated;

-- Fechamento do caixa: o esperado em dinheiro considera todas as formas marcadas como dinheiro
CREATE OR REPLACE FUNCTION close_cash_session(p_session_id uuid, p_counted numeric) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_s cash_sessions;
  v_expected numeric(10,2);
  v_diff numeric(10,2);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_users WHERE id = auth.uid() AND active) THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  IF p_counted IS NULL OR p_counted < 0 THEN RAISE EXCEPTION 'Valor contado inválido'; END IF;
  SELECT * INTO v_s FROM cash_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Caixa não encontrado'; END IF;
  IF v_s.status <> 'open' THEN RAISE EXCEPTION 'Este caixa já está fechado'; END IF;
  v_expected := v_s.opening_amount
    + coalesce((SELECT sum(m.amount) FROM cash_movements m JOIN payment_methods pm ON m.type = 'sale_' || pm.code
                WHERE m.session_id = p_session_id AND pm.is_cash), 0)
    + coalesce((SELECT sum(amount) FROM cash_movements WHERE session_id = p_session_id AND type = 'entry'), 0)
    - coalesce((SELECT sum(amount) FROM cash_movements WHERE session_id = p_session_id AND type IN ('withdrawal', 'expense')), 0);  v_diff := round(p_counted - v_expected, 2);
  UPDATE cash_sessions SET status = 'closed', closing_amount = p_counted, expected_amount = v_expected,
    difference = v_diff, closed_by = auth.uid(), closed_at = now()
  WHERE id = p_session_id;
  RETURN jsonb_build_object('expected', v_expected, 'difference', v_diff);
END;
$$;
REVOKE EXECUTE ON FUNCTION close_cash_session(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION close_cash_session(uuid, numeric) TO authenticated;

-- ============================== RELATÓRIOS ==============================
-- Total por forma de pagamento no período (valores líquidos, já sem troco)
CREATE OR REPLACE FUNCTION sales_by_method(p_from timestamptz, p_to timestamptz) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_object_agg(code, total), '{}'::jsonb) FROM (
    SELECT substr(type, 6) AS code, round(sum(amount), 2) AS total
    FROM cash_movements
    WHERE type LIKE 'sale\_%' AND created_at >= p_from AND created_at <= p_to
    GROUP BY 1
  ) t;
$$;
REVOKE EXECUTE ON FUNCTION sales_by_method(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sales_by_method(timestamptz, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION report_sales(p_from timestamptz, p_to timestamptz) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores'; END IF;
  SELECT jsonb_build_object(
    'count', (SELECT count(*) FROM sales WHERE created_at >= p_from AND created_at <= p_to),
    'total', (SELECT coalesce(sum(total), 0) FROM sales WHERE created_at >= p_from AND created_at <= p_to),
    'by_method', sales_by_method(p_from, p_to),
    'products', coalesce((
      SELECT jsonb_agg(jsonb_build_object('name', name, 'quantity', qty, 'total', total) ORDER BY qty DESC)
      FROM (
        SELECT ci.product_name AS name, sum(ci.quantity) AS qty, sum(ci.total) AS total
        FROM sales s JOIN comanda_items ci ON ci.comanda_id = s.comanda_id
        WHERE s.created_at >= p_from AND s.created_at <= p_to AND ci.prep_status <> 'cancelled'
        GROUP BY ci.product_name ORDER BY sum(ci.quantity) DESC LIMIT 50
      ) p), '[]'::jsonb),
    'sales', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', id, 'created_at', created_at, 'total', total, 'payments', payments) ORDER BY created_at DESC)
      FROM (SELECT id, created_at, total, payments FROM sales
            WHERE created_at >= p_from AND created_at <= p_to ORDER BY created_at DESC LIMIT 500) x), '[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END;
$$;
REVOKE EXECUTE ON FUNCTION report_sales(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION report_sales(timestamptz, timestamptz) TO authenticated;

-- Caixas do período com o total vendido por forma de pagamento (também usado na tela do Caixa)
CREATE OR REPLACE FUNCTION cash_sessions_with_methods(p_from timestamptz, p_to timestamptz, p_limit int DEFAULT 50) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('methods', coalesce(m.methods, '{}'::jsonb)) ORDER BY s.opened_at DESC), '[]'::jsonb)
  FROM (
    SELECT * FROM cash_sessions WHERE opened_at >= p_from AND opened_at <= p_to
    ORDER BY opened_at DESC LIMIT greatest(1, least(coalesce(p_limit, 50), 200))
  ) s
  LEFT JOIN LATERAL (
    SELECT jsonb_object_agg(code, total) AS methods FROM (
      SELECT substr(cm.type, 6) AS code, round(sum(cm.amount), 2) AS total
      FROM cash_movements cm WHERE cm.session_id = s.id AND cm.type LIKE 'sale\_%' GROUP BY 1) q
  ) m ON true
  WHERE EXISTS (SELECT 1 FROM app_users WHERE id = auth.uid() AND active);
$$;
REVOKE EXECUTE ON FUNCTION cash_sessions_with_methods(timestamptz, timestamptz, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION cash_sessions_with_methods(timestamptz, timestamptz, int) TO authenticated;
CREATE OR REPLACE FUNCTION dashboard_summary(p_day_start timestamptz) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'sales_total', (SELECT coalesce(sum(total), 0) FROM sales WHERE created_at >= p_day_start),
    'sales_count', (SELECT count(*) FROM sales WHERE created_at >= p_day_start),
    'by_method', sales_by_method(p_day_start, now()),
    'open_comandas', (SELECT count(*) FROM comandas WHERE status IN ('open', 'awaiting_payment')),
    'closed_today', (SELECT count(*) FROM comandas WHERE status = 'closed' AND closed_at >= p_day_start)
  )
  WHERE EXISTS (SELECT 1 FROM app_users WHERE id = auth.uid() AND active);
$$;
REVOKE EXECUTE ON FUNCTION dashboard_summary(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION dashboard_summary(timestamptz) TO authenticated;

COMMIT;
