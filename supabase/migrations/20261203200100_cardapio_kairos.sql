-- Cardápio Kairós Espetaria
INSERT INTO product_categories (name) VALUES ('Espetinho'), ('Sobremesa')
ON CONFLICT (name) DO NOTHING;

CREATE OR REPLACE FUNCTION pg_temp.cardapio()
RETURNS TABLE (nome text, categoria text, avulso numeric, simples numeric, completo numeric, ponto boolean, sabores boolean)
LANGUAGE sql AS $$
  SELECT nome, categoria, avulso::numeric, simples::numeric, completo::numeric, ponto, sabores FROM (VALUES
  ('Espetinho Carne Bovina',            'Espetinho', 15, 22, 30, true,  false),
  ('Espetinho Frango',                  'Espetinho', 15, 22, 30, false, false),
  ('Espetinho Carne Suína',             'Espetinho', 15, 22, 30, false, false),
  ('Espetinho Linguiça',                'Espetinho', 15, 22, 30, false, false),
  ('Espetinho Queijo Coalho',           'Espetinho', 15, 22, 30, false, false),
  ('Espetinho Coração',                 'Espetinho', 15, 22, 30, false, false),
  ('Espetinho Frango com Bacon',        'Espetinho', 19, 26, 34, false, false),
  ('Espetinho Carne com Bacon',         'Espetinho', 19, 26, 34, true,  false),
  ('Espetinho Queijo Coalho com Bacon', 'Espetinho', 19, 26, 34, false, false),
  ('Espetinho Picanha',                 'Espetinho', 23, 30, 38, true,  false),
  ('Espetinho Explosão de Sabores',     'Espetinho', 19, 26, 34, false, false),
  ('Sobremesa Pote 100g',               'Sobremesa', 7, NULL::numeric, NULL::numeric, false, true)
  ) v(nome, categoria, avulso, simples, completo, ponto, sabores)
$$;

INSERT INTO products (name, category_id, unit, sale_price, track_stock, active)
SELECT c.nome, pc.id, 'un', c.avulso, false, true
FROM pg_temp.cardapio() c JOIN product_categories pc ON pc.name = c.categoria
WHERE NOT EXISTS (SELECT 1 FROM products p WHERE p.name = c.nome AND p.deleted_at IS NULL);

INSERT INTO product_variants (product_id, name, price, sort_order)
SELECT p.id, v.name, v.price, v.ord
FROM pg_temp.cardapio() c
JOIN products p ON p.name = c.nome AND p.deleted_at IS NULL
CROSS JOIN LATERAL (VALUES ('Avulso', c.avulso, 0), ('Simples', c.simples, 1), ('Completo', c.completo, 2)) v(name, price, ord)
WHERE c.simples IS NOT NULL
ON CONFLICT (product_id, name) DO NOTHING;

INSERT INTO product_options (product_id, label, sort_order)
SELECT p.id, o.label, o.ord
FROM pg_temp.cardapio() c
JOIN products p ON p.name = c.nome AND p.deleted_at IS NULL
CROSS JOIN LATERAL (VALUES ('Mal passado', 0), ('Ao ponto', 1), ('Bem passado', 2)) o(label, ord)
WHERE c.ponto
ON CONFLICT (product_id, label) DO NOTHING;

INSERT INTO product_options (product_id, label, sort_order)
SELECT p.id, o.label, o.ord
FROM pg_temp.cardapio() c
JOIN products p ON p.name = c.nome AND p.deleted_at IS NULL
CROSS JOIN LATERAL (VALUES ('Mousse limão', 0), ('Mousse coco', 1), ('Pudim', 2)) o(label, ord)
WHERE c.sabores
ON CONFLICT (product_id, label) DO NOTHING;
