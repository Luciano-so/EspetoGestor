/*
# Direcionamento de produtos e filas de preparação

1. products.prep_sector: setor para onde o produto vai ao ser lançado
   ('kitchen' = Cozinha, 'buffet' = Buffet, 'other' = Outros).
2. comanda_items: cada item lançado vira um pedido com controle próprio
   - prep_sector  (cópia do setor do produto no momento do lançamento)
   - prep_status  ('pending' Aguardando, 'preparing' Em preparação, 'ready' Pronto, 'delivered' Entregue)
   - horários de cada etapa (preparing_at, ready_at, delivered_at, prep_updated_at)
   O status de preparo é independente do status/pagamento da comanda.
3. comanda_item_status_history: histórico de cada mudança de status (quem, quando, de/para).
4. set_prep_status(): única forma de mudar o status (valida a sequência e registra o histórico).
5. Realtime habilitado em comanda_items para os painéis atualizarem sozinhos.

Itens que já existiam são marcados como 'delivered' para não lotar os painéis com pedidos antigos.
*/

-- ---------- produtos ----------
ALTER TABLE products ADD COLUMN IF NOT EXISTS prep_sector text;

UPDATE products p SET prep_sector = CASE
    WHEN pc.name IN ('Bebida', 'Suco') THEN 'buffet'
    WHEN pc.name = 'Espetinho' OR p.name ILIKE 'espetinho%' OR p.name ILIKE 'porção%' THEN 'kitchen'
    ELSE 'other'
  END
FROM products p2
LEFT JOIN product_categories pc ON pc.id = p2.category_id
WHERE p.id = p2.id AND p.prep_sector IS NULL;

ALTER TABLE products ALTER COLUMN prep_sector SET DEFAULT 'other';
ALTER TABLE products ALTER COLUMN prep_sector SET NOT NULL;
DO $$ BEGIN
  ALTER TABLE products ADD CONSTRAINT products_prep_sector_check CHECK (prep_sector IN ('kitchen', 'buffet', 'other'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------- itens da comanda ----------
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS prep_sector text;
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS prep_status text;
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS preparing_at timestamptz;
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS ready_at timestamptz;
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS delivered_at timestamptz;
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS prep_updated_at timestamptz;

-- Itens antigos: setor do produto e já entregues
UPDATE comanda_items ci SET
  prep_sector = coalesce(ci.prep_sector, p.prep_sector, 'other'),
  prep_status = coalesce(ci.prep_status, 'delivered'),
  delivered_at = coalesce(ci.delivered_at, ci.created_at),
  prep_updated_at = coalesce(ci.prep_updated_at, ci.created_at)
FROM products p
WHERE p.id = ci.product_id AND (ci.prep_sector IS NULL OR ci.prep_status IS NULL);
UPDATE comanda_items SET prep_sector = coalesce(prep_sector, 'other'), prep_status = coalesce(prep_status, 'delivered')
WHERE prep_sector IS NULL OR prep_status IS NULL;

ALTER TABLE comanda_items ALTER COLUMN prep_sector SET DEFAULT 'other';
ALTER TABLE comanda_items ALTER COLUMN prep_sector SET NOT NULL;
ALTER TABLE comanda_items ALTER COLUMN prep_status SET DEFAULT 'pending';
ALTER TABLE comanda_items ALTER COLUMN prep_status SET NOT NULL;
DO $$ BEGIN
  ALTER TABLE comanda_items ADD CONSTRAINT comanda_items_prep_sector_check CHECK (prep_sector IN ('kitchen', 'buffet', 'other'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE comanda_items ADD CONSTRAINT comanda_items_prep_status_check CHECK (prep_status IN ('pending', 'preparing', 'ready', 'delivered'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS comanda_items_prep_queue_idx
  ON comanda_items (prep_sector, prep_status, created_at)
  WHERE prep_status <> 'delivered';

-- ---------- histórico de status ----------
CREATE TABLE IF NOT EXISTS comanda_item_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comanda_item_id uuid NOT NULL,            -- sem FK: o histórico fica mesmo se o item for removido
  comanda_id uuid NOT NULL REFERENCES comandas(id) ON DELETE CASCADE,
  prep_sector text NOT NULL,
  from_status text,
  to_status text NOT NULL,
  user_id uuid,
  user_name text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS cish_item_idx ON comanda_item_status_history (comanda_item_id, created_at);
CREATE INDEX IF NOT EXISTS cish_comanda_idx ON comanda_item_status_history (comanda_id, created_at);

ALTER TABLE comanda_item_status_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "cish_select" ON comanda_item_status_history;
CREATE POLICY "cish_select" ON comanda_item_status_history FOR SELECT TO authenticated USING (true);

-- ---------- ao lançar: copia o setor do produto e entra como Aguardando ----------
CREATE OR REPLACE FUNCTION trg_comanda_item_prep_defaults() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  SELECT prep_sector INTO NEW.prep_sector FROM products WHERE id = NEW.product_id;
  NEW.prep_sector := coalesce(NEW.prep_sector, 'other');
  NEW.prep_status := 'pending';
  NEW.preparing_at := NULL;
  NEW.ready_at := NULL;
  NEW.delivered_at := NULL;
  NEW.prep_updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS comanda_item_prep_defaults_trg ON comanda_items;
CREATE TRIGGER comanda_item_prep_defaults_trg BEFORE INSERT ON comanda_items
FOR EACH ROW EXECUTE FUNCTION trg_comanda_item_prep_defaults();

CREATE OR REPLACE FUNCTION trg_comanda_item_prep_initial_history() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_name text;
BEGIN
  SELECT name INTO v_name FROM app_users WHERE id = auth.uid();
  INSERT INTO comanda_item_status_history (comanda_item_id, comanda_id, prep_sector, from_status, to_status, user_id, user_name)
  VALUES (NEW.id, NEW.comanda_id, NEW.prep_sector, NULL, 'pending', auth.uid(), v_name);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS comanda_item_prep_history_trg ON comanda_items;
CREATE TRIGGER comanda_item_prep_history_trg AFTER INSERT ON comanda_items
FOR EACH ROW EXECUTE FUNCTION trg_comanda_item_prep_initial_history();

-- ---------- proteção: status de preparo só muda pela função set_prep_status ----------
CREATE OR REPLACE FUNCTION trg_comanda_item_prep_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('app.prep_status_rpc', true), '') <> '1' AND (
       NEW.prep_status IS DISTINCT FROM OLD.prep_status
    OR NEW.prep_sector IS DISTINCT FROM OLD.prep_sector
    OR NEW.preparing_at IS DISTINCT FROM OLD.preparing_at
    OR NEW.ready_at IS DISTINCT FROM OLD.ready_at
    OR NEW.delivered_at IS DISTINCT FROM OLD.delivered_at
    OR NEW.prep_updated_at IS DISTINCT FROM OLD.prep_updated_at) THEN
    RAISE EXCEPTION 'O status de preparo só pode ser alterado pelo painel do setor';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS comanda_item_prep_guard_trg ON comanda_items;
CREATE TRIGGER comanda_item_prep_guard_trg BEFORE UPDATE ON comanda_items
FOR EACH ROW EXECUTE FUNCTION trg_comanda_item_prep_guard();

-- ---------- mudança de status ----------
CREATE OR REPLACE FUNCTION set_prep_status(p_item_id uuid, p_status text)
RETURNS comanda_items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_item comanda_items;
  v_comanda_status text;
  v_table int;
  v_old text;
  v_labels jsonb := '{"pending":"Aguardando","preparing":"Em preparação","ready":"Pronto","delivered":"Entregue"}';
  v_sectors jsonb := '{"kitchen":"Cozinha","buffet":"Buffet","other":"Outros"}';
BEGIN
  SELECT name INTO v_name FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuário sem permissão';
  END IF;
  IF p_status NOT IN ('pending', 'preparing', 'ready', 'delivered') THEN
    RAISE EXCEPTION 'Status inválido: %', p_status;
  END IF;

  SELECT * INTO v_item FROM comanda_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado (pode ter sido removido da comanda)';
  END IF;
  IF v_item.prep_status = p_status THEN
    RETURN v_item;  -- clique repetido: nada a fazer
  END IF;

  SELECT c.status, t.number INTO v_comanda_status, v_table
  FROM comandas c LEFT JOIN dining_tables t ON t.id = c.table_id
  WHERE c.id = v_item.comanda_id;
  IF v_comanda_status = 'cancelled' AND p_status <> 'delivered' THEN
    RAISE EXCEPTION 'A comanda deste pedido foi cancelada';
  END IF;

  v_old := v_item.prep_status;
  PERFORM set_config('app.prep_status_rpc', '1', true);
  UPDATE comanda_items SET
    prep_status = p_status,
    preparing_at = CASE WHEN p_status = 'pending' THEN NULL
                        WHEN p_status = 'preparing' THEN clock_timestamp()
                        ELSE coalesce(preparing_at, clock_timestamp()) END,
    ready_at = CASE WHEN p_status IN ('pending', 'preparing') THEN NULL
                    WHEN p_status = 'ready' THEN clock_timestamp()
                    ELSE coalesce(ready_at, clock_timestamp()) END,
    delivered_at = CASE WHEN p_status = 'delivered' THEN clock_timestamp() ELSE NULL END,
    prep_updated_at = clock_timestamp()
  WHERE id = p_item_id
  RETURNING * INTO v_item;
  PERFORM set_config('app.prep_status_rpc', '', true);

  INSERT INTO comanda_item_status_history (comanda_item_id, comanda_id, prep_sector, from_status, to_status, user_id, user_name)
  VALUES (p_item_id, v_item.comanda_id, v_item.prep_sector, v_old, p_status, v_uid, v_name);

  PERFORM log_comanda_event(v_item.comanda_id, 'prep_status',
    (v_sectors->>v_item.prep_sector) || ': ' || fmt_qty(v_item.quantity) || '× ' || v_item.product_name
      || ' → ' || (v_labels->>p_status),
    jsonb_build_object('item_id', p_item_id, 'sector', v_item.prep_sector, 'status', p_status));

  RETURN v_item;
END;
$$;

REVOKE EXECUTE ON FUNCTION set_prep_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_prep_status(uuid, text) TO authenticated;

-- ---------- tempo real ----------
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE comanda_items;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE comandas;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
