-- Variações de preço por produto (ex.: Espetinho -> Avulso / Simples / Completo)
CREATE TABLE IF NOT EXISTS product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  price numeric(10,2) NOT NULL CHECK (price >= 0),
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, name)
);

CREATE INDEX IF NOT EXISTS product_variants_product_idx ON product_variants(product_id);

ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pv_select" ON product_variants;
CREATE POLICY "pv_select" ON product_variants FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "pv_insert" ON product_variants;
CREATE POLICY "pv_insert" ON product_variants FOR INSERT
TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active));

DROP POLICY IF EXISTS "pv_update" ON product_variants;
CREATE POLICY "pv_update" ON product_variants FOR UPDATE
TO authenticated
USING (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active))
WITH CHECK (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active));

DROP POLICY IF EXISTS "pv_delete" ON product_variants;
CREATE POLICY "pv_delete" ON product_variants FOR DELETE
TO authenticated
USING (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active));

-- Variação escolhida no item da comanda (texto, preserva histórico)
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS variant_label text;
