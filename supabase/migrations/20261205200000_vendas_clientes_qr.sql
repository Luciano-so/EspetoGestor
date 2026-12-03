/*
# Venda sem mesa, taxa/desconto/cortesia, trocar/juntar mesas, clientes, fidelidade e pedido via QR

1. comandas
   - order_type: 'table' (mesa) | 'counter' (balcão) | 'takeaway' (viagem) | 'delivery'
   - code: número sequencial das vendas sem mesa; label: rótulo pronto ("Mesa 3", "Viagem #12")
   - customer_id, telefone e endereço de entrega, delivery_fee
   - service_fee_enabled / service_fee_percent (taxa de serviço), discount_amount / discount_reason
   - origin: 'staff' ou 'qr' (aberta pelo cliente via QR Code)
   Campos de valores e de mesa só mudam pelas funções (que checam permissão).
2. comanda_items: is_courtesy / courtesy_reason (cortesia = item sem custo), origin, loyalty_reward.
3. comanda_bill(): conta calculada no banco (subtotal + serviço + entrega − desconto).
   close_comanda passa a conferir o valor pago, tratar troco e guardar o detalhamento em sales.
4. move_comanda / merge_comandas: trocar de mesa e juntar mesas.
5. customers + loyalty_transactions: cadastro de clientes e cartão fidelidade (selos).
6. dining_tables.qr_token + public_table_info / public_place_order: pedido pelo cliente via QR,
   que chega como "Não enviado" para o garçom conferir e enviar.
*/

-- ============================== CLIENTES ==============================
CREATE TABLE IF NOT EXISTS customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  phone text,
  email text,
  birthday date,
  address text,
  notes text,
  loyalty_stamps int NOT NULL DEFAULT 0 CHECK (loyalty_stamps >= 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS customers_phone_unique ON customers (phone) WHERE phone IS NOT NULL AND phone <> '';
CREATE INDEX IF NOT EXISTS customers_name_idx ON customers (lower(name));

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "customers_select" ON customers;
CREATE POLICY "customers_select" ON customers FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.active));
DROP POLICY IF EXISTS "customers_insert" ON customers;
CREATE POLICY "customers_insert" ON customers FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.active));
DROP POLICY IF EXISTS "customers_update" ON customers;
CREATE POLICY "customers_update" ON customers FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.active))
  WITH CHECK (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.active));

-- Selos só mudam pelas funções de fidelidade
CREATE OR REPLACE FUNCTION trg_customers_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.loyalty_stamps := 0;
    ELSIF NEW.loyalty_stamps IS DISTINCT FROM OLD.loyalty_stamps THEN
      RAISE EXCEPTION 'Os selos de fidelidade só mudam pelas vendas e resgates';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS customers_guard_trg ON customers;
CREATE TRIGGER customers_guard_trg BEFORE INSERT OR UPDATE ON customers
FOR EACH ROW EXECUTE FUNCTION trg_customers_guard();

CREATE TABLE IF NOT EXISTS loyalty_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  comanda_id uuid REFERENCES comandas(id) ON DELETE SET NULL,
  stamps int NOT NULL,
  balance_after int NOT NULL,
  reason text NOT NULL,
  user_id uuid,
  user_name text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS loyalty_tx_customer_idx ON loyalty_transactions (customer_id, created_at);
ALTER TABLE loyalty_transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "loyalty_select" ON loyalty_transactions;
CREATE POLICY "loyalty_select" ON loyalty_transactions FOR SELECT TO authenticated USING (true);

-- Configurações padrão
INSERT INTO settings (key, value) VALUES
  ('service_fee_percent', '10'::jsonb),
  ('loyalty', '{"enabled": true, "category": "Espetinho", "stamps_needed": 10, "reward_variant": "Avulso"}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ============================== MESAS: QR ==============================
ALTER TABLE dining_tables ADD COLUMN IF NOT EXISTS qr_token text;
UPDATE dining_tables SET qr_token = replace(gen_random_uuid()::text, '-', '') WHERE qr_token IS NULL;
ALTER TABLE dining_tables ALTER COLUMN qr_token SET DEFAULT replace(gen_random_uuid()::text, '-', '');
ALTER TABLE dining_tables ALTER COLUMN qr_token SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS dining_tables_qr_token_idx ON dining_tables (qr_token);

-- ============================== COMANDAS ==============================
ALTER TABLE comandas ALTER COLUMN table_id DROP NOT NULL;
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS order_type text NOT NULL DEFAULT 'table';
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS code int;
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS label text;
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES customers(id) ON DELETE SET NULL;
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS customer_phone text;
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS delivery_address text;
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS delivery_fee numeric(10,2) NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0);
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS service_fee_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS service_fee_percent numeric(5,2) NOT NULL DEFAULT 10 CHECK (service_fee_percent >= 0 AND service_fee_percent <= 30);
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS discount_amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0);
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS discount_reason text;
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT 'staff';
DO $$ BEGIN
  ALTER TABLE comandas ADD CONSTRAINT comandas_order_type_check CHECK (order_type IN ('table', 'counter', 'takeaway', 'delivery'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE comandas ADD CONSTRAINT comandas_table_required CHECK (order_type <> 'table' OR table_id IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE SEQUENCE IF NOT EXISTS comanda_code_seq;

-- Uma comanda ativa por mesa
CREATE UNIQUE INDEX IF NOT EXISTS comandas_one_active_per_table
  ON comandas (table_id) WHERE table_id IS NOT NULL AND status IN ('open', 'awaiting_payment');

-- Rótulo, número e taxa de serviço padrão
CREATE OR REPLACE FUNCTION trg_comandas_defaults() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_table int;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.order_type <> 'table' AND NEW.code IS NULL THEN
      NEW.code := nextval('comanda_code_seq');
    END IF;
    NEW.service_fee_enabled := (NEW.order_type = 'table');
    NEW.service_fee_percent := coalesce((SELECT (value #>> '{}')::numeric FROM settings WHERE key = 'service_fee_percent'), 10);
    IF NEW.order_type <> 'delivery' THEN NEW.delivery_fee := 0; END IF;
    IF NEW.order_type = 'table' AND NEW.table_id IS NULL THEN
      RAISE EXCEPTION 'Informe a mesa';
    END IF;
  END IF;
  IF NEW.order_type = 'table' THEN
    SELECT number INTO v_table FROM dining_tables WHERE id = NEW.table_id;
    NEW.label := 'Mesa ' || coalesce(v_table::text, '?');
  ELSE
    NEW.label := CASE NEW.order_type WHEN 'counter' THEN 'Balcão' WHEN 'takeaway' THEN 'Viagem' ELSE 'Delivery' END
      || ' #' || NEW.code;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS comandas_defaults_trg ON comandas;
CREATE TRIGGER comandas_defaults_trg BEFORE INSERT OR UPDATE OF table_id, order_type, code ON comandas
FOR EACH ROW EXECUTE FUNCTION trg_comandas_defaults();

-- Rótulo das comandas existentes
UPDATE comandas c SET label = 'Mesa ' || coalesce(t.number::text, '?')
FROM dining_tables t WHERE t.id = c.table_id AND c.label IS NULL;

-- Campos de valores/mesa só pelas funções
CREATE OR REPLACE FUNCTION trg_comandas_charges_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') AND (
       NEW.discount_amount IS DISTINCT FROM OLD.discount_amount
    OR NEW.discount_reason IS DISTINCT FROM OLD.discount_reason
    OR NEW.service_fee_enabled IS DISTINCT FROM OLD.service_fee_enabled
    OR NEW.service_fee_percent IS DISTINCT FROM OLD.service_fee_percent
    OR NEW.delivery_fee IS DISTINCT FROM OLD.delivery_fee
    OR NEW.table_id IS DISTINCT FROM OLD.table_id
    OR NEW.order_type IS DISTINCT FROM OLD.order_type
    OR NEW.code IS DISTINCT FROM OLD.code) THEN
    RAISE EXCEPTION 'Taxas, desconto e mesa só podem ser alterados pelas opções da comanda';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS comandas_charges_guard_trg ON comandas;
CREATE TRIGGER comandas_charges_guard_trg BEFORE UPDATE ON comandas
FOR EACH ROW EXECUTE FUNCTION trg_comandas_charges_guard();

-- ============================== ITENS ==============================
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS is_courtesy boolean NOT NULL DEFAULT false;
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS courtesy_reason text;
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT 'staff';
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS loyalty_reward boolean NOT NULL DEFAULT false;

-- Item entregue/travado: cortesia (feita pela função) pode mudar o total
CREATE OR REPLACE FUNCTION trg_comanda_item_lock_delivered() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_comanda_status text;
BEGIN
  SELECT status INTO v_comanda_status FROM comandas WHERE id = OLD.comanda_id;
  IF v_comanda_status NOT IN ('open', 'awaiting_payment')
     OR coalesce(current_setting('app.comanda_rpc', true), '') = '1' THEN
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

  -- Valores do item (cortesia) só pela função set_item_courtesy (que marca app.comanda_rpc)
  IF TG_OP = 'UPDATE' AND (
       NEW.is_courtesy IS DISTINCT FROM OLD.is_courtesy OR NEW.total IS DISTINCT FROM OLD.total
    OR NEW.unit_price IS DISTINCT FROM OLD.unit_price OR NEW.loyalty_reward IS DISTINCT FROM OLD.loyalty_reward) THEN
    RAISE EXCEPTION 'Valores do item só podem ser alterados pelas opções da comanda';
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

-- ============================== CONTA ==============================
CREATE OR REPLACE FUNCTION comanda_bill(p_comanda_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH c AS (SELECT * FROM comandas WHERE id = p_comanda_id),
  s AS (
    SELECT coalesce(sum(total), 0)::numeric AS subtotal
    FROM comanda_items WHERE comanda_id = p_comanda_id AND prep_status <> 'draft'
  ),
  calc AS (
    SELECT s.subtotal,
      CASE WHEN c.service_fee_enabled THEN round(s.subtotal * c.service_fee_percent / 100, 2) ELSE 0 END AS service_fee,
      c.delivery_fee, c.discount_amount, c.service_fee_percent, c.service_fee_enabled
    FROM c, s
  )
  SELECT jsonb_build_object(
    'subtotal', subtotal,
    'service_fee', service_fee,
    'service_fee_percent', service_fee_percent,
    'service_fee_enabled', service_fee_enabled,
    'delivery_fee', delivery_fee,
    'discount', least(discount_amount, subtotal + service_fee + delivery_fee),
    'total', greatest(0, subtotal + service_fee + delivery_fee - discount_amount)
  ) FROM calc;
$$;
REVOKE EXECUTE ON FUNCTION comanda_bill(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION comanda_bill(uuid) TO authenticated;

-- Taxa de serviço, desconto e taxa de entrega
CREATE OR REPLACE FUNCTION set_comanda_charges(
  p_comanda_id uuid, p_service_fee_enabled boolean, p_discount_amount numeric, p_discount_reason text, p_delivery_fee numeric
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_c comandas;
  v_desc text := '';
BEGIN
  SELECT (role = 'admin') INTO v_is_admin FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  SELECT * INTO v_c FROM comandas WHERE id = p_comanda_id FOR UPDATE;
  IF NOT FOUND OR v_c.status NOT IN ('open', 'awaiting_payment') THEN RAISE EXCEPTION 'Comanda não está aberta'; END IF;

  p_discount_amount := round(coalesce(p_discount_amount, 0), 2);
  p_delivery_fee := round(coalesce(p_delivery_fee, 0), 2);
  IF p_discount_amount < 0 OR p_delivery_fee < 0 THEN RAISE EXCEPTION 'Valores não podem ser negativos'; END IF;
  IF p_discount_amount IS DISTINCT FROM v_c.discount_amount THEN
    IF NOT v_is_admin THEN RAISE EXCEPTION 'Somente administradores podem dar desconto'; END IF;
    IF p_discount_amount > 0 AND coalesce(trim(p_discount_reason), '') = '' THEN
      RAISE EXCEPTION 'Informe o motivo do desconto';
    END IF;
  END IF;
  IF v_c.order_type <> 'delivery' THEN p_delivery_fee := 0; END IF;

  UPDATE comandas SET
    service_fee_enabled = coalesce(p_service_fee_enabled, service_fee_enabled),
    discount_amount = p_discount_amount,
    discount_reason = CASE WHEN p_discount_amount > 0 THEN trim(p_discount_reason) ELSE NULL END,
    delivery_fee = p_delivery_fee
  WHERE id = p_comanda_id;

  IF p_service_fee_enabled IS DISTINCT FROM v_c.service_fee_enabled THEN
    v_desc := v_desc || CASE WHEN p_service_fee_enabled THEN 'Taxa de serviço incluída. ' ELSE 'Taxa de serviço retirada. ' END;
  END IF;
  IF p_discount_amount IS DISTINCT FROM v_c.discount_amount THEN
    v_desc := v_desc || 'Desconto: R$ ' || replace(to_char(p_discount_amount, 'FM999999990.00'), '.', ',')
      || coalesce(' (' || nullif(trim(p_discount_reason), '') || ')', '') || '. ';
  END IF;
  IF p_delivery_fee IS DISTINCT FROM v_c.delivery_fee THEN
    v_desc := v_desc || 'Taxa de entrega: R$ ' || replace(to_char(p_delivery_fee, 'FM999999990.00'), '.', ',') || '. ';
  END IF;
  IF v_desc <> '' THEN
    PERFORM log_comanda_event(p_comanda_id, 'charges', trim(v_desc), NULL);
  END IF;
  RETURN comanda_bill(p_comanda_id);
END;
$$;
REVOKE EXECUTE ON FUNCTION set_comanda_charges(uuid, boolean, numeric, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_comanda_charges(uuid, boolean, numeric, text, numeric) TO authenticated;

-- Cortesia (item sem custo) — somente admin
CREATE OR REPLACE FUNCTION set_item_courtesy(p_item_id uuid, p_on boolean, p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_item comanda_items;
  v_status text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_users WHERE id = v_uid AND active AND role = 'admin') THEN
    RAISE EXCEPTION 'Somente administradores podem dar cortesia';
  END IF;
  SELECT * INTO v_item FROM comanda_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  SELECT status INTO v_status FROM comandas WHERE id = v_item.comanda_id;
  IF v_status NOT IN ('open', 'awaiting_payment') THEN RAISE EXCEPTION 'Comanda não está aberta'; END IF;
  IF v_item.loyalty_reward THEN RAISE EXCEPTION 'Brinde de fidelidade não pode ser alterado'; END IF;
  IF p_on AND coalesce(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'Informe o motivo da cortesia'; END IF;

  PERFORM set_config('app.comanda_rpc', '1', true);
  UPDATE comanda_items SET
    is_courtesy = p_on,
    courtesy_reason = CASE WHEN p_on THEN trim(p_reason) ELSE NULL END,
    total = CASE WHEN p_on THEN 0 ELSE round(unit_price * quantity, 2) END
  WHERE id = p_item_id;
  PERFORM set_config('app.comanda_rpc', '', true);

  PERFORM log_comanda_event(v_item.comanda_id, 'charges',
    CASE WHEN p_on THEN 'Cortesia: ' || fmt_qty(v_item.quantity) || '× ' || v_item.product_name || ' (' || trim(p_reason) || ')'
         ELSE 'Cortesia retirada: ' || fmt_qty(v_item.quantity) || '× ' || v_item.product_name END, NULL);
END;
$$;
REVOKE EXECUTE ON FUNCTION set_item_courtesy(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_item_courtesy(uuid, boolean, text) TO authenticated;

-- ============================== TROCAR / JUNTAR MESAS ==============================
CREATE OR REPLACE FUNCTION move_comanda(p_comanda_id uuid, p_table_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_c comandas;
  v_from text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_users WHERE id = auth.uid() AND active) THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  SELECT * INTO v_c FROM comandas WHERE id = p_comanda_id FOR UPDATE;
  IF NOT FOUND OR v_c.status NOT IN ('open', 'awaiting_payment') THEN RAISE EXCEPTION 'Comanda não está aberta'; END IF;
  IF NOT EXISTS (SELECT 1 FROM dining_tables WHERE id = p_table_id AND active) THEN RAISE EXCEPTION 'Mesa não encontrada'; END IF;
  IF EXISTS (SELECT 1 FROM comandas WHERE table_id = p_table_id AND status IN ('open', 'awaiting_payment') AND id <> p_comanda_id) THEN
    RAISE EXCEPTION 'A mesa de destino está ocupada. Use "Juntar mesas".';
  END IF;
  v_from := v_c.label;
  UPDATE comandas SET table_id = p_table_id, order_type = 'table' WHERE id = p_comanda_id;
  PERFORM log_comanda_event(p_comanda_id, 'table_changed',
    'Movida de ' || v_from || ' para ' || (SELECT label FROM comandas WHERE id = p_comanda_id), NULL);
END;
$$;
REVOKE EXECUTE ON FUNCTION move_comanda(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION move_comanda(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION merge_comandas(p_source_id uuid, p_target_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_src comandas;
  v_dst comandas;
  v_base int;
  v_count int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_users WHERE id = auth.uid() AND active) THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  IF p_source_id = p_target_id THEN RAISE EXCEPTION 'Escolha outra comanda'; END IF;
  SELECT * INTO v_src FROM comandas WHERE id = p_source_id FOR UPDATE;
  SELECT * INTO v_dst FROM comandas WHERE id = p_target_id FOR UPDATE;
  IF v_src.status NOT IN ('open', 'awaiting_payment') OR v_dst.status NOT IN ('open', 'awaiting_payment') THEN
    RAISE EXCEPTION 'As duas comandas precisam estar abertas';
  END IF;

  -- pedidos (rodadas) passam para o destino com numeração continuada
  SELECT coalesce(max(number), 0) INTO v_base FROM comanda_orders WHERE comanda_id = p_target_id;
  UPDATE comanda_orders o SET comanda_id = p_target_id, number = v_base + o.number
  WHERE o.comanda_id = p_source_id;

  PERFORM set_config('app.prep_status_rpc', '1', true);
  PERFORM set_config('app.comanda_rpc', '1', true);
  UPDATE comanda_items SET comanda_id = p_target_id WHERE comanda_id = p_source_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  PERFORM set_config('app.prep_status_rpc', '', true);
  PERFORM set_config('app.comanda_rpc', '', true);
  UPDATE comanda_item_stages SET comanda_id = p_target_id WHERE comanda_id = p_source_id;
  UPDATE comanda_item_status_history SET comanda_id = p_target_id WHERE comanda_id = p_source_id;
  UPDATE production_alerts SET comanda_id = p_target_id WHERE comanda_id = p_source_id;

  UPDATE comandas SET
    customer_id = coalesce(v_dst.customer_id, v_src.customer_id),
    customer_name = coalesce(v_dst.customer_name, v_src.customer_name),
    notes = nullif(concat_ws(' | ', v_dst.notes, v_src.notes), '')
  WHERE id = p_target_id;

  UPDATE comandas SET status = 'cancelled', cancel_reason = 'Juntada com ' || v_dst.label, closed_at = now(), closed_by = auth.uid()
  WHERE id = p_source_id;

  PERFORM log_comanda_event(p_target_id, 'table_changed',
    'Juntada com ' || v_src.label || ' (' || v_count || ' itens trazidos)', NULL);
  PERFORM log_comanda_event(p_source_id, 'table_changed', 'Itens transferidos para ' || v_dst.label, NULL);
END;
$$;
REVOKE EXECUTE ON FUNCTION merge_comandas(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION merge_comandas(uuid, uuid) TO authenticated;

-- ============================== FIDELIDADE ==============================
CREATE OR REPLACE FUNCTION redeem_loyalty_reward(p_comanda_id uuid, p_product_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_c comandas;
  v_cfg jsonb := coalesce((SELECT value FROM settings WHERE key = 'loyalty'), '{}'::jsonb);
  v_need int := coalesce((v_cfg->>'stamps_needed')::int, 10);
  v_cust customers;
  v_p products;
  v_variant text := v_cfg->>'reward_variant';
  v_price numeric;
BEGIN
  SELECT name INTO v_name FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  IF coalesce((v_cfg->>'enabled')::boolean, false) = false THEN RAISE EXCEPTION 'Programa de fidelidade desligado'; END IF;
  SELECT * INTO v_c FROM comandas WHERE id = p_comanda_id FOR UPDATE;
  IF NOT FOUND OR v_c.status <> 'open' THEN RAISE EXCEPTION 'Comanda não está aberta'; END IF;
  IF v_c.customer_id IS NULL THEN RAISE EXCEPTION 'Vincule um cliente à comanda para resgatar o brinde'; END IF;
  SELECT * INTO v_cust FROM customers WHERE id = v_c.customer_id FOR UPDATE;
  IF v_cust.loyalty_stamps < v_need THEN
    RAISE EXCEPTION 'Cliente tem % selo(s); são necessários %', v_cust.loyalty_stamps, v_need;
  END IF;
  SELECT p.* INTO v_p FROM products p JOIN product_categories pc ON pc.id = p.category_id
  WHERE p.id = p_product_id AND p.active AND p.deleted_at IS NULL AND pc.name = v_cfg->>'category';
  IF NOT FOUND THEN RAISE EXCEPTION 'Produto não participa do programa de fidelidade'; END IF;

  SELECT price INTO v_price FROM product_variants WHERE product_id = v_p.id AND name = v_variant;
  IF NOT FOUND THEN v_variant := NULL; v_price := v_p.sale_price; END IF;

  INSERT INTO comanda_items (comanda_id, product_id, product_name, unit_price, quantity, total, variant_label,
                             notes, is_courtesy, courtesy_reason, loyalty_reward)
  VALUES (p_comanda_id, v_p.id, v_p.name || coalesce(' (' || v_variant || ')', ''), v_price, 1, 0, v_variant,
          'Brinde fidelidade', true, 'Fidelidade', true);

  UPDATE customers SET loyalty_stamps = loyalty_stamps - v_need WHERE id = v_cust.id;
  INSERT INTO loyalty_transactions (customer_id, comanda_id, stamps, balance_after, reason, user_id, user_name)
  VALUES (v_cust.id, p_comanda_id, -v_need, v_cust.loyalty_stamps - v_need, 'Brinde resgatado: ' || v_p.name, v_uid, v_name);
  PERFORM log_comanda_event(p_comanda_id, 'charges', 'Brinde de fidelidade resgatado: 1× ' || v_p.name, NULL);
END;
$$;
REVOKE EXECUTE ON FUNCTION redeem_loyalty_reward(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION redeem_loyalty_reward(uuid, uuid) TO authenticated;

-- ============================== VENDAS: detalhamento ==============================
ALTER TABLE sales ADD COLUMN IF NOT EXISTS subtotal numeric(10,2);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS service_fee numeric(10,2) NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS discount numeric(10,2) NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS delivery_fee numeric(10,2) NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS change_amount numeric(10,2) NOT NULL DEFAULT 0;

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
  v_paid numeric(10,2) := 0;
  v_payment jsonb;
  v_method text;
  v_amount numeric(10,2);
  v_uid uuid := auth.uid();
  v_uname text;
  v_is_admin boolean;
  v_allow_negative boolean;
  v_stock numeric;
  v_bill jsonb;
  v_total numeric(10,2);
  v_change numeric(10,2) := 0;
  v_cfg jsonb := coalesce((SELECT value FROM settings WHERE key = 'loyalty'), '{}'::jsonb);
  v_stamps int;
  v_balance int;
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
    v_paid := v_paid + v_amount;
    CASE v_method
      WHEN 'cash' THEN v_cash := v_cash + v_amount;
      WHEN 'pix' THEN v_pix := v_pix + v_amount;
      WHEN 'card_debit' THEN v_debit := v_debit + v_amount;
      WHEN 'card_credit' THEN v_credit := v_credit + v_amount;
      ELSE RAISE EXCEPTION 'Forma de pagamento inválida: %', v_method;
    END CASE;
  END LOOP;

  IF v_total > 0 AND v_paid <= 0 THEN RAISE EXCEPTION 'Nenhum pagamento informado'; END IF;
  IF v_paid + 0.01 < v_total THEN
    RAISE EXCEPTION 'Pagamento insuficiente: recebido R$ % de R$ %', to_char(v_paid, 'FM999999990.00'), to_char(v_total, 'FM999999990.00');
  END IF;
  v_change := greatest(0, v_paid - v_total);
  IF v_change > 0 THEN
    IF v_change > v_cash + 0.001 THEN RAISE EXCEPTION 'Troco só pode ser dado em dinheiro'; END IF;
    v_cash := v_cash - v_change;
  END IF;

  SELECT * INTO v_session FROM cash_sessions WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Não há caixa aberto. Abra o caixa antes de fechar comandas'; END IF;

  FOR v_items IN
    SELECT ci.product_id, ci.quantity, p.track_stock, p.name AS product_name
    FROM comanda_items ci JOIN products p ON p.id = ci.product_id
    WHERE ci.comanda_id = p_comanda_id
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

  IF v_cash > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_cash', 'Venda ' || coalesce(v_comanda.label, '') || ' — dinheiro', v_cash, p_comanda_id, v_uid);
  END IF;
  IF v_pix > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_pix', 'Venda ' || coalesce(v_comanda.label, '') || ' — PIX', v_pix, p_comanda_id, v_uid);
  END IF;
  IF v_debit > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_card_debit', 'Venda ' || coalesce(v_comanda.label, '') || ' — cartão débito', v_debit, p_comanda_id, v_uid);
  END IF;
  IF v_credit > 0 THEN
    INSERT INTO cash_movements (session_id, type, description, amount, comanda_id, user_id)
    VALUES (v_session.id, 'sale_card_credit', 'Venda ' || coalesce(v_comanda.label, '') || ' — cartão crédito', v_credit, p_comanda_id, v_uid);
  END IF;

  UPDATE cash_sessions SET
    total_sales_cash = total_sales_cash + v_cash,
    total_sales_pix = total_sales_pix + v_pix,
    total_sales_card_debit = total_sales_card_debit + v_debit,
    total_sales_card_credit = total_sales_card_credit + v_credit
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

-- ============================== ALERTAS: rótulo ==============================
ALTER TABLE production_alerts ADD COLUMN IF NOT EXISTS comanda_label text;
UPDATE production_alerts a SET comanda_label = 'Mesa ' || a.table_number WHERE comanda_label IS NULL AND table_number IS NOT NULL;

CREATE OR REPLACE FUNCTION create_production_alerts(p_item comanda_items, p_kind text, p_reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_table int;
  v_customer text;
  v_label text;
  v_name text;
BEGIN
  IF p_item.prep_status = 'delivered' THEN RETURN; END IF;
  SELECT t.number, c.customer_name, c.label INTO v_table, v_customer, v_label
  FROM comandas c LEFT JOIN dining_tables t ON t.id = c.table_id WHERE c.id = p_item.comanda_id;
  SELECT name INTO v_name FROM app_users WHERE id = auth.uid();

  INSERT INTO production_alerts (sector, kind, comanda_id, comanda_item_id, table_number, comanda_label, customer_name,
    product_name, variant_label, option_label, quantity, stage_status, reason, created_by, created_by_name)
  SELECT s.sector, p_kind, p_item.comanda_id, p_item.id, v_table, v_label, v_customer,
    p_item.product_name, p_item.variant_label, p_item.option_label, p_item.quantity, s.status, p_reason, auth.uid(), v_name
  FROM comanda_item_stages s
  WHERE s.comanda_item_id = p_item.id AND s.status IN ('in_progress', 'done');
END;
$$;
REVOKE EXECUTE ON FUNCTION create_production_alerts(comanda_items, text, text) FROM PUBLIC, anon, authenticated;

-- ============================== PEDIDO VIA QR ==============================
CREATE OR REPLACE FUNCTION public_table_info(p_token text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'table_number', t.number,
    'establishment', coalesce((SELECT value #>> '{}' FROM settings WHERE key = 'establishment_name'), 'Cardápio'),
    'has_open_comanda', EXISTS (SELECT 1 FROM comandas c WHERE c.table_id = t.id AND c.status IN ('open', 'awaiting_payment'))
  )
  FROM dining_tables t WHERE t.qr_token = p_token AND t.active;
$$;
REVOKE EXECUTE ON FUNCTION public_table_info(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_table_info(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public_place_order(p_token text, p_customer_name text, p_items jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_table dining_tables;
  v_c comandas;
  v_it jsonb;
  v_p products;
  v_variant text;
  v_option text;
  v_price numeric;
  v_qty int;
  v_count int := 0;
  v_list text := '';
BEGIN
  SELECT * INTO v_table FROM dining_tables WHERE qr_token = p_token AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Mesa não encontrada. Leia o QR Code novamente.'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Pedido vazio'; END IF;
  IF jsonb_array_length(p_items) > 30 THEN RAISE EXCEPTION 'Pedido muito grande; chame o garçom'; END IF;

  SELECT * INTO v_c FROM comandas WHERE table_id = v_table.id AND status IN ('open', 'awaiting_payment') FOR UPDATE;
  IF FOUND THEN
    IF v_c.status <> 'open' THEN RAISE EXCEPTION 'A conta desta mesa já foi pedida. Chame o garçom.'; END IF;
    -- Evita envios repetidos em sequência
    IF EXISTS (SELECT 1 FROM comanda_items WHERE comanda_id = v_c.id AND origin = 'qr' AND created_at > now() - interval '15 seconds') THEN
      RAISE EXCEPTION 'Seu pedido anterior acabou de ser enviado. Aguarde alguns segundos.';
    END IF;
  ELSE
    INSERT INTO comandas (table_id, order_type, customer_name, origin, status)
    VALUES (v_table.id, 'table', nullif(trim(p_customer_name), ''), 'qr', 'open')
    RETURNING * INTO v_c;
  END IF;

  FOR v_it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := greatest(1, least(20, coalesce((v_it->>'quantity')::int, 1)));
    SELECT * INTO v_p FROM products
    WHERE id = (v_it->>'product_id')::uuid AND active AND deleted_at IS NULL AND sellable AND show_on_menu;
    IF NOT FOUND THEN RAISE EXCEPTION 'Um dos produtos não está mais disponível'; END IF;
    IF v_p.track_stock AND v_p.current_stock <= 0 THEN RAISE EXCEPTION '"%" está indisponível no momento', v_p.name; END IF;

    v_variant := nullif(v_it->>'variant', '');
    IF EXISTS (SELECT 1 FROM product_variants WHERE product_id = v_p.id) THEN
      SELECT price INTO v_price FROM product_variants WHERE product_id = v_p.id AND name = v_variant;
      IF NOT FOUND THEN RAISE EXCEPTION 'Escolha o tipo de "%"', v_p.name; END IF;
    ELSE
      v_variant := NULL;
      v_price := v_p.sale_price;
    END IF;
    v_option := nullif(v_it->>'option', '');
    IF EXISTS (SELECT 1 FROM product_options WHERE product_id = v_p.id) THEN
      IF NOT EXISTS (SELECT 1 FROM product_options WHERE product_id = v_p.id AND label = v_option) THEN
        RAISE EXCEPTION 'Escolha uma opção para "%"', v_p.name;
      END IF;
    ELSE
      v_option := NULL;
    END IF;

    INSERT INTO comanda_items (comanda_id, product_id, product_name, unit_price, quantity, total,
                               variant_label, option_label, notes, origin)
    VALUES (v_c.id, v_p.id, v_p.name || coalesce(' (' || v_variant || ')', ''), v_price, v_qty, round(v_price * v_qty, 2),
            v_variant, v_option, nullif(left(trim(coalesce(v_it->>'notes', '')), 120), ''), 'qr');
    v_count := v_count + 1;
    v_list := v_list || CASE WHEN v_list = '' THEN '' ELSE ', ' END || v_qty || '× ' || v_p.name || coalesce(' (' || v_variant || ')', '');
  END LOOP;

  PERFORM log_comanda_event(v_c.id, 'qr_order',
    'Pedido do cliente pelo QR Code' || coalesce(' (' || nullif(trim(p_customer_name), '') || ')', '') || ': ' || v_list, NULL);
  RETURN jsonb_build_object('items', v_count, 'table_number', v_table.number);
END;
$$;
REVOKE EXECUTE ON FUNCTION public_place_order(text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_place_order(text, text, jsonb) TO anon, authenticated;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE customers;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;

-- ============================== HISTÓRICO: rótulo da comanda ==============================
CREATE OR REPLACE FUNCTION trg_comanda_events() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_table int;
BEGIN
  SELECT number INTO v_table FROM dining_tables WHERE id = NEW.table_id;

  IF TG_OP = 'INSERT' THEN
    PERFORM log_comanda_event(NEW.id, 'opened',
      'Comanda aberta: ' || coalesce(NEW.label, 'Mesa ' || coalesce(v_table::text, '?'))
        || coalesce(' para ' || nullif(NEW.customer_name, ''), '')
        || CASE WHEN NEW.origin = 'qr' THEN ' (pelo cliente, via QR Code)' ELSE '' END,
      jsonb_build_object('table', v_table, 'customer_name', NEW.customer_name, 'notes', NEW.notes));
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'awaiting_payment' THEN
      PERFORM log_comanda_event(NEW.id, 'awaiting_payment', 'Conta pedida (aguardando pagamento)');
    ELSIF NEW.status = 'open' THEN
      PERFORM log_comanda_event(NEW.id, 'reopened', 'Comanda reaberta');
    ELSIF NEW.status = 'closed' THEN
      PERFORM log_comanda_event(NEW.id, 'closed', 'Comanda fechada');
    ELSIF NEW.status = 'cancelled' THEN
      PERFORM log_comanda_event(NEW.id, 'cancelled',
        'Comanda cancelada' || coalesce(': ' || nullif(NEW.cancel_reason, ''), ''),
        jsonb_build_object('reason', NEW.cancel_reason));
    END IF;
  END IF;

  IF NEW.notes IS DISTINCT FROM OLD.notes THEN
    PERFORM log_comanda_event(NEW.id, 'notes',
      CASE WHEN coalesce(NEW.notes, '') = '' THEN 'Observação da comanda removida'
           ELSE 'Observação da comanda: ' || NEW.notes END,
      jsonb_build_object('old', OLD.notes, 'new', NEW.notes));
  END IF;

  IF NEW.customer_id IS DISTINCT FROM OLD.customer_id AND NEW.customer_id IS NOT NULL THEN
    PERFORM log_comanda_event(NEW.id, 'customer',
      'Cliente vinculado: ' || coalesce((SELECT name FROM customers WHERE id = NEW.customer_id), '?'));
  END IF;

  IF NEW.customer_name IS DISTINCT FROM OLD.customer_name THEN
    PERFORM log_comanda_event(NEW.id, 'customer',
      'Cliente: ' || coalesce(nullif(NEW.customer_name, ''), '(sem nome)'),
      jsonb_build_object('old', OLD.customer_name, 'new', NEW.customer_name));
  END IF;

  -- Troca de mesa é registrada por move_comanda

  RETURN NEW;
END;
$$;
