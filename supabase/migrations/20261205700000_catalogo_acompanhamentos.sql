/*
  Catálogo de acompanhamentos (tela própria): cada acompanhamento é cadastrado uma vez
  (nome, disponibilidade, estoque) e vinculado aos produtos/variações em product_sides.side_id.
*/
BEGIN;
CREATE TABLE IF NOT EXISTS sides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  available boolean NOT NULL DEFAULT true,
  stock_product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS sides_name_uq ON sides (lower(name)) WHERE active;
ALTER TABLE sides ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sides_select ON sides;
CREATE POLICY sides_select ON sides FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS sides_write ON sides;
CREATE POLICY sides_write ON sides FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active))
  WITH CHECK (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active));

ALTER TABLE product_sides ADD COLUMN IF NOT EXISTS side_id uuid REFERENCES sides(id) ON DELETE CASCADE;

INSERT INTO sides (name)
SELECT DISTINCT ON (lower(trim(name))) trim(name) FROM product_sides
WHERE NOT EXISTS (SELECT 1 FROM sides s WHERE lower(s.name) = lower(trim(product_sides.name)) AND s.active)
ORDER BY lower(trim(name));
UPDATE product_sides ps SET side_id = s.id FROM sides s
WHERE ps.side_id IS NULL AND s.active AND lower(s.name) = lower(trim(ps.name));

INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('20261205700000','catalogo_acompanhamentos', ARRAY[]::text[]) ON CONFLICT (version) DO NOTHING;
COMMIT;
