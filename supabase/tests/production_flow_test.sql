-- Testes do fluxo de produção (churrasqueira / cozinha / entrega).
-- Rodar no SQL Editor do Supabase (ou psql). Tudo acontece numa transação desfeita no final (ROLLBACK):
-- nenhum dado fica no banco. Se alguma verificação falhar, a execução para com a mensagem do ASSERT.

BEGIN;

-- Simula um usuário logado (o administrador)
SELECT set_config('request.jwt.claims',
  json_build_object('sub', (SELECT id FROM app_users WHERE role = 'admin' AND active ORDER BY created_at LIMIT 1),
                    'role', 'authenticated')::text, true);

DO $$
DECLARE
  v_table uuid;
  v_comanda uuid;
  v_carne uuid;
  v_frango uuid;
  v_refri uuid;
  v_simples uuid;     -- item: espetinho simples
  v_completo uuid;    -- item: espetinho completo
  v_outro uuid;       -- item: outro espetinho completo (cenário 3)
  v_bebida uuid;      -- item sem produção
  v_grill uuid;
  v_kitchen uuid;
  v_status text;
  v_n int;
BEGIN
  SELECT id INTO v_table FROM dining_tables WHERE active ORDER BY number LIMIT 1;
  SELECT id INTO v_carne FROM products WHERE name = 'Espetinho Carne Bovina' AND deleted_at IS NULL;
  SELECT id INTO v_frango FROM products WHERE name = 'Espetinho Frango' AND deleted_at IS NULL;
  SELECT id INTO v_refri FROM products WHERE name = 'Refrigerante Lata' AND deleted_at IS NULL;
  ASSERT v_table IS NOT NULL AND v_carne IS NOT NULL AND v_frango IS NOT NULL AND v_refri IS NOT NULL,
    'Pré-requisito: mesa e produtos de teste precisam existir';

  INSERT INTO comandas (table_id, customer_name) VALUES (v_table, 'TESTE AUTOMÁTICO') RETURNING id INTO v_comanda;

  -- ===================== Cenário 1: espetinho simples =====================
  INSERT INTO comanda_items (comanda_id, product_id, product_name, unit_price, quantity, total, variant_label)
  VALUES (v_comanda, v_carne, 'Espetinho Carne Bovina (Simples)', 22, 2, 44, 'Simples')
  RETURNING id INTO v_simples;

  -- Lançado fica como rascunho: nada na produção até enviar
  SELECT prep_status INTO v_status FROM comanda_items WHERE id = v_simples;
  ASSERT v_status = 'draft', 'C1: lançamento deveria ficar como rascunho, veio ' || v_status;
  ASSERT (SELECT count(*) FROM comanda_item_stages WHERE comanda_item_id = v_simples) = 0, 'C1: rascunho não pode ir para a produção';
  PERFORM send_comanda_order(v_comanda);

  SELECT prep_status INTO v_status FROM comanda_items WHERE id = v_simples;
  ASSERT v_status = 'waiting_production', 'C1: simples deveria começar Aguardando produção, veio ' || v_status;
  SELECT id INTO v_grill FROM comanda_item_stages WHERE comanda_item_id = v_simples AND sector = 'grill';
  SELECT id INTO v_kitchen FROM comanda_item_stages WHERE comanda_item_id = v_simples AND sector = 'kitchen';
  ASSERT v_grill IS NOT NULL, 'C1: deveria aparecer na churrasqueira';
  ASSERT v_kitchen IS NOT NULL, 'C1: deveria aparecer na cozinha';

  -- cozinha não pode mexer na etapa da churrasqueira
  BEGIN
    PERFORM set_stage_status(v_grill, 'kitchen', 'done');
    RAISE EXCEPTION 'C1: cozinha conseguiu alterar a churrasqueira';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'C1:%' THEN RAISE; END IF;
  END;

  PERFORM set_stage_status(v_grill, 'grill', 'in_progress');
  SELECT prep_status INTO v_status FROM comanda_items WHERE id = v_simples;
  ASSERT v_status = 'in_production', 'C1: deveria estar Em produção, veio ' || v_status;

  PERFORM set_stage_status(v_grill, 'grill', 'done');           -- churrasqueira termina primeiro
  SELECT prep_status INTO v_status FROM comanda_items WHERE id = v_simples;
  ASSERT v_status = 'waiting_kitchen', 'C1: deveria aguardar complementos, veio ' || v_status;

  -- não pode entregar ainda
  BEGIN
    PERFORM deliver_item(v_simples);
    RAISE EXCEPTION 'C1: entregou com etapa pendente';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'C1:%' THEN RAISE; END IF;
  END;

  PERFORM set_stage_status(v_kitchen, 'kitchen', 'done');
  SELECT prep_status INTO v_status FROM comanda_items WHERE id = v_simples;
  ASSERT v_status = 'ready', 'C1: deveria estar Aguardando entrega, veio ' || v_status;
  ASSERT (SELECT ready_at IS NOT NULL FROM comanda_items WHERE id = v_simples), 'C1: ready_at deveria estar preenchido';

  PERFORM deliver_item(v_simples);
  SELECT prep_status INTO v_status FROM comanda_items WHERE id = v_simples;
  ASSERT v_status = 'delivered', 'C1: deveria estar Entregue, veio ' || v_status;

  -- ===================== Cenário 2: espetinho completo =====================
  INSERT INTO comanda_items (comanda_id, product_id, product_name, unit_price, quantity, total, variant_label)
  VALUES (v_comanda, v_carne, 'Espetinho Carne Bovina (Completo)', 30, 1, 30, 'Completo')
  RETURNING id INTO v_completo;
  PERFORM send_comanda_order(v_comanda);

  SELECT count(*) INTO v_n FROM comanda_item_stages WHERE comanda_item_id = v_completo AND sector = 'kitchen';
  ASSERT v_n = 0, 'C2: completo não deveria criar tarefa para a cozinha';
  SELECT id INTO v_grill FROM comanda_item_stages WHERE comanda_item_id = v_completo AND sector = 'grill';
  ASSERT v_grill IS NOT NULL, 'C2: completo deveria aparecer na churrasqueira';

  PERFORM set_stage_status(v_grill, 'grill', 'in_progress');
  PERFORM set_stage_status(v_grill, 'grill', 'done');
  SELECT prep_status INTO v_status FROM comanda_items WHERE id = v_completo;
  ASSERT v_status = 'ready', 'C2: completo deveria ir direto para entrega, veio ' || v_status;

  -- ===================== Cenário 3: vários itens na mesma comanda =====================
  INSERT INTO comanda_items (comanda_id, product_id, product_name, unit_price, quantity, total, variant_label)
  VALUES (v_comanda, v_frango, 'Espetinho Frango (Completo)', 30, 3, 90, 'Completo')
  RETURNING id INTO v_outro;
  INSERT INTO comanda_items (comanda_id, product_id, product_name, unit_price, quantity, total)
  VALUES (v_comanda, v_refri, 'Refrigerante Lata', 6, 2, 12)
  RETURNING id INTO v_bebida;
  PERFORM send_comanda_order(v_comanda);
  ASSERT (SELECT count(*) FROM comanda_orders WHERE comanda_id = v_comanda) = 3, 'C3: deveriam existir 3 pedidos (#1, #2, #3)';
  ASSERT (SELECT number FROM comanda_orders o JOIN comanda_items i ON i.order_id = o.id WHERE i.id = v_bebida) = 3, 'C3: bebida deveria estar no Pedido #3';

  SELECT prep_status INTO v_status FROM comanda_items WHERE id = v_bebida;
  ASSERT v_status = 'none', 'C3: bebida não deveria ter produção, veio ' || v_status;
  SELECT count(*) INTO v_n FROM comanda_item_stages WHERE comanda_item_id = v_bebida;
  ASSERT v_n = 0, 'C3: bebida não deveria criar etapas';

  SELECT prep_status INTO v_status FROM comanda_items WHERE id = v_outro;
  ASSERT v_status = 'waiting_production', 'C3: novo lançamento deveria começar do zero, veio ' || v_status;
  ASSERT (SELECT quantity FROM comanda_items WHERE id = v_outro) = 3, 'C3: quantidade deveria ser 3';

  -- entregar o completo de carne não pode afetar o de frango
  PERFORM deliver_item(v_completo);
  SELECT prep_status INTO v_status FROM comanda_items WHERE id = v_outro;
  ASSERT v_status = 'waiting_production', 'C3: finalizar um item afetou outro, veio ' || v_status;
  SELECT prep_status INTO v_status FROM comanda_items WHERE id = v_simples;
  ASSERT v_status = 'delivered', 'C3: item já entregue foi alterado, veio ' || v_status;

  -- alteração direta do status é bloqueada
  BEGIN
    UPDATE comanda_items SET prep_status = 'ready' WHERE id = v_outro;
    RAISE EXCEPTION 'C3: permitiu alterar status direto';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'C3:%' THEN RAISE; END IF;
  END;

  -- pedir a conta não mexe na produção
  UPDATE comandas SET status = 'awaiting_payment' WHERE id = v_comanda;
  SELECT prep_status INTO v_status FROM comanda_items WHERE id = v_outro;
  ASSERT v_status = 'waiting_production', 'C3: pedir a conta alterou a produção, veio ' || v_status;

  -- histórico registra usuário em cada ação
  SELECT count(*) INTO v_n FROM comanda_item_status_history WHERE comanda_id = v_comanda AND user_name IS NULL;
  ASSERT v_n = 0, 'Histórico sem usuário responsável';

  RAISE NOTICE 'OK: todos os cenários passaram';
END $$;

SELECT 'OK: cenários 1, 2 e 3 passaram' AS resultado;
ROLLBACK;

-- ===================== Cenários 4 e 5: comanda cancelada / item removido em preparo =====================
BEGIN;
SELECT set_config('request.jwt.claims',
  json_build_object('sub', (SELECT id FROM app_users WHERE role = 'admin' AND active ORDER BY created_at LIMIT 1),
                    'role', 'authenticated')::text, true);
DO $$
DECLARE c uuid; a uuid; b uuid; sa uuid; al uuid; n int;
BEGIN
  INSERT INTO comandas (table_id, customer_name) SELECT id, 'TESTE AUTOMÁTICO' FROM dining_tables WHERE active ORDER BY number LIMIT 1 RETURNING id INTO c;

  -- Cenário 5: item removido da comanda aberta
  INSERT INTO comanda_items (comanda_id, product_id, product_name, unit_price, quantity, total, variant_label)
    SELECT c, id, 'Espetinho Frango (Simples)', 22, 2, 44, 'Simples' FROM products WHERE name = 'Espetinho Frango' RETURNING id INTO a;
  INSERT INTO comanda_items (comanda_id, product_id, product_name, unit_price, quantity, total, variant_label)
    SELECT c, id, 'Espetinho Frango (Completo)', 30, 1, 30, 'Completo' FROM products WHERE name = 'Espetinho Frango' RETURNING id INTO b;
  PERFORM send_comanda_order(c);
  SELECT id INTO sa FROM comanda_item_stages WHERE comanda_item_id = a AND sector = 'grill';
  PERFORM set_stage_status(sa, 'grill', 'in_progress');
  DELETE FROM comanda_items WHERE id = a;   -- churrasqueira em preparo, cozinha aguardando
  DELETE FROM comanda_items WHERE id = b;   -- ainda aguardando
  SELECT count(*) INTO n FROM production_alerts WHERE comanda_id = c AND kind = 'item_removed';
  ASSERT n = 1, 'C5: só a etapa em preparo deveria gerar aviso, veio ' || n;
  SELECT id INTO al FROM production_alerts WHERE comanda_id = c AND kind = 'item_removed';
  ASSERT (SELECT sector = 'grill' AND quantity = 2 FROM production_alerts WHERE id = al), 'C5: dados do aviso';
  BEGIN
    PERFORM ack_production_alert(al, 'kitchen');
    RAISE EXCEPTION 'C5: outro setor confirmou o aviso';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'C5:%' THEN RAISE; END IF; END;
  PERFORM ack_production_alert(al, 'grill');
  ASSERT (SELECT ack_by_name IS NOT NULL FROM production_alerts WHERE id = al), 'C5: ciência sem usuário';

  -- Cenário 4: comanda cancelada com item pronto (não entregue)
  INSERT INTO comanda_items (comanda_id, product_id, product_name, unit_price, quantity, total, variant_label)
    SELECT c, id, 'Espetinho Frango (Completo)', 30, 1, 30, 'Completo' FROM products WHERE name = 'Espetinho Frango' RETURNING id INTO a;
  PERFORM send_comanda_order(c);
  SELECT id INTO sa FROM comanda_item_stages WHERE comanda_item_id = a;
  PERFORM set_stage_status(sa, 'grill', 'done');
  UPDATE comandas SET status = 'cancelled', cancel_reason = 'cliente desistiu' WHERE id = c;
  SELECT count(*) INTO n FROM production_alerts WHERE comanda_id = c AND kind = 'comanda_cancelled' AND reason = 'cliente desistiu';
  ASSERT n = 1, 'C4: cancelamento deveria gerar 1 aviso, veio ' || n;

  SELECT count(*) INTO n FROM comanda_events WHERE comanda_id = c AND description LIKE '%ciente da remoção%';
  ASSERT n = 1, 'C5: ciência deveria ir para o log da comanda';
END $$;
SELECT 'OK: cenários 4 e 5 passaram' AS resultado;
ROLLBACK;

-- ===================== Cenário 6: rascunho e envio =====================
BEGIN;
SELECT set_config('request.jwt.claims',
  json_build_object('sub', (SELECT id FROM app_users WHERE role = 'admin' AND active ORDER BY created_at LIMIT 1),
                    'role', 'authenticated')::text, true);
DO $$
DECLARE c uuid; a uuid; n int;
BEGIN
  INSERT INTO comandas (table_id, customer_name) SELECT id, 'TESTE AUTOMÁTICO' FROM dining_tables WHERE active ORDER BY number LIMIT 1 RETURNING id INTO c;
  INSERT INTO comanda_items (comanda_id, product_id, product_name, unit_price, quantity, total, variant_label)
    SELECT c, id, 'Espetinho Frango (Completo)', 30, 1, 30, 'Completo' FROM products WHERE name = 'Espetinho Frango' RETURNING id INTO a;

  -- rascunho pode ser removido sem gerar aviso na produção
  DELETE FROM comanda_items WHERE id = a;
  ASSERT (SELECT count(*) FROM production_alerts WHERE comanda_id = c) = 0, 'C6: remover rascunho não gera aviso';

  INSERT INTO comanda_items (comanda_id, product_id, product_name, unit_price, quantity, total, variant_label)
    SELECT c, id, 'Espetinho Frango (Completo)', 30, 1, 30, 'Completo' FROM products WHERE name = 'Espetinho Frango' RETURNING id INTO a;

  -- não pode pedir a conta com item não enviado
  BEGIN
    UPDATE comandas SET status = 'awaiting_payment' WHERE id = c;
    RAISE EXCEPTION 'C6: pediu a conta com rascunho';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'C6:%' THEN RAISE; END IF; END;

  -- envio sem rascunhos é recusado; com rascunho cria o Pedido #1
  PERFORM send_comanda_order(c);
  ASSERT (SELECT number FROM comanda_orders WHERE comanda_id = c) = 1, 'C6: primeiro envio deveria ser o Pedido #1';
  BEGIN
    PERFORM send_comanda_order(c);
    RAISE EXCEPTION 'C6: enviou pedido vazio';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'C6:%' THEN RAISE; END IF; END;
  SELECT count(*) INTO n FROM comanda_events WHERE comanda_id = c AND event_type = 'order_sent';
  ASSERT n = 1, 'C6: envio deveria ir para o log';
END $$;
SELECT 'OK: cenário 6 passou' AS resultado;
ROLLBACK;
