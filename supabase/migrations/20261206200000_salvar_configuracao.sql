/*
  Salvar pacote de acompanhamentos e grupo de opções em uma única transação.
  Antes, o navegador criava o registro e depois trocava categorias e itens em chamadas separadas;
  uma falha no meio deixava o cadastro incompleto.
*/
BEGIN;

CREATE OR REPLACE FUNCTION save_template(p_id uuid, p_row jsonb, p_categories jsonb, p_sides jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid := p_id;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores podem alterar o cadastro'; END IF;
  IF coalesce(trim(p_row->>'name'), '') = '' THEN RAISE EXCEPTION 'Informe o nome do pacote'; END IF;
  IF v_id IS NULL THEN
    INSERT INTO variation_templates (name, description, allow_extra, active)
    VALUES (trim(p_row->>'name'), nullif(trim(coalesce(p_row->>'description', '')), ''),
            coalesce((p_row->>'allow_extra')::boolean, false), coalesce((p_row->>'active')::boolean, true))
    RETURNING id INTO v_id;
  ELSE
    UPDATE variation_templates SET
      name = trim(p_row->>'name'),
      description = nullif(trim(coalesce(p_row->>'description', '')), ''),
      allow_extra = coalesce((p_row->>'allow_extra')::boolean, false),
      active = coalesce((p_row->>'active')::boolean, true)
    WHERE id = v_id AND deleted_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Pacote não encontrado'; END IF;
  END IF;
  PERFORM replace_children('variation_template_categories', 'template_id', v_id, coalesce(p_categories, '[]'::jsonb));
  PERFORM replace_children('variation_template_sides', 'template_id', v_id, coalesce(p_sides, '[]'::jsonb));
  RETURN v_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION save_template(uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION save_template(uuid, jsonb, jsonb, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION save_option_group(p_id uuid, p_row jsonb, p_categories jsonb, p_items jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid := p_id;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores podem alterar o cadastro'; END IF;
  IF coalesce(trim(p_row->>'name'), '') = '' THEN RAISE EXCEPTION 'Informe o nome do grupo'; END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cadastre ao menos uma opção';
  END IF;
  IF v_id IS NULL THEN
    INSERT INTO option_groups (name, required, default_option, active)
    VALUES (trim(p_row->>'name'), coalesce((p_row->>'required')::boolean, false), nullif(p_row->>'default_option', ''),
            coalesce((p_row->>'active')::boolean, true))
    RETURNING id INTO v_id;
  ELSE
    UPDATE option_groups SET
      name = trim(p_row->>'name'),
      required = coalesce((p_row->>'required')::boolean, false),
      default_option = nullif(p_row->>'default_option', ''),
      active = coalesce((p_row->>'active')::boolean, true)
    WHERE id = v_id AND deleted_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Grupo não encontrado'; END IF;
  END IF;
  PERFORM replace_children('option_group_categories', 'group_id', v_id, coalesce(p_categories, '[]'::jsonb));
  PERFORM replace_children('option_group_items', 'group_id', v_id, p_items);
  RETURN v_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION save_option_group(uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION save_option_group(uuid, jsonb, jsonb, jsonb) TO authenticated;

COMMIT;
