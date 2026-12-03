-- Cardápio Kairós atualizado: ajustes nos espetinhos, bebidas, sucos e sobremesas.

-- 1) Espetinhos: nomes conforme o cardápio novo (preços continuam os mesmos)
UPDATE products SET name = 'Espetinho Coração de Frango', updated_at = now()
WHERE name = 'Espetinho Coração' AND deleted_at IS NULL;
UPDATE products SET name = 'Espetinho Queijo com Bacon', updated_at = now()
WHERE name = 'Espetinho Queijo Coalho com Bacon' AND deleted_at IS NULL;
UPDATE products SET name = 'Espetinho Explosão de Sabor (moda da casa)', updated_at = now()
WHERE name = 'Espetinho Explosão de Sabores' AND deleted_at IS NULL;

-- Picanha saiu do cardápio: só desativa (mantém histórico de vendas)
UPDATE products SET active = false, updated_at = now()
WHERE name = 'Espetinho Picanha' AND deleted_at IS NULL;

-- 2) Categorias
INSERT INTO product_categories (name) VALUES ('Bebida'), ('Suco'), ('Sobremesa')
ON CONFLICT (name) DO NOTHING;

-- 3) Produtos de preço único
CREATE OR REPLACE FUNCTION pg_temp.itens()
RETURNS TABLE (nome text, categoria text, preco numeric)
LANGUAGE sql AS $$
  SELECT nome, categoria, preco::numeric FROM (VALUES
    ('Refrigerante Lata',               'Bebida',  6.00),
    ('Refrigerante KS',                 'Bebida',  4.00),
    ('Refrigerante 1 Litro',            'Bebida', 10.00),
    ('Refrigerante 2 Litros',           'Bebida', 16.00),
    ('Tubaína 600 ml',                  'Bebida',  7.00),
    ('H2O 500 ml',                      'Bebida',  7.00),
    ('H2O 1,5 L',                       'Bebida', 15.00),
    ('Água sem Gás 500 ml',             'Bebida',  4.00),
    ('Água com Gás 500 ml',             'Bebida',  6.00),
    ('Cerveja Long Neck',               'Bebida', 12.00),
    ('Cerveja Lata',                    'Bebida',  6.00),
    ('Cerveja Original 600 ml',         'Bebida', 14.00),
    ('Cerveja Brahma ou Skol 600 ml',   'Bebida', 12.00),
    ('Chopp Caneca 400 ml',             'Bebida',  9.99),
    ('Energético Monster',              'Bebida', 12.00),
    ('Suco Del Valle 600 ml',           'Bebida',  8.00),
    ('Suco Prats de Laranja 900 ml',    'Bebida', 25.00),
    ('Suco Natural',                    'Suco',   10.00),
    ('Sobremesa Pote 100g',             'Sobremesa', 7.00)
  ) v(nome, categoria, preco)
$$;

INSERT INTO products (name, category_id, unit, sale_price, track_stock, active)
SELECT i.nome, pc.id, 'un', i.preco, false, true
FROM pg_temp.itens() i JOIN product_categories pc ON pc.name = i.categoria
WHERE NOT EXISTS (SELECT 1 FROM products p WHERE p.name = i.nome AND p.deleted_at IS NULL);

-- Preços conferidos com o cardápio (caso o produto já existisse)
UPDATE products p SET sale_price = i.preco, active = true, updated_at = now()
FROM pg_temp.itens() i
WHERE p.name = i.nome AND p.deleted_at IS NULL AND p.sale_price <> i.preco
  AND NOT EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id);

-- 4) Suco natural: tamanhos com preço próprio + sabores
INSERT INTO product_variants (product_id, name, price, sort_order)
SELECT p.id, v.name, v.price, v.ord
FROM products p
CROSS JOIN (VALUES ('Copo', 10.00, 0), ('Jarra 750 ml', 20.00, 1), ('Jarra 1,5 L', 30.00, 2)) v(name, price, ord)
WHERE p.name = 'Suco Natural' AND p.deleted_at IS NULL
ON CONFLICT (product_id, name) DO UPDATE SET price = EXCLUDED.price, sort_order = EXCLUDED.sort_order;

-- 5) Opções (escolhidas ao lançar)
INSERT INTO product_options (product_id, label, sort_order)
SELECT p.id, o.label, o.ord
FROM products p
JOIN (VALUES
  ('Suco Natural', 'Abacaxi', 0), ('Suco Natural', 'Acerola', 1), ('Suco Natural', 'Cupuaçu', 2),
  ('Cerveja Brahma ou Skol 600 ml', 'Brahma', 0), ('Cerveja Brahma ou Skol 600 ml', 'Skol', 1),
  ('Sobremesa Pote 100g', 'Mousse de limão', 0), ('Sobremesa Pote 100g', 'Mousse de coco', 1), ('Sobremesa Pote 100g', 'Pudim', 2)
) o(produto, label, ord) ON o.produto = p.name
WHERE p.deleted_at IS NULL
ON CONFLICT (product_id, label) DO NOTHING;

-- Sobremesa: nomes antigos das opções viram os do cardápio novo
DELETE FROM product_options po USING products p
WHERE po.product_id = p.id AND p.name = 'Sobremesa Pote 100g'
  AND po.label IN ('Mousse limão', 'Mousse coco');
