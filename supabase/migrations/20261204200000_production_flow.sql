/*
# Fluxo de produção: churrasqueira + cozinha + entrega

Substitui a "esteira por setor" (20261204100000) por etapas de produção ligadas ao item:

1. Configuração explícita do fluxo
   - products.prep_flow: 'none' (sem produção: só identificação, ex.: buffet),
     'kitchen' (só cozinha), 'grill' (só churrasqueira), 'grill_kitchen' (churrasqueira + cozinha)
   - product_variants.prep_flow: opcional; quando preenchido, vale para aquela variação
     (ex.: Espetinho -> 'grill'; variação Simples -> 'grill_kitchen').
   - products.prep_sector continua como identificação (Cozinha / Buffet / Outros).

2. comanda_items continua sendo o único registro principal do item.
   - prep_flow: fluxo copiado no lançamento (não muda se o cadastro mudar depois)
   - prep_status: status central do item, calculado a partir das etapas:
       none                -> sem produção
       waiting_production  -> Aguardando produção
       in_production       -> Em produção
       waiting_kitchen     -> Aguardando complementos (churrasqueira pronta, cozinha não)
       waiting_grill       -> Aguardando churrasqueira (cozinha pronta, churrasqueira não)
       ready               -> Aguardando entrega (todas as etapas concluídas)
       delivered           -> Entregue

3. comanda_item_stages: uma linha por etapa (grill / kitchen) do item, com início, conclusão e usuário.

4. Funções:
   - set_stage_status(stage, setor, status): cada painel só altera a etapa do próprio setor.
   - deliver_item(item): só entrega o que está 'ready'.
   - recompute_item_prep_status(item): lógica central de liberação.
   Alterações diretas nos campos de produção continuam bloqueadas.
*/

-- ======================= configuração do fluxo =======================
ALTER TABLE products ADD COLUMN IF NOT EXISTS prep_flow text;
UPDATE products SET prep_flow = CASE
    WHEN prep_flow IS NOT NULL THEN prep_flow
    WHEN name ILIKE 'espetinho%' THEN 'grill'
    WHEN prep_sector = 'kitchen' THEN 'kitchen'
    ELSE 'none' END
WHERE prep_flow IS NULL;
ALTER TABLE products ALTER COLUMN prep_flow SET DEFAULT 'none';
ALTER TABLE products ALTER COLUMN prep_flow SET NOT NULL;
DO $$ BEGIN
  ALTER TABLE products ADD CONSTRAINT products_prep_flow_check
    CHECK (prep_flow IN ('none', 'kitchen', 'grill', 'grill_kitchen'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS prep_flow text;
DO $$ BEGIN
  ALTER TABLE product_variants ADD CONSTRAINT product_variants_prep_flow_check
    CHECK (prep_flow IS NULL OR prep_flow IN ('none', 'kitchen', 'grill', 'grill_kitchen'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Espetinho Simples leva complementos da cozinha
UPDATE product_variants v SET prep_flow = 'grill_kitchen'
FROM products p
WHERE p.id = v.product_id AND p.name ILIKE 'espetinho%' AND v.name = 'Simples' AND v.prep_flow IS NULL;

-- ======================= item da comanda =======================
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS prep_flow text;
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS delivered_by uuid;
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS delivered_by_name text;

-- Troca os status antigos pelos novos (sem perder dados)
ALTER TABLE comanda_items DROP CONSTRAINT IF EXISTS comanda_items_prep_status_check;
DROP TRIGGER IF EXISTS comanda_item_prep_guard_trg ON comanda_items;
UPDATE comanda_items SET prep_status = CASE prep_status
    WHEN 'pending' THEN 'waiting_production'
    WHEN 'preparing' THEN 'in_production'
    ELSE prep_status END
WHERE prep_status IN ('pending', 'preparing');
-- Itens entregues/antigos não têm etapas: marca o fluxo como 'none'
UPDATE comanda_items SET prep_flow = 'none' WHERE prep_flow IS NULL AND prep_status = 'delivered';
UPDATE comanda_items SET prep_flow = coalesce(prep_flow, 'none');
-- Itens ainda em produção do modelo anterior (sem etapas) viram "Aguardando entrega" se já estavam prontos,
-- ou entregues por segurança se não houver como saber as etapas.
UPDATE comanda_items SET prep_status = 'delivered', delivered_at = coalesce(delivered_at, now())
WHERE prep_status IN ('waiting_production', 'in_production') AND prep_flow = 'none';

ALTER TABLE comanda_items ALTER COLUMN prep_flow SET DEFAULT 'none';
ALTER TABLE comanda_items ALTER COLUMN prep_flow SET NOT NULL;
ALTER TABLE comanda_items ALTER COLUMN prep_status SET DEFAULT 'none';
DO $$ BEGIN
  ALTER TABLE comanda_items ADD CONSTRAINT comanda_items_prep_flow_check
    CHECK (prep_flow IN ('none', 'kitchen', 'grill', 'grill_kitchen'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE comanda_items ADD CONSTRAINT comanda_items_prep_status_check
  CHECK (prep_status IN ('none', 'waiting_production', 'in_production', 'waiting_kitchen', 'waiting_grill', 'ready', 'delivered'));

DROP INDEX IF EXISTS comanda_items_prep_queue_idx;
CREATE INDEX IF NOT EXISTS comanda_items_ready_idx ON comanda_items (prep_status, ready_at)
  WHERE prep_status = 'ready';

-- ======================= etapas =======================
CREATE TABLE IF NOT EXISTS comanda_item_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comanda_item_id uuid NOT NULL REFERENCES comanda_items(id) ON DELETE CASCADE,
  comanda_id uuid NOT NULL REFERENCES comandas(id) ON DELETE CASCADE,
  sector text NOT NULL CHECK (sector IN ('grill', 'kitchen')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'done')),
  started_at timestamptz,
  started_by uuid,
  started_by_name text,
  finished_at timestamptz,
  finished_by uuid,
  finished_by_name text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (comanda_item_id, sector)
);
CREATE INDEX IF NOT EXISTS comanda_item_stages_queue_idx ON comanda_item_stages (sector, status, created_at);
CREATE INDEX IF NOT EXISTS comanda_item_stages_comanda_idx ON comanda_item_stages (comanda_id);

ALTER TABLE comanda_item_stages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "cis_select" ON comanda_item_stages;
CREATE POLICY "cis_select" ON comanda_item_stages FOR SELECT TO authenticated USING (true);
-- Sem políticas de escrita: etapas só mudam pelas funções abaixo.

ALTER TABLE comanda_item_status_history ADD COLUMN IF NOT EXISTS stage text;

-- ======================= lançamento =======================
CREATE OR REPLACE FUNCTION trg_comanda_item_prep_defaults() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_flow text;
BEGIN
  SELECT p.prep_sector, coalesce(v.prep_flow, p.prep_flow)
    INTO NEW.prep_sector, v_flow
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

-- Cria as etapas do item logo após o lançamento
CREATE OR REPLACE FUNCTION trg_comanda_item_prep_initial_history() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_name text;
BEGIN
  SELECT name INTO v_name FROM app_users WHERE id = auth.uid();

  IF NEW.prep_flow IN ('grill', 'grill_kitchen') THEN
    INSERT INTO comanda_item_stages (comanda_item_id, comanda_id, sector) VALUES (NEW.id, NEW.comanda_id, 'grill');
  END IF;
  IF NEW.prep_flow IN ('kitchen', 'grill_kitchen') THEN
    INSERT INTO comanda_item_stages (comanda_item_id, comanda_id, sector) VALUES (NEW.id, NEW.comanda_id, 'kitchen');
  END IF;

  IF NEW.prep_flow <> 'none' THEN
    INSERT INTO comanda_item_status_history (comanda_item_id, comanda_id, prep_sector, stage, from_status, to_status, user_id, user_name)
    VALUES (NEW.id, NEW.comanda_id, NEW.prep_sector, NULL, NULL, NEW.prep_status, auth.uid(), v_name);
  END IF;
  RETURN NEW;
END;
$$;

-- ======================= proteção =======================
CREATE OR REPLACE FUNCTION trg_comanda_item_prep_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('app.prep_status_rpc', true), '') <> '1' AND (
       NEW.prep_status IS DISTINCT FROM OLD.prep_status
    OR NEW.prep_flow IS DISTINCT FROM OLD.prep_flow
    OR NEW.prep_sector IS DISTINCT FROM OLD.prep_sector
    OR NEW.preparing_at IS DISTINCT FROM OLD.preparing_at
    OR NEW.ready_at IS DISTINCT FROM OLD.ready_at
    OR NEW.delivered_at IS DISTINCT FROM OLD.delivered_at
    OR NEW.delivered_by IS DISTINCT FROM OLD.delivered_by
    OR NEW.prep_updated_at IS DISTINCT FROM OLD.prep_updated_at) THEN
    RAISE EXCEPTION 'O status de produção só pode ser alterado pelos painéis';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS comanda_item_prep_guard_trg ON comanda_items;
CREATE TRIGGER comanda_item_prep_guard_trg BEFORE UPDATE ON comanda_items
FOR EACH ROW EXECUTE FUNCTION trg_comanda_item_prep_guard();

-- ======================= lógica central de liberação =======================
CREATE OR REPLACE FUNCTION recompute_item_prep_status(p_item_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_item comanda_items;
  v_total int;
  v_done int;
  v_started int;
  v_grill text;
  v_kitchen text;
  v_new text;
  v_name text;
BEGIN
  SELECT * INTO v_item FROM comanda_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND OR v_item.prep_status IN ('none', 'delivered') THEN
    RETURN v_item.prep_status;
  END IF;

  SELECT count(*), count(*) FILTER (WHERE status = 'done'), count(*) FILTER (WHERE status <> 'pending'),
         max(status) FILTER (WHERE sector = 'grill'), max(status) FILTER (WHERE sector = 'kitchen')
    INTO v_total, v_done, v_started, v_grill, v_kitchen
  FROM comanda_item_stages WHERE comanda_item_id = p_item_id;

  IF v_total = 0 THEN
    RETURN v_item.prep_status;
  ELSIF v_done = v_total THEN
    v_new := 'ready';
  ELSIF v_grill = 'done' AND v_kitchen IS NOT NULL THEN
    v_new := 'waiting_kitchen';
  ELSIF v_kitchen = 'done' AND v_grill IS NOT NULL THEN
    v_new := 'waiting_grill';
  ELSIF v_started > 0 THEN
    v_new := 'in_production';
  ELSE
    v_new := 'waiting_production';
  END IF;

  IF v_new IS DISTINCT FROM v_item.prep_status THEN
    PERFORM set_config('app.prep_status_rpc', '1', true);
    UPDATE comanda_items SET
      prep_status = v_new,
      preparing_at = CASE WHEN v_new = 'waiting_production' THEN NULL ELSE coalesce(preparing_at, clock_timestamp()) END,
      ready_at = CASE WHEN v_new = 'ready' THEN clock_timestamp() ELSE NULL END,
      prep_updated_at = clock_timestamp()
    WHERE id = p_item_id;
    PERFORM set_config('app.prep_status_rpc', '', true);

    SELECT name INTO v_name FROM app_users WHERE id = auth.uid();
    INSERT INTO comanda_item_status_history (comanda_item_id, comanda_id, prep_sector, stage, from_status, to_status, user_id, user_name)
    VALUES (p_item_id, v_item.comanda_id, v_item.prep_sector, NULL, v_item.prep_status, v_new, auth.uid(), v_name);

    IF v_new = 'ready' THEN
      PERFORM log_comanda_event(v_item.comanda_id, 'prep_status',
        'Liberado para entrega: ' || fmt_qty(v_item.quantity) || '× ' || v_item.product_name,
        jsonb_build_object('item_id', p_item_id, 'status', v_new));
    END IF;
  END IF;
  RETURN v_new;
END;
$$;
REVOKE EXECUTE ON FUNCTION recompute_item_prep_status(uuid) FROM PUBLIC, anon, authenticated;

-- ======================= ação dos painéis =======================
CREATE OR REPLACE FUNCTION set_stage_status(p_stage_id uuid, p_sector text, p_status text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_stage comanda_item_stages;
  v_item comanda_items;
  v_comanda_status text;
  v_sector_label text;
  v_status_label text;
BEGIN
  SELECT name INTO v_name FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  IF p_status NOT IN ('pending', 'in_progress', 'done') THEN RAISE EXCEPTION 'Status inválido: %', p_status; END IF;

  SELECT * INTO v_stage FROM comanda_item_stages WHERE id = p_stage_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Etapa não encontrada (o item pode ter sido removido da comanda)'; END IF;
  -- Cada painel só altera a etapa do próprio setor
  IF v_stage.sector <> p_sector THEN
    RAISE EXCEPTION 'Esta etapa pertence a outro setor e não pode ser alterada aqui';
  END IF;
  IF v_stage.status = p_status THEN RETURN p_status; END IF;  -- clique repetido

  SELECT * INTO v_item FROM comanda_items WHERE id = v_stage.comanda_item_id;
  IF v_item.prep_status = 'delivered' THEN RAISE EXCEPTION 'Este item já foi entregue'; END IF;
  SELECT status INTO v_comanda_status FROM comandas WHERE id = v_stage.comanda_id;
  IF v_comanda_status = 'cancelled' THEN RAISE EXCEPTION 'A comanda deste pedido foi cancelada'; END IF;

  UPDATE comanda_item_stages SET
    status = p_status,
    started_at = CASE WHEN p_status = 'pending' THEN NULL ELSE coalesce(started_at, clock_timestamp()) END,
    started_by = CASE WHEN p_status = 'pending' THEN NULL ELSE coalesce(started_by, v_uid) END,
    started_by_name = CASE WHEN p_status = 'pending' THEN NULL ELSE coalesce(started_by_name, v_name) END,
    finished_at = CASE WHEN p_status = 'done' THEN clock_timestamp() ELSE NULL END,
    finished_by = CASE WHEN p_status = 'done' THEN v_uid ELSE NULL END,
    finished_by_name = CASE WHEN p_status = 'done' THEN v_name ELSE NULL END
  WHERE id = p_stage_id;

  INSERT INTO comanda_item_status_history (comanda_item_id, comanda_id, prep_sector, stage, from_status, to_status, user_id, user_name)
  VALUES (v_item.id, v_item.comanda_id, v_item.prep_sector, v_stage.sector, v_stage.status, p_status, v_uid, v_name);

  v_sector_label := CASE v_stage.sector WHEN 'grill' THEN 'Churrasqueira' ELSE 'Cozinha' END;
  v_status_label := CASE p_status WHEN 'in_progress' THEN 'em preparo' WHEN 'done' THEN 'concluída' ELSE 'voltou para aguardando' END;
  PERFORM log_comanda_event(v_item.comanda_id, 'prep_status',
    v_sector_label || ' ' || v_status_label || ': ' || fmt_qty(v_item.quantity) || '× ' || v_item.product_name,
    jsonb_build_object('item_id', v_item.id, 'stage', v_stage.sector, 'status', p_status));

  RETURN recompute_item_prep_status(v_item.id);
END;
$$;
REVOKE EXECUTE ON FUNCTION set_stage_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_stage_status(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION deliver_item(p_item_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_item comanda_items;
BEGIN
  SELECT name INTO v_name FROM app_users WHERE id = v_uid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;

  SELECT * INTO v_item FROM comanda_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  IF v_item.prep_status = 'delivered' THEN RETURN 'delivered'; END IF;
  IF v_item.prep_status <> 'ready' THEN
    RAISE EXCEPTION 'O item ainda tem etapa de produção pendente e não pode ser entregue';
  END IF;

  PERFORM set_config('app.prep_status_rpc', '1', true);
  UPDATE comanda_items SET prep_status = 'delivered', delivered_at = clock_timestamp(),
    delivered_by = v_uid, delivered_by_name = v_name, prep_updated_at = clock_timestamp()
  WHERE id = p_item_id;
  PERFORM set_config('app.prep_status_rpc', '', true);

  INSERT INTO comanda_item_status_history (comanda_item_id, comanda_id, prep_sector, stage, from_status, to_status, user_id, user_name)
  VALUES (p_item_id, v_item.comanda_id, v_item.prep_sector, NULL, 'ready', 'delivered', v_uid, v_name);
  PERFORM log_comanda_event(v_item.comanda_id, 'prep_status',
    'Entregue: ' || fmt_qty(v_item.quantity) || '× ' || v_item.product_name,
    jsonb_build_object('item_id', p_item_id, 'status', 'delivered'));
  RETURN 'delivered';
END;
$$;
REVOKE EXECUTE ON FUNCTION deliver_item(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION deliver_item(uuid) TO authenticated;

-- A função da versão anterior (esteira única por item) deixa de existir
DROP FUNCTION IF EXISTS set_prep_status(uuid, text);

-- ======================= tempo real =======================
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE comanda_item_stages;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;
