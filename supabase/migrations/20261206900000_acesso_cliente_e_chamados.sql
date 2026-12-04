/*
  Acesso do cliente à própria conta (por código/QR) e chamados de atendimento.

  - comandas.access_code: gerado ao abrir a comanda, apagado ao encerrar/cancelar (o código deixa de valer)
  - service_requests: "Chamar garçom" e "Solicitar conta", com histórico completo (quem iniciou, concluiu ou cancelou)
  - O cliente (anon) só usa as funções public_account*, que exigem o código; não há leitura direta das tabelas
  - Funcionários usam service_request_start / _complete / _cancel
*/
BEGIN;

-- ============================== CÓDIGO DA COMANDA ==============================
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS access_code text;

CREATE OR REPLACE FUNCTION gen_access_code() RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  v text;
BEGIN
  LOOP
    -- 10 caracteres hexadecimais (40 bits) a partir de UUIDs aleatórios
    v := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5) || substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM comandas WHERE access_code = v);
  END LOOP;
  RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION comandas_access_code_trg() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IN ('closed', 'cancelled') THEN
    NEW.access_code := NULL;
  ELSIF NEW.access_code IS NULL THEN
    NEW.access_code := gen_access_code();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS comandas_access_code ON comandas;
CREATE TRIGGER comandas_access_code BEFORE INSERT OR UPDATE OF status ON comandas
  FOR EACH ROW EXECUTE FUNCTION comandas_access_code_trg();

UPDATE comandas SET access_code = gen_access_code() WHERE access_code IS NULL AND status IN ('open', 'awaiting_payment');
CREATE UNIQUE INDEX IF NOT EXISTS comandas_access_code_idx ON comandas (access_code) WHERE access_code IS NOT NULL;

-- ============================== CHAMADOS ==============================
CREATE TABLE IF NOT EXISTS service_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comanda_id uuid NOT NULL REFERENCES comandas(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('waiter', 'bill')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'done', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  started_by uuid,
  started_by_name text,
  done_at timestamptz,
  done_by uuid,
  done_by_name text,
  cancelled_at timestamptz,
  cancelled_by_role text CHECK (cancelled_by_role IN ('customer', 'staff', 'system')),
  cancelled_by uuid,
  cancelled_by_name text
);
-- Um chamado ativo por tipo e comanda (evita duplicidade)
CREATE UNIQUE INDEX IF NOT EXISTS service_requests_active_idx ON service_requests (comanda_id, kind) WHERE status IN ('pending', 'in_progress');
CREATE INDEX IF NOT EXISTS service_requests_status_idx ON service_requests (status, created_at);

ALTER TABLE service_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_requests_select ON service_requests;
CREATE POLICY service_requests_select ON service_requests FOR SELECT TO authenticated USING (true);
GRANT SELECT ON service_requests TO authenticated;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE service_requests;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL; END $$;

-- Ao encerrar a comanda, chamados em aberto são finalizados (conta paga) ou cancelados (comanda cancelada)
CREATE OR REPLACE FUNCTION comandas_close_requests_trg() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'closed' AND OLD.status IS DISTINCT FROM 'closed' THEN
    UPDATE service_requests SET status = 'done', done_at = now(), done_by = auth.uid(),
      done_by_name = (SELECT name FROM app_users WHERE id = auth.uid())
    WHERE comanda_id = NEW.id AND status IN ('pending', 'in_progress');
  ELSIF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    UPDATE service_requests SET status = 'cancelled', cancelled_at = now(), cancelled_by_role = 'system'
    WHERE comanda_id = NEW.id AND status IN ('pending', 'in_progress');
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS comandas_close_requests ON comandas;
CREATE TRIGGER comandas_close_requests AFTER UPDATE OF status ON comandas
  FOR EACH ROW EXECUTE FUNCTION comandas_close_requests_trg();

-- ============================== CLIENTE (anon) ==============================
-- Normaliza o código digitado (ignora traço e espaços) e devolve a comanda ainda em uso
CREATE OR REPLACE FUNCTION _comanda_by_code(p_code text) RETURNS comandas
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_c comandas;
BEGIN
  IF length(v_code) <> 10 THEN RETURN NULL; END IF;
  SELECT * INTO v_c FROM comandas WHERE access_code = v_code AND status IN ('open', 'awaiting_payment');
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN v_c;
END;
$$;
REVOKE EXECUTE ON FUNCTION _comanda_by_code(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public_account(p_code text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_c comandas;
  v_number int;
BEGIN
  v_c := _comanda_by_code(p_code);
  IF v_c.id IS NULL THEN RETURN NULL; END IF;
  SELECT number INTO v_number FROM dining_tables WHERE id = v_c.table_id;
  RETURN jsonb_build_object(
    'comanda', jsonb_build_object(
      'label', coalesce(v_c.label, 'Mesa ' || v_number::text),
      'table_number', v_number,
      'status', v_c.status,
      'opened_at', v_c.opened_at,
      'service_fee_enabled', v_c.service_fee_enabled,
      'service_fee_percent', v_c.service_fee_percent,
      'delivery_fee', v_c.delivery_fee,
      'discount_amount', v_c.discount_amount
    ),
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.product_name, 'quantity', i.quantity, 'unit_price', i.unit_price, 'total', i.total,
        'option', i.option_label, 'notes', i.notes, 'description', i.item_description, 'sides', i.sides,
        'takeaway', i.takeaway, 'courtesy', i.is_courtesy, 'status', i.prep_status
      ) ORDER BY i.created_at)
      FROM comanda_items i WHERE i.comanda_id = v_c.id AND i.prep_status NOT IN ('draft', 'cancelled')), '[]'::jsonb),
    'requests', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', r.id, 'kind', r.kind, 'status', r.status, 'created_at', r.created_at, 'started_at', r.started_at,
        'done_at', r.done_at, 'cancelled_at', r.cancelled_at, 'cancelled_by_role', r.cancelled_by_role
      ) ORDER BY r.created_at DESC)
      FROM (SELECT * FROM service_requests WHERE comanda_id = v_c.id ORDER BY created_at DESC LIMIT 8) r), '[]'::jsonb)
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION public_account(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_account(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public_account_request(p_code text, p_kind text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_c comandas;
  v_id uuid;
BEGIN
  IF p_kind NOT IN ('waiter', 'bill') THEN RAISE EXCEPTION 'Tipo de solicitação inválido'; END IF;
  v_c := _comanda_by_code(p_code);
  IF v_c.id IS NULL THEN RAISE EXCEPTION 'Código inválido ou conta encerrada'; END IF;
  INSERT INTO service_requests (comanda_id, kind) VALUES (v_c.id, p_kind)
  ON CONFLICT (comanda_id, kind) WHERE status IN ('pending', 'in_progress') DO NOTHING
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('created', v_id IS NOT NULL);
END;
$$;
REVOKE EXECUTE ON FUNCTION public_account_request(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_account_request(text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public_account_cancel_request(p_code text, p_request_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_c comandas;
  v_status text;
BEGIN
  v_c := _comanda_by_code(p_code);
  IF v_c.id IS NULL THEN RAISE EXCEPTION 'Código inválido ou conta encerrada'; END IF;
  UPDATE service_requests SET status = 'cancelled', cancelled_at = now(), cancelled_by_role = 'customer'
  WHERE id = p_request_id AND comanda_id = v_c.id AND status = 'pending';
  IF NOT FOUND THEN
    SELECT status INTO v_status FROM service_requests WHERE id = p_request_id AND comanda_id = v_c.id;
    IF v_status = 'in_progress' THEN RAISE EXCEPTION 'O atendimento já começou. Peça o cancelamento ao garçom.'; END IF;
    RAISE EXCEPTION 'Esta solicitação não está mais pendente';
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public_account_cancel_request(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_account_cancel_request(text, uuid) TO anon, authenticated;

-- ============================== FUNCIONÁRIOS ==============================
CREATE OR REPLACE FUNCTION service_request_start(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_users WHERE id = auth.uid() AND active) THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  UPDATE service_requests SET status = 'in_progress', started_at = now(), started_by = auth.uid(),
    started_by_name = (SELECT name FROM app_users WHERE id = auth.uid())
  WHERE id = p_id AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Este chamado não está mais pendente'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION service_request_complete(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_users WHERE id = auth.uid() AND active) THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  UPDATE service_requests SET status = 'done', done_at = now(), done_by = auth.uid(),
    done_by_name = (SELECT name FROM app_users WHERE id = auth.uid())
  WHERE id = p_id AND status = 'in_progress';
  IF NOT FOUND THEN RAISE EXCEPTION 'Inicie o atendimento antes de concluir'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION service_request_cancel(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_users WHERE id = auth.uid() AND active) THEN RAISE EXCEPTION 'Usuário sem permissão'; END IF;
  UPDATE service_requests SET status = 'cancelled', cancelled_at = now(), cancelled_by_role = 'staff', cancelled_by = auth.uid(),
    cancelled_by_name = (SELECT name FROM app_users WHERE id = auth.uid())
  WHERE id = p_id AND status IN ('pending', 'in_progress');
  IF NOT FOUND THEN RAISE EXCEPTION 'Este chamado já foi encerrado'; END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION service_request_start(uuid), service_request_complete(uuid), service_request_cancel(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION service_request_start(uuid), service_request_complete(uuid), service_request_cancel(uuid) TO authenticated;

COMMIT;
