-- Administradores podem editar categorias (nome, funcionalidades, ativa) — faltava a política de UPDATE
BEGIN;
DROP POLICY IF EXISTS pc_update ON product_categories;
CREATE POLICY pc_update ON product_categories FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active))
  WITH CHECK (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active));
INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('20261205900000','categorias_update_admin', ARRAY[]::text[]) ON CONFLICT (version) DO NOTHING;
COMMIT;
