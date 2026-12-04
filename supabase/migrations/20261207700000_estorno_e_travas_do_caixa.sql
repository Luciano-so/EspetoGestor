/*
  Segunda leva de correções do fluxo:
    1. Estorno de venda (somente administrador): devolve o dinheiro ao caixa aberto, repõe o estoque, desfaz os selos
       de fidelidade e reabre a comanda como "aguardando pagamento" para fechar de novo corretamente
    2. Cancelar item e fechar a conta ao mesmo tempo: o cancelamento espera o fechamento e é recusado se a conta fechou
    3. Caixa esquecido: opção de recusar vendas em um caixa aberto há mais de X horas (0 = desligado)
    4. Mover comanda de tipo (balcão/viagem/delivery -> mesa): recalcula taxa de serviço e entrega
*/
BEGIN;

-- ============================== 1. ESTORNO ==============================
CREATE TABLE IF NOT EXISTS sales_reversals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL,
  comanda_id uuid REFERENCES comandas(id) ON DELETE SET NULL,
  total numeric(10,2) NOT NULL,
  payments jsonb NOT NULL,
  sold_by uuid,
  sold_at timestamptz NOT NULL,
  reversed_at timestamptz NOT NULL DEFAULT now(),
  reversed_by uuid,
  reversed_by_name text,
  reason text NOT NULL
);
ALTER TABLE sales_reversals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sales_reversals_select ON sales_reversals;
CREATE POLICY sales_reversals_select ON sales_reversals FOR SELECT TO authenticated USING (is_admin());
GRANT SELECT ON sales_reversals TO authenticated;

CREATE OR REPLACE FUNCTION reverse_sale(p_comanda_id uuid, p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_c comandas;
  v_sale sales;
  v_session cash_sessions;
  v_old record;
  v_item record;
  v_tx record;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores podem estornar uma venda'; END IF;
  SELECT name INTO v_name FROM app_users WHERE id = v_uid;
  IF coalesce(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'Informe o motivo do estorno'; END IF;
  SELECT * INTO v_c FROM comandas WHERE id = p_comanda_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda não encontrada'; END IF;
  IF v_c.status <> 'closed' THEN RAISE EXCEPTION 'Só é possível estornar a venda de uma comanda fechada'; END IF;
  SELECT * INTO v_sale FROM sales WHERE comanda_id = p_comanda_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Esta comanda não tem venda para estornar'; END IF;
  IF EXISTS (SELECT 1 FROM comandas c WHERE c.table_id = v_c.table_id AND v_c.order_type = 'table'
             AND c.status IN ('open', 'awaiting_payment') AND c.id <> p_comanda_id) THEN
    RAISE EXCEPTION 'A mesa desta comanda já foi aberta de novo. Libere a mesa antes de estornar.';
  END IF;
  SELECT * INTO v_session FROM cash_sessions WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Abra o caixa antes de estornar: o valor devolvido sai do caixa aberto'; END IF;

  -- Dinheiro: lançamentos negativos por forma de pagamento no caixa aberto
  FOR v_old IN SELECT type, sum(amount) AS amount FROM cash_movements
               WHERE comanda_id = p_comanda_id AND type LIKE 'sale\_%' GROUP BY type HAVING sum(amount) > 0
  LOOP
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, v_old.type, 'Estorno ' || coalesce(v_c.label, 'comanda') || ' — ' || trim(p_reason), -v_old.amount, p_comanda_id, v_uid);
  END LOOP;

  -- Estoque: devolve o que foi baixado na venda
  FOR v_item IN
    SELECT ci.product_id, sum(ci.quantity) AS qty
    FROM comanda_items ci JOIN products p ON p.id = ci.product_id
    WHERE ci.comanda_id = p_comanda_id AND ci.prep_status <> 'cancelled' AND ci.quantity > 0 AND p.track_stock
    GROUP BY ci.product_id
  LOOP
    UPDATE products SET current_stock = current_stock + v_item.qty, updated_at = now() WHERE id = v_item.product_id;
    INSERT INTO stock_movements (product_id, type, quantity, description, user_id)
    VALUES (v_item.product_id, 'in', v_item.qty, 'Estorno de venda — ' || coalesce(v_c.label, 'comanda'), v_uid);
  END LOOP;

  -- Fidelidade: desfaz os selos ganhos nesta compra
  FOR v_tx IN SELECT customer_id, sum(stamps) AS stamps FROM loyalty_transactions
              WHERE comanda_id = p_comanda_id AND stamps > 0 AND reason LIKE 'Compra%' GROUP BY customer_id
  LOOP
    UPDATE customers SET loyalty_stamps = greatest(0, loyalty_stamps - v_tx.stamps) WHERE id = v_tx.customer_id;
    INSERT INTO loyalty_transactions (customer_id, comanda_id, stamps, balance_after, reason, user_id, user_name)
    SELECT v_tx.customer_id, p_comanda_id, -v_tx.stamps, loyalty_stamps, 'Estorno de venda', v_uid, v_name
    FROM customers WHERE id = v_tx.customer_id;
  END LOOP;

  -- Guarda a venda no histórico de estornos e libera a comanda para fechar de novo
  INSERT INTO sales_reversals (sale_id, comanda_id, total, payments, sold_by, sold_at, reversed_by, reversed_by_name, reason)
  VALUES (v_sale.id, p_comanda_id, v_sale.total, v_sale.payments, v_sale.sold_by, v_sale.created_at, v_uid, v_name, trim(p_reason));
  DELETE FROM sales WHERE id = v_sale.id;
  UPDATE comandas SET status = 'awaiting_payment', closed_at = NULL, closed_by = NULL WHERE id = p_comanda_id;

  PERFORM log_comanda_event(p_comanda_id, 'reopened', 'Venda estornada por ' || coalesce(v_name, 'administrador') || ' — ' || trim(p_reason), NULL);
END;
$$;
REVOKE EXECUTE ON FUNCTION reverse_sale(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION reverse_sale(uuid, text) TO authenticated;

-- ============================== 2. CANCELAR ITEM x FECHAR CONTA ==============================
CREATE OR REPLACE FUNCTION comanda_items_lock_comanda_trg() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_status text;
BEGIN
  -- Espera o fechamento da conta (que trava a comanda) terminar e confere o estado depois
  SELECT status INTO v_status FROM comandas WHERE id = NEW.comanda_id FOR SHARE;
  IF v_status IS NOT NULL AND v_status NOT IN ('open', 'awaiting_payment') THEN
    RAISE EXCEPTION 'A comanda deste item não está mais aberta';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS comanda_items_lock_comanda ON comanda_items;
CREATE TRIGGER comanda_items_lock_comanda BEFORE UPDATE OF quantity ON comanda_items
  FOR EACH ROW WHEN (NEW.quantity IS DISTINCT FROM OLD.quantity)
  EXECUTE FUNCTION comanda_items_lock_comanda_trg();

-- ============================== 3. CAIXA ESQUECIDO ==============================
INSERT INTO settings (key, value) VALUES ('cash_rules', '{"max_open_hours": 0}'::jsonb) ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION cash_movements_stale_guard_trg() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_hours numeric := coalesce((SELECT (value ->> 'max_open_hours')::numeric FROM settings WHERE key = 'cash_rules'), 0);
  v_opened timestamptz;
BEGIN
  IF v_hours > 0 AND NEW.type LIKE 'sale\_%' AND NEW.amount > 0 THEN
    SELECT opened_at INTO v_opened FROM cash_sessions WHERE id = NEW.session_id;
    IF v_opened IS NOT NULL AND v_opened < now() - make_interval(secs => v_hours * 3600) THEN
      RAISE EXCEPTION 'O caixa está aberto desde % (mais de % h). Feche-o e abra um novo caixa antes de vender.',
        to_char(v_opened AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI'), v_hours;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS cash_movements_stale_guard ON cash_movements;
CREATE TRIGGER cash_movements_stale_guard BEFORE INSERT ON cash_movements
  FOR EACH ROW EXECUTE FUNCTION cash_movements_stale_guard_trg();

-- ============================== 4. TROCA DE TIPO DA COMANDA ==============================
CREATE OR REPLACE FUNCTION comandas_type_change_trg() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_types jsonb := coalesce((SELECT value FROM settings WHERE key = 'service_fee_types'), '["table"]'::jsonb);
BEGIN
  IF NEW.order_type IS DISTINCT FROM OLD.order_type THEN
    NEW.service_fee_enabled := v_types ? NEW.order_type;
    IF NEW.order_type <> 'delivery' THEN NEW.delivery_fee := 0; END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS comandas_type_change ON comandas;
CREATE TRIGGER comandas_type_change BEFORE UPDATE OF order_type ON comandas
  FOR EACH ROW EXECUTE FUNCTION comandas_type_change_trg();

COMMIT;
