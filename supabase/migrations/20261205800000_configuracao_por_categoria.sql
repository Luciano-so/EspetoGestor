/*
  Configuração centralizada por categoria
    - product_categories: chaves de funcionalidades (o que os produtos da categoria usam)
    - variation_templates (+ sides, + categorias): "Variações" compartilhadas que definem os acompanhamentos
    - option_groups (+ itens, + categorias): grupos exclusivos para o ponto da carne
    - product_variants.template_id / products.template_id / products.option_group_id: vínculos do produto
    - Regras no banco: vínculo só com configuração ativa e compatível com a categoria;
      ponto obrigatório sem padrão bloqueia o lançamento; padrão é aplicado quando não escolhido.
    - Pedidos lançados continuam com a própria cópia (variant_label, option_label, sides).
*/
BEGIN;

-- 1. Categoria define as funcionalidades
ALTER TABLE product_categories
  ADD COLUMN IF NOT EXISTS uses_price_variants boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS uses_sides boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS uses_option_group boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS uses_item_options boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS uses_grill boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS uses_kitchen boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;

-- 2. Variações compartilhadas (acompanhamentos)
CREATE TABLE IF NOT EXISTS variation_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  description text,
  allow_extra boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS variation_templates_name_uq ON variation_templates (lower(name)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS variation_template_sides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL REFERENCES variation_templates(id) ON DELETE CASCADE,
  side_id uuid NOT NULL REFERENCES sides(id) ON DELETE CASCADE,
  is_default boolean NOT NULL DEFAULT false,
  can_remove boolean NOT NULL DEFAULT true,
  can_swap boolean NOT NULL DEFAULT true,
  as_substitute boolean NOT NULL DEFAULT true,
  as_extra boolean NOT NULL DEFAULT false,
  swap_price numeric(10,2) NOT NULL DEFAULT 0 CHECK (swap_price >= 0),
  extra_price numeric(10,2) NOT NULL DEFAULT 0 CHECK (extra_price >= 0),
  sort_order int NOT NULL DEFAULT 0,
  UNIQUE (template_id, side_id)
);

CREATE TABLE IF NOT EXISTS variation_template_categories (
  template_id uuid NOT NULL REFERENCES variation_templates(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES product_categories(id) ON DELETE CASCADE,
  PRIMARY KEY (template_id, category_id)
);

-- 3. Grupos de opções (ponto da carne)
CREATE TABLE IF NOT EXISTS option_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  required boolean NOT NULL DEFAULT true,
  default_option text,
  active boolean NOT NULL DEFAULT true,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS option_groups_name_uq ON option_groups (lower(name)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS option_group_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES option_groups(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(trim(label)) > 0),
  sort_order int NOT NULL DEFAULT 0,
  UNIQUE (group_id, label)
);

CREATE TABLE IF NOT EXISTS option_group_categories (
  group_id uuid NOT NULL REFERENCES option_groups(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES product_categories(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, category_id)
);

-- RLS: leitura para autenticados (e cardápio público), escrita só admin
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['variation_templates','variation_template_sides','variation_template_categories','option_groups','option_group_items','option_group_categories'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_select', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO anon, authenticated USING (true)', t || '_select', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_write', t);
    EXECUTE format($p$CREATE POLICY %I ON %I FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active))
      WITH CHECK (EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active))$p$, t || '_write', t);
  END LOOP;
END $$;
DROP POLICY IF EXISTS sides_select ON sides;
CREATE POLICY sides_select ON sides FOR SELECT TO anon, authenticated USING (true);

-- 4. Vínculos do produto
ALTER TABLE products ADD COLUMN IF NOT EXISTS template_id uuid REFERENCES variation_templates(id);
ALTER TABLE products ADD COLUMN IF NOT EXISTS option_group_id uuid REFERENCES option_groups(id);
ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS template_id uuid REFERENCES variation_templates(id);

-- 5. Regras de compatibilidade (backend)
CREATE OR REPLACE FUNCTION check_product_config(p_product_id uuid) RETURNS void
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  p products;
  c product_categories;
  v record;
BEGIN
  SELECT * INTO p FROM products WHERE id = p_product_id;
  IF NOT FOUND OR p.deleted_at IS NOT NULL THEN RETURN; END IF;
  SELECT * INTO c FROM product_categories WHERE id = p.category_id;

  IF p.option_group_id IS NOT NULL THEN
    IF c.id IS NULL OR NOT c.uses_option_group THEN
      RAISE EXCEPTION 'A categoria deste produto não usa grupo de opções (ponto da carne)';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM option_groups g JOIN option_group_categories gc ON gc.group_id = g.id
                   WHERE g.id = p.option_group_id AND g.active AND g.deleted_at IS NULL AND gc.category_id = c.id) THEN
      RAISE EXCEPTION 'Grupo de opções inativo ou não compatível com a categoria "%"', c.name;
    END IF;
  END IF;

  FOR v IN
    SELECT NULL::text AS vname, p.template_id AS tid WHERE p.template_id IS NOT NULL
    UNION ALL
    SELECT name, template_id FROM product_variants WHERE product_id = p.id AND template_id IS NOT NULL
  LOOP
    IF c.id IS NULL OR NOT c.uses_sides THEN
      RAISE EXCEPTION 'A categoria deste produto não usa variações com acompanhamentos';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM variation_templates t JOIN variation_template_categories tc ON tc.template_id = t.id
                   WHERE t.id = v.tid AND t.active AND t.deleted_at IS NULL AND tc.category_id = c.id) THEN
      RAISE EXCEPTION 'Variação %inativa ou não compatível com a categoria "%"',
        CASE WHEN v.vname IS NULL THEN '' ELSE '"' || v.vname || '" ' END, c.name;
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION trg_products_config_check() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT'
     OR NEW.category_id IS DISTINCT FROM OLD.category_id
     OR NEW.option_group_id IS DISTINCT FROM OLD.option_group_id
     OR NEW.template_id IS DISTINCT FROM OLD.template_id THEN
    PERFORM check_product_config(NEW.id);
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS products_config_check_trg ON products;
CREATE CONSTRAINT TRIGGER products_config_check_trg AFTER INSERT OR UPDATE ON products
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_products_config_check();

CREATE OR REPLACE FUNCTION trg_variants_config_check() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.template_id IS NOT NULL THEN PERFORM check_product_config(NEW.product_id); END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS variants_config_check_trg ON product_variants;
CREATE CONSTRAINT TRIGGER variants_config_check_trg AFTER INSERT OR UPDATE ON product_variants
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_variants_config_check();

-- Ponto da carne no lançamento: aplica o padrão; obrigatório sem padrão bloqueia (lançamentos feitos pelo app)
CREATE OR REPLACE FUNCTION trg_comanda_item_option_group() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  g option_groups;
BEGIN
  SELECT og.* INTO g FROM products p JOIN option_groups og ON og.id = p.option_group_id WHERE p.id = NEW.product_id;
  IF NOT FOUND OR coalesce(NEW.option_label, '') <> '' THEN RETURN NEW; END IF;
  IF coalesce(g.default_option, '') <> '' THEN
    NEW.option_label := g.default_option;
  ELSIF g.required AND current_user IN ('authenticated', 'anon') AND coalesce(NEW.is_courtesy, false) = false THEN
    RAISE EXCEPTION 'Escolha o % de "%"', lower(g.name), NEW.product_name;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS comanda_item_option_group_trg ON comanda_items;
CREATE TRIGGER comanda_item_option_group_trg BEFORE INSERT ON comanda_items
  FOR EACH ROW EXECUTE FUNCTION trg_comanda_item_option_group();

-- 6. Migração dos dados atuais
UPDATE product_categories c SET
  uses_price_variants = EXISTS (SELECT 1 FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.category_id = c.id AND p.deleted_at IS NULL),
  uses_item_options = EXISTS (SELECT 1 FROM product_options o JOIN products p ON p.id = o.product_id WHERE p.category_id = c.id AND p.deleted_at IS NULL)
                      AND c.name NOT ILIKE 'espet%',
  uses_grill = EXISTS (SELECT 1 FROM products p LEFT JOIN product_variants v ON v.product_id = p.id
                       WHERE p.category_id = c.id AND p.deleted_at IS NULL AND (p.prep_flow IN ('grill','grill_kitchen') OR v.prep_flow IN ('grill','grill_kitchen'))),
  uses_kitchen = EXISTS (SELECT 1 FROM products p LEFT JOIN product_variants v ON v.product_id = p.id
                       WHERE p.category_id = c.id AND p.deleted_at IS NULL AND (p.prep_flow IN ('kitchen','grill_kitchen') OR v.prep_flow IN ('kitchen','grill_kitchen'))),
  uses_sides = c.name ILIKE 'espet%',
  uses_option_group = c.name ILIKE 'espet%';

-- Variação "Espetinho Simples" a partir dos acompanhamentos atuais do Simples
INSERT INTO variation_templates (name, description)
SELECT 'Espetinho Simples', 'Direito a 2 acompanhamentos (mandioca e farofa de soja) + molho'
WHERE NOT EXISTS (SELECT 1 FROM variation_templates WHERE lower(name) = 'espetinho simples' AND deleted_at IS NULL);

INSERT INTO variation_template_sides (template_id, side_id, is_default, can_remove, can_swap, as_substitute, as_extra, swap_price, extra_price, sort_order)
SELECT DISTINCT ON (ps.side_id) t.id, ps.side_id, ps.is_default, ps.can_remove, ps.can_swap, ps.as_substitute, ps.as_extra, ps.swap_price, ps.extra_price, ps.sort_order
FROM product_sides ps CROSS JOIN variation_templates t
WHERE t.name = 'Espetinho Simples' AND t.deleted_at IS NULL AND ps.variant_name = 'Simples' AND ps.side_id IS NOT NULL
ORDER BY ps.side_id, ps.sort_order
ON CONFLICT (template_id, side_id) DO NOTHING;

INSERT INTO variation_template_categories (template_id, category_id)
SELECT t.id, c.id FROM variation_templates t, product_categories c
WHERE t.name = 'Espetinho Simples' AND c.uses_sides ON CONFLICT DO NOTHING;

-- Grupo "Ponto da carne"
INSERT INTO option_groups (name, required)
SELECT 'Ponto da carne', true
WHERE NOT EXISTS (SELECT 1 FROM option_groups WHERE lower(name) = 'ponto da carne' AND deleted_at IS NULL);
INSERT INTO option_group_items (group_id, label, sort_order)
SELECT g.id, x.label, x.ord FROM option_groups g,
  (VALUES ('Mal passado', 0), ('Ao ponto', 1), ('Bem passado', 2)) AS x(label, ord)
WHERE g.name = 'Ponto da carne' AND g.deleted_at IS NULL ON CONFLICT DO NOTHING;
INSERT INTO option_group_categories (group_id, category_id)
SELECT g.id, c.id FROM option_groups g, product_categories c
WHERE g.name = 'Ponto da carne' AND c.uses_option_group ON CONFLICT DO NOTHING;

-- Vínculos dos produtos (validação adiada até o COMMIT)
UPDATE product_variants v SET template_id = t.id
FROM variation_templates t, products p, product_categories c
WHERE t.name = 'Espetinho Simples' AND t.deleted_at IS NULL AND v.name = 'Simples'
  AND p.id = v.product_id AND c.id = p.category_id AND c.uses_sides;

UPDATE products p SET option_group_id = g.id
FROM option_groups g, product_categories c
WHERE g.name = 'Ponto da carne' AND g.deleted_at IS NULL AND c.id = p.category_id AND c.uses_option_group
  AND EXISTS (SELECT 1 FROM product_options o WHERE o.product_id = p.id AND o.label IN ('Mal passado', 'Ao ponto', 'Bem passado'));
DELETE FROM product_options o USING products p, product_categories c
WHERE o.product_id = p.id AND c.id = p.category_id AND c.uses_option_group AND p.option_group_id IS NOT NULL;

-- Acompanhamentos por produto deixam de existir: vêm da variação
DELETE FROM product_sides;

INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('20261205800000','configuracao_por_categoria', ARRAY[]::text[]) ON CONFLICT (version) DO NOTHING;
COMMIT;
