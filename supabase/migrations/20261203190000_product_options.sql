-- Opções/variações por produto (ex.: Água -> Com gás / Sem gás; Espetinho -> Mal passado / Ao ponto / Bem passado)
CREATE TABLE IF NOT EXISTS product_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(trim(label)) > 0),
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, label)
);

CREATE INDEX IF NOT EXISTS product_options_product_idx ON product_options(product_id);

ALTER TABLE product_options ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "po_select" ON product_options;
CREATE POLICY "po_select" ON product_options FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "po_insert" ON product_options;
CREATE POLICY "po_insert" ON product_options FOR INSERT
TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active));

DROP POLICY IF EXISTS "po_update" ON product_options;
CREATE POLICY "po_update" ON product_options FOR UPDATE
TO authenticated
USING (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active))
WITH CHECK (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active));

DROP POLICY IF EXISTS "po_delete" ON product_options;
CREATE POLICY "po_delete" ON product_options FOR DELETE
TO authenticated
USING (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active));

-- Opção escolhida no item da comanda (texto, para preservar histórico mesmo se a opção for removida)
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS option_label text;
