/*
# "O que acompanha" + cardápio online

1. products.description e product_variants.description:
   texto livre com o que vem no produto/variação (ex.: Simples -> mandioca, salada, farofa de soja e molho).
   Aparece no cadastro, ao lançar na comanda, nos painéis de produção e no cardápio online.
2. public_menu(): devolve o cardápio (produtos ativos, preços, variações, opções e descrições)
   para a página pública. Pode ser chamada sem login, mas expõe SOMENTE o que está no cardápio
   — nada de estoque, custo, comandas ou usuários.
*/

ALTER TABLE products ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS description text;

-- Descrições do cardápio atual (só preenche o que estiver vazio)
UPDATE product_variants v SET description = 'Acompanha mandioca, salada, farofa de soja e molho'
FROM products p WHERE p.id = v.product_id AND p.name ILIKE 'espetinho%' AND v.name = 'Simples' AND v.description IS NULL;
UPDATE product_variants v SET description = 'Pode servir uma vez no buffet, com direito a 9 acompanhamentos'
FROM products p WHERE p.id = v.product_id AND p.name ILIKE 'espetinho%' AND v.name = 'Completo' AND v.description IS NULL;
UPDATE product_variants v SET description = 'Somente o espetinho'
FROM products p WHERE p.id = v.product_id AND p.name ILIKE 'espetinho%' AND v.name = 'Avulso' AND v.description IS NULL;
UPDATE products SET description = 'Potinho de 100 g' WHERE name = 'Sobremesa Pote 100g' AND description IS NULL;
UPDATE products SET description = 'Feito na hora' WHERE name = 'Suco Natural' AND description IS NULL;

CREATE OR REPLACE FUNCTION public_menu() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'establishment', coalesce((SELECT value #>> '{}' FROM settings WHERE key = 'establishment_name'), 'Cardápio'),
    'categories', coalesce((
      SELECT jsonb_agg(cat ORDER BY cat->>'sort', cat->>'name')
      FROM (
        SELECT jsonb_build_object(
          'name', coalesce(pc.name, 'Outros'),
          'sort', CASE coalesce(pc.name, 'Outros')
                    WHEN 'Espetinho' THEN '1' WHEN 'Bebida' THEN '2' WHEN 'Suco' THEN '3' WHEN 'Sobremesa' THEN '4' ELSE '9' END,
          'products', jsonb_agg(jsonb_build_object(
            'id', p.id,
            'name', p.name,
            'description', p.description,
            'price', p.sale_price,
            'variants', coalesce((
              SELECT jsonb_agg(jsonb_build_object('name', v.name, 'price', v.price, 'description', v.description) ORDER BY v.sort_order)
              FROM product_variants v WHERE v.product_id = p.id), '[]'::jsonb),
            'options', coalesce((
              SELECT jsonb_agg(o.label ORDER BY o.sort_order)
              FROM product_options o WHERE o.product_id = p.id), '[]'::jsonb)
          ) ORDER BY p.name)
        ) AS cat
        FROM products p
        LEFT JOIN product_categories pc ON pc.id = p.category_id
        WHERE p.active AND p.deleted_at IS NULL
        GROUP BY pc.name
      ) c
    ), '[]'::jsonb)
  );
$$;

REVOKE EXECUTE ON FUNCTION public_menu() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_menu() TO anon, authenticated;

-- 3. Cópia do "o que acompanha" no item lançado (para a cozinha ver no painel e ficar no histórico)
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS item_description text;

CREATE OR REPLACE FUNCTION trg_comanda_item_prep_defaults() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_flow text;
BEGIN
  SELECT p.prep_sector, coalesce(v.prep_flow, p.prep_flow), coalesce(nullif(v.description, ''), nullif(p.description, ''))
    INTO NEW.prep_sector, v_flow, NEW.item_description
  FROM products p
  LEFT JOIN product_variants v ON v.product_id = p.id AND v.name = NEW.variant_label
  WHERE p.id = NEW.product_id;

  NEW.prep_sector := coalesce(NEW.prep_sector, 'other');
  NEW.prep_flow := coalesce(v_flow, 'none');
  NEW.prep_status := CASE WHEN NEW.prep_flow = 'none' THEN 'none' ELSE 'waiting_production' END;
  NEW.preparing_at := NULL;
  NEW.ready_at := NULL;
  NEW.delivered_at := NULL;
  NEW.delivered_by := NULL;
  NEW.delivered_by_name := NULL;
  NEW.prep_updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
