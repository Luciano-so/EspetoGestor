/*
  Acompanhamentos personalizáveis por produto
    - product_sides: acompanhamentos padrão e opções (substitutas / extras) de cada produto
    - products.allow_extra_sides: permite adicionar extras
    - comanda_items.sides: cópia da composição escolhida no lançamento (não muda se o cadastro mudar)
    - Ao fechar a conta, baixa o estoque dos acompanhamentos vinculados a um produto de estoque
*/
BEGIN;

ALTER TABLE products ADD COLUMN IF NOT EXISTS allow_extra_sides boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS product_sides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  is_default boolean NOT NULL DEFAULT false,      -- vem no produto
  can_remove boolean NOT NULL DEFAULT true,       -- (padrão) pode retirar sem substituir
  can_swap boolean NOT NULL DEFAULT true,         -- (padrão) pode ser trocado
  as_substitute boolean NOT NULL DEFAULT true,    -- pode entrar no lugar de outro
  as_extra boolean NOT NULL DEFAULT false,        -- pode ser adicionado como extra
  swap_price numeric(10,2) NOT NULL DEFAULT 0 CHECK (swap_price >= 0),
  extra_price numeric(10,2) NOT NULL DEFAULT 0 CHECK (extra_price >= 0),
  stock_product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  available boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS product_sides_product_idx ON product_sides(product_id);

ALTER TABLE product_sides ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ps_select ON product_sides;
CREATE POLICY ps_select ON product_sides FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS ps_write ON product_sides;
CREATE POLICY ps_write ON product_sides FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active))
  WITH CHECK (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active));

ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS sides jsonb;

-- Baixa de estoque dos acompanhamentos ao registrar a venda
CREATE OR REPLACE FUNCTION trg_sale_sides_stock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
BEGIN
  IF NEW.comanda_id IS NULL THEN RETURN NEW; END IF;
  FOR r IN
    SELECT (s->>'stock_product_id')::uuid AS pid, sum(ci.quantity) AS qty
    FROM comanda_items ci, jsonb_array_elements(coalesce(ci.sides, '[]'::jsonb)) s
    WHERE ci.comanda_id = NEW.comanda_id AND ci.prep_status <> 'cancelled' AND ci.quantity > 0
      AND s->>'action' IN ('keep', 'swap', 'extra') AND coalesce(s->>'stock_product_id', '') <> ''
    GROUP BY 1
  LOOP
    IF EXISTS (SELECT 1 FROM products WHERE id = r.pid AND track_stock) THEN
      UPDATE products SET current_stock = current_stock - r.qty, updated_at = now() WHERE id = r.pid;
      INSERT INTO stock_movements (product_id, type, quantity, description, user_id)
      VALUES (r.pid, 'sale', r.qty, 'Acompanhamento — venda', NEW.sold_by);
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS sale_sides_stock_trg ON sales;
CREATE TRIGGER sale_sides_stock_trg AFTER INSERT ON sales FOR EACH ROW EXECUTE FUNCTION trg_sale_sides_stock();

INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('20261205500000','acompanhamentos', ARRAY[]::text[]) ON CONFLICT (version) DO NOTHING;
COMMIT;
