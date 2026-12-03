/*
# Visibilidade do produto: venda, cardápio e estoque zerado

- sellable: o produto é vendido (aparece na mesa e pode ir para o cardápio).
  Desligado = item só para controle de estoque (insumos).
- show_on_menu: aparece no cardápio online.
- Produto com controle de estoque e saldo zerado continua no cardápio, marcado como "Indisponível".
*/

ALTER TABLE products ADD COLUMN IF NOT EXISTS sellable boolean NOT NULL DEFAULT true;
ALTER TABLE products ADD COLUMN IF NOT EXISTS show_on_menu boolean NOT NULL DEFAULT true;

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
            'out_of_stock', (p.track_stock AND p.current_stock <= 0),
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
          AND p.sellable AND p.show_on_menu
        GROUP BY pc.name
      ) c
    ), '[]'::jsonb)
  );
$$;

REVOKE EXECUTE ON FUNCTION public_menu() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_menu() TO anon, authenticated;
