/*
  Correções encontradas na revisão do fluxo:
    1. Ranking: a quantidade do item já é a ativa (descontado o cancelado); não subtrair de novo
    2. Conta do cliente: o limite de tentativas conta códigos DIFERENTES errados (consultar o mesmo código
       encerrado várias vezes não bloqueia os outros clientes) e a tela deixa de repetir a consulta
    3. Itens enviados à produção: quantidade/preço/produto só mudam pelas funções do sistema; item enviado não é apagado direto
    4. Fechar caixa esquecido: permite informar o horário real do fechamento
    5. Juntar comandas: trava na ordem certa, valida origem/destino, leva desconto, taxa e chamados em aberto
    6. Chamado do cliente: intervalo mínimo de 30 s entre pedidos do mesmo tipo
    7. Relatório de atendimento: inclui usuários desativados
*/
BEGIN;

-- ============================== 1. RANKING ==============================
CREATE OR REPLACE FUNCTION report_ranking(p_from timestamptz, p_to timestamptz) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores'; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('name', name, 'quantity', qty, 'total', total, 'comandas', comandas) ORDER BY qty DESC, total DESC)
    FROM (
      SELECT ci.product_name AS name,
             sum(ci.quantity) AS qty,
             sum(ci.total) AS total,
             count(DISTINCT ci.comanda_id) AS comandas
      FROM sales s JOIN comanda_items ci ON ci.comanda_id = s.comanda_id
      WHERE s.created_at >= p_from AND s.created_at <= p_to AND ci.prep_status <> 'cancelled' AND ci.quantity > 0
      GROUP BY ci.product_name
    ) r), '[]'::jsonb);
END;
$$;
REVOKE EXECUTE ON FUNCTION report_ranking(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION report_ranking(timestamptz, timestamptz) TO authenticated;

-- ============================== 2. LIMITE DE TENTATIVAS ==============================
ALTER TABLE access_failures ADD COLUMN IF NOT EXISTS code text;

CREATE OR REPLACE FUNCTION _comanda_by_code(p_code text) RETURNS comandas
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_code text := regexp_replace(coalesce(p_code, ''), '[^0-9]', '', 'g');
  v_c comandas;
BEGIN
  IF NOT coalesce((SELECT (value ->> 'enabled')::boolean FROM settings WHERE key = 'customer_account'), false) THEN
    RAISE EXCEPTION 'O acompanhamento da conta pelo celular não está disponível neste estabelecimento.';
  END IF;
  -- Quem tenta adivinhar testa códigos diferentes; repetir o mesmo código encerrado conta uma vez só
  IF (SELECT count(DISTINCT code) FROM access_failures WHERE at > now() - interval '1 minute') >= 20 THEN
    RAISE EXCEPTION 'Muitas tentativas. Aguarde um minuto e tente de novo.';
  END IF;
  IF length(v_code) = 6 THEN
    SELECT * INTO v_c FROM comandas WHERE access_code = v_code AND status IN ('open', 'awaiting_payment');
    IF FOUND THEN RETURN v_c; END IF;
  END IF;
  DELETE FROM access_failures WHERE at < now() - interval '1 hour';
  INSERT INTO access_failures (code) VALUES (v_code);
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION _comanda_by_code(text) FROM PUBLIC, anon, authenticated;

-- ============================== 3. ITENS ENVIADOS ==============================
CREATE OR REPLACE FUNCTION comanda_items_protect_sent_trg() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('app.comanda_rpc', true), '') = '1' THEN
    RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'DELETE' THEN
    -- apagar a comanda inteira (cascata) continua permitido
    IF OLD.prep_status NOT IN ('draft', 'cancelled') AND EXISTS (SELECT 1 FROM comandas WHERE id = OLD.comanda_id) THEN
      RAISE EXCEPTION 'Item já enviado não pode ser apagado. Use o cancelamento de item.';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.prep_status <> 'draft'
     AND (NEW.quantity IS DISTINCT FROM OLD.quantity OR NEW.unit_price IS DISTINCT FROM OLD.unit_price OR NEW.product_id IS DISTINCT FROM OLD.product_id) THEN
    RAISE EXCEPTION 'Quantidade, preço e produto de um item enviado só mudam pelo cancelamento de item.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS comanda_items_protect_sent ON comanda_items;
CREATE TRIGGER comanda_items_protect_sent BEFORE UPDATE OR DELETE ON comanda_items
  FOR EACH ROW EXECUTE FUNCTION comanda_items_protect_sent_trg();

-- ============================== 4. FECHAR CAIXA COM HORÁRIO REAL ==============================
DROP FUNCTION IF EXISTS close_cash_session(uuid, numeric);
CREATE OR REPLACE FUNCTION close_cash_session(p_session_id uuid, p_counted numeric, p_closed_at timestamptz DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_s cash_sessions;
  v_expected numeric(10,2);
  v_diff numeric(10,2);
  v_closed_at timestamptz := coalesce(p_closed_at, now());
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_users WHERE id = auth.uid() AND active) THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  IF p_counted IS NULL OR p_counted < 0 THEN RAISE EXCEPTION 'Valor contado inválido'; END IF;
  SELECT * INTO v_s FROM cash_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Caixa não encontrado'; END IF;
  IF v_s.status <> 'open' THEN RAISE EXCEPTION 'Este caixa já está fechado'; END IF;
  IF v_closed_at < v_s.opened_at THEN RAISE EXCEPTION 'O horário de fechamento não pode ser antes da abertura do caixa'; END IF;
  IF v_closed_at > now() + interval '1 minute' THEN RAISE EXCEPTION 'O horário de fechamento não pode ser no futuro'; END IF;
  v_expected := v_s.opening_amount
    + coalesce((SELECT sum(m.amount) FROM cash_movements m JOIN payment_methods pm ON m.type = 'sale_' || pm.code
                WHERE m.session_id = p_session_id AND pm.is_cash), 0)
    + coalesce((SELECT sum(amount) FROM cash_movements WHERE session_id = p_session_id AND type = 'entry'), 0)
    - coalesce((SELECT sum(amount) FROM cash_movements WHERE session_id = p_session_id AND type IN ('withdrawal', 'expense')), 0);
  v_diff := round(p_counted - v_expected, 2);
  UPDATE cash_sessions SET status = 'closed', closing_amount = p_counted, expected_amount = v_expected,
    difference = v_diff, closed_by = auth.uid(), closed_at = v_closed_at
  WHERE id = p_session_id;
  RETURN jsonb_build_object('expected', v_expected, 'difference', v_diff);
END;
$$;
REVOKE EXECUTE ON FUNCTION close_cash_session(uuid, numeric, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION close_cash_session(uuid, numeric, timestamptz) TO authenticated;

-- ============================== 5. JUNTAR COMANDAS ==============================
CREATE OR REPLACE FUNCTION merge_comandas(p_source_id uuid, p_target_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_src comandas;
  v_dst comandas;
  v_base int;
  v_count int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_users WHERE id = auth.uid() AND active) THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  IF p_source_id = p_target_id THEN RAISE EXCEPTION 'Escolha outra comanda'; END IF;
  -- trava sempre na mesma ordem (evita impasse quando duas pessoas juntam em sentidos opostos)
  PERFORM 1 FROM comandas WHERE id IN (p_source_id, p_target_id) ORDER BY id FOR UPDATE;
  SELECT * INTO v_src FROM comandas WHERE id = p_source_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda de origem não encontrada'; END IF;
  SELECT * INTO v_dst FROM comandas WHERE id = p_target_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda de destino não encontrada'; END IF;
  IF v_src.status NOT IN ('open', 'awaiting_payment') OR v_dst.status NOT IN ('open', 'awaiting_payment') THEN
    RAISE EXCEPTION 'As duas comandas precisam estar abertas';
  END IF;

  SELECT coalesce(max(number), 0) INTO v_base FROM comanda_orders WHERE comanda_id = p_target_id;
  UPDATE comanda_orders o SET comanda_id = p_target_id, number = v_base + o.number
  WHERE o.comanda_id = p_source_id;

  PERFORM set_config('app.prep_status_rpc', '1', true);
  PERFORM set_config('app.comanda_rpc', '1', true);
  UPDATE comanda_items SET comanda_id = p_target_id WHERE comanda_id = p_source_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  PERFORM set_config('app.prep_status_rpc', '', true);
  PERFORM set_config('app.comanda_rpc', '', true);
  UPDATE comanda_item_stages SET comanda_id = p_target_id WHERE comanda_id = p_source_id;
  UPDATE comanda_item_status_history SET comanda_id = p_target_id WHERE comanda_id = p_source_id;
  UPDATE production_alerts SET comanda_id = p_target_id WHERE comanda_id = p_source_id;
  UPDATE comanda_item_deliveries SET comanda_id = p_target_id WHERE comanda_id = p_source_id;
  UPDATE comanda_item_cancellations SET comanda_id = p_target_id WHERE comanda_id = p_source_id;

  -- Chamados do cliente passam para o destino (os que repetem um chamado ativo do mesmo tipo são cancelados pelo gatilho)
  UPDATE service_requests s SET comanda_id = p_target_id
  WHERE s.comanda_id = p_source_id
    AND (s.status NOT IN ('pending', 'in_progress')
         OR NOT EXISTS (SELECT 1 FROM service_requests d WHERE d.comanda_id = p_target_id AND d.kind = s.kind AND d.status IN ('pending', 'in_progress')));

  UPDATE comandas SET
    customer_id = coalesce(v_dst.customer_id, v_src.customer_id),
    customer_name = coalesce(v_dst.customer_name, v_src.customer_name),
    notes = nullif(concat_ws(' | ', v_dst.notes, v_src.notes), ''),
    discount_amount = coalesce(v_dst.discount_amount, 0) + coalesce(v_src.discount_amount, 0),
    discount_reason = coalesce(nullif(v_dst.discount_reason, ''), v_src.discount_reason),
    service_fee_enabled = v_dst.service_fee_enabled OR v_src.service_fee_enabled
  WHERE id = p_target_id;

  UPDATE comandas SET status = 'cancelled', cancel_reason = 'Juntada com ' || v_dst.label, closed_at = now(), closed_by = auth.uid()
  WHERE id = p_source_id;

  PERFORM log_comanda_event(p_target_id, 'table_changed',
    'Juntada com ' || v_src.label || ' (' || v_count || ' itens trazidos)', NULL);
  PERFORM log_comanda_event(p_source_id, 'table_changed', 'Itens transferidos para ' || v_dst.label, NULL);
END;
$$;
REVOKE EXECUTE ON FUNCTION merge_comandas(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION merge_comandas(uuid, uuid) TO authenticated;

-- ============================== 6. CHAMADO: INTERVALO MÍNIMO ==============================
CREATE OR REPLACE FUNCTION public_account_request(p_code text, p_kind text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_c comandas;
  v_id uuid;
BEGIN
  IF p_kind NOT IN ('waiter', 'bill') THEN RAISE EXCEPTION 'Tipo de solicitação inválido'; END IF;
  v_c := _comanda_by_code(p_code);
  IF v_c.id IS NULL THEN RETURN jsonb_build_object('invalid', true); END IF;
  IF EXISTS (SELECT 1 FROM service_requests WHERE comanda_id = v_c.id AND kind = p_kind AND created_at > now() - interval '30 seconds') THEN
    RETURN jsonb_build_object('created', false, 'throttled', true);
  END IF;
  INSERT INTO service_requests (comanda_id, kind) VALUES (v_c.id, p_kind)
  ON CONFLICT (comanda_id, kind) WHERE status IN ('pending', 'in_progress') DO NOTHING
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('created', v_id IS NOT NULL);
END;
$$;
REVOKE EXECUTE ON FUNCTION public_account_request(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_account_request(text, text) TO anon, authenticated;

-- ============================== 7. ATENDIMENTO: INCLUI DESATIVADOS ==============================
CREATE OR REPLACE FUNCTION report_staff(p_from timestamptz, p_to timestamptz) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores'; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(u ORDER BY (u->>'total')::numeric DESC, u->>'name')
    FROM (
      SELECT jsonb_build_object(
        'id', a.id,
        'name', a.name,
        'comandas', count(s.id),
        'total', coalesce(sum(s.total), 0),
        'orders', (SELECT count(*) FROM comanda_orders o WHERE o.sent_by = a.id AND o.sent_at >= p_from AND o.sent_at <= p_to),
        'list', coalesce(jsonb_agg(jsonb_build_object(
          'id', c.id,
          'label', coalesce(c.label, 'Mesa ' || t.number::text),
          'customer', c.customer_name,
          'opened_at', c.opened_at,
          'sold_at', s.created_at,
          'total', s.total
        ) ORDER BY s.created_at DESC) FILTER (WHERE s.id IS NOT NULL), '[]'::jsonb)
      ) AS u
      FROM app_users a
      LEFT JOIN comandas c ON c.opened_by = a.id
      LEFT JOIN sales s ON s.comanda_id = c.id AND s.created_at >= p_from AND s.created_at <= p_to
      LEFT JOIN dining_tables t ON t.id = c.table_id
      GROUP BY a.id, a.name
    ) x), '[]'::jsonb);
END;
$$;
REVOKE EXECUTE ON FUNCTION report_staff(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION report_staff(timestamptz, timestamptz) TO authenticated;

COMMIT;
