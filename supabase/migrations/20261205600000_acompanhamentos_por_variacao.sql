-- Acompanhamentos podem pertencer a uma variação (ex.: Simples) — ligados pelo nome da variação; NULL = produto todo
BEGIN;
ALTER TABLE product_sides ADD COLUMN IF NOT EXISTS variant_name text;
INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('20261205600000','acompanhamentos_por_variacao', ARRAY[]::text[]) ON CONFLICT (version) DO NOTHING;
COMMIT;
