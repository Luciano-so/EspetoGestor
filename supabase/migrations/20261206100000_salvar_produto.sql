/*
  Salvar produto em uma única transação (produto + opções + faixas de preço + estoque inicial).
  Antes, o navegador fazia 3 ou 4 chamadas separadas e uma falha deixava o produto salvo pela metade.
*/
BEGIN;

CREATE OR REPLACE FUNCTION save_product(
  p_id uuid, p_product jsonb, p_options jsonb, p_variants jsonb, p_initial_stock numeric DEFAULT 0
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_allowed text[] := ARRAY['name', 'template_id', 'option_group_id', 'category_id', 'unit', 'sale_price', 'cost_price',
    'min_stock', 'track_stock', 'active', 'sellable', 'show_on_menu', 'lock_after_production', 'prep_sector', 'prep_flow',
    'description', 'prep_minutes_grill', 'prep_minutes_kitchen'];
  v_cols text;
  v_id uuid := p_id;
  v_rows int;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores podem alterar o cadastro'; END IF;
  IF jsonb_typeof(p_product) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Dados do produto inválidos'; END IF;

  SELECT string_agg(format('%I', k), ', ') INTO v_cols
  FROM jsonb_object_keys(p_product) AS k WHERE k = ANY (v_allowed);
  IF v_cols IS NULL THEN RAISE EXCEPTION 'Dados do produto inválidos'; END IF;

  IF v_id IS NULL THEN
    EXECUTE format('INSERT INTO products (%1$s) SELECT %1$s FROM jsonb_populate_record(null::products, $1) RETURNING id', v_cols)
      INTO v_id USING p_product;
    IF coalesce(p_initial_stock, 0) > 0 AND coalesce((p_product->>'track_stock')::boolean, true) THEN
      PERFORM register_stock_movement(v_id, 'in', p_initial_stock, 'Estoque inicial (cadastro do produto)', false);
    END IF;
  ELSE
    EXECUTE format('UPDATE products SET (%1$s) = (SELECT %1$s FROM jsonb_populate_record(null::products, $1)), updated_at = now() WHERE id = $2 AND deleted_at IS NULL', v_cols)
      USING p_product, v_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN RAISE EXCEPTION 'Produto não encontrado'; END IF;
  END IF;

  IF p_options IS NOT NULL THEN
    PERFORM replace_children('product_options', 'product_id', v_id, p_options);
  END IF;
  IF p_variants IS NOT NULL THEN
    PERFORM replace_children('product_variants', 'product_id', v_id, p_variants);
  END IF;
  RETURN v_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION save_product(uuid, jsonb, jsonb, jsonb, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION save_product(uuid, jsonb, jsonb, jsonb, numeric) TO authenticated;

COMMIT;
