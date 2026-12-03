/*
# Log de comandas

Registra automaticamente (por gatilhos no banco) tudo o que acontece em cada comanda:
abertura, itens lançados/alterados/removidos, observações, pedido de conta,
reabertura, pagamento, fechamento e cancelamento — com quem fez e quando.
Ninguém grava ou apaga eventos direto pelo app: só os gatilhos escrevem.
*/

CREATE TABLE IF NOT EXISTS comanda_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comanda_id uuid NOT NULL REFERENCES comandas(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  description text NOT NULL,
  data jsonb,
  user_id uuid,
  user_name text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS comanda_events_comanda_idx ON comanda_events (comanda_id, created_at);

ALTER TABLE comanda_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ce_select" ON comanda_events;
CREATE POLICY "ce_select" ON comanda_events FOR SELECT
TO authenticated USING (true);

CREATE OR REPLACE FUNCTION log_comanda_event(
  p_comanda_id uuid, p_type text, p_description text, p_data jsonb DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT name INTO v_name FROM app_users WHERE id = v_uid;
  END IF;
  INSERT INTO comanda_events (comanda_id, event_type, description, data, user_id, user_name, created_at)
  VALUES (p_comanda_id, p_type, p_description, p_data, v_uid, v_name, clock_timestamp());
END;
$$;

REVOKE EXECUTE ON FUNCTION log_comanda_event(uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- Formata quantidade sem casas decimais desnecessárias (2.000 -> 2, 1.500 -> 1,5)
CREATE OR REPLACE FUNCTION fmt_qty(q numeric) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT replace(trim(trailing '.' FROM trim(trailing '0' FROM q::text)), '.', ',')
$$;

-- ---------- comandas ----------
CREATE OR REPLACE FUNCTION trg_comanda_events() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_table int;
BEGIN
  SELECT number INTO v_table FROM dining_tables WHERE id = NEW.table_id;

  IF TG_OP = 'INSERT' THEN
    PERFORM log_comanda_event(NEW.id, 'opened',
      'Comanda aberta na Mesa ' || coalesce(v_table::text, '?')
        || coalesce(' para ' || nullif(NEW.customer_name, ''), ''),
      jsonb_build_object('table', v_table, 'customer_name', NEW.customer_name, 'notes', NEW.notes));
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'awaiting_payment' THEN
      PERFORM log_comanda_event(NEW.id, 'awaiting_payment', 'Conta pedida (aguardando pagamento)');
    ELSIF NEW.status = 'open' THEN
      PERFORM log_comanda_event(NEW.id, 'reopened', 'Comanda reaberta');
    ELSIF NEW.status = 'closed' THEN
      PERFORM log_comanda_event(NEW.id, 'closed', 'Comanda fechada');
    ELSIF NEW.status = 'cancelled' THEN
      PERFORM log_comanda_event(NEW.id, 'cancelled',
        'Comanda cancelada' || coalesce(': ' || nullif(NEW.cancel_reason, ''), ''),
        jsonb_build_object('reason', NEW.cancel_reason));
    END IF;
  END IF;

  IF NEW.notes IS DISTINCT FROM OLD.notes THEN
    PERFORM log_comanda_event(NEW.id, 'notes',
      CASE WHEN coalesce(NEW.notes, '') = '' THEN 'Observação da comanda removida'
           ELSE 'Observação da comanda: ' || NEW.notes END,
      jsonb_build_object('old', OLD.notes, 'new', NEW.notes));
  END IF;

  IF NEW.customer_name IS DISTINCT FROM OLD.customer_name THEN
    PERFORM log_comanda_event(NEW.id, 'customer',
      'Cliente: ' || coalesce(nullif(NEW.customer_name, ''), '(sem nome)'),
      jsonb_build_object('old', OLD.customer_name, 'new', NEW.customer_name));
  END IF;

  IF NEW.table_id IS DISTINCT FROM OLD.table_id THEN
    PERFORM log_comanda_event(NEW.id, 'table_changed',
      'Comanda movida para a Mesa ' || coalesce(v_table::text, '?'));
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS comanda_events_trg ON comandas;
CREATE TRIGGER comanda_events_trg AFTER INSERT OR UPDATE ON comandas
FOR EACH ROW EXECUTE FUNCTION trg_comanda_events();

-- ---------- itens ----------
CREATE OR REPLACE FUNCTION trg_comanda_item_events() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_label text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_label := fmt_qty(OLD.quantity) || '× ' || OLD.product_name
      || coalesce(' — ' || nullif(OLD.option_label, ''), '');
    PERFORM log_comanda_event(OLD.comanda_id, 'item_removed', 'Item removido: ' || v_label,
      jsonb_build_object('product_id', OLD.product_id, 'product_name', OLD.product_name,
        'quantity', OLD.quantity, 'unit_price', OLD.unit_price, 'total', OLD.total,
        'option', OLD.option_label, 'notes', OLD.notes));
    RETURN OLD;
  END IF;

  v_label := fmt_qty(NEW.quantity) || '× ' || NEW.product_name
    || coalesce(' — ' || nullif(NEW.option_label, ''), '');

  IF TG_OP = 'INSERT' THEN
    PERFORM log_comanda_event(NEW.comanda_id, 'item_added',
      'Item lançado: ' || v_label || ' (R$ ' || replace(NEW.total::text, '.', ',') || ')'
        || coalesce(' — obs.: ' || nullif(NEW.notes, ''), ''),
      jsonb_build_object('product_id', NEW.product_id, 'product_name', NEW.product_name,
        'quantity', NEW.quantity, 'unit_price', NEW.unit_price, 'total', NEW.total,
        'option', NEW.option_label, 'notes', NEW.notes));
    RETURN NEW;
  END IF;

  -- UPDATE
  IF NEW.quantity IS DISTINCT FROM OLD.quantity OR NEW.total IS DISTINCT FROM OLD.total THEN
    PERFORM log_comanda_event(NEW.comanda_id, 'item_changed',
      'Quantidade alterada: ' || NEW.product_name || ' de ' || fmt_qty(OLD.quantity) || ' para ' || fmt_qty(NEW.quantity),
      jsonb_build_object('old_quantity', OLD.quantity, 'new_quantity', NEW.quantity,
        'old_total', OLD.total, 'new_total', NEW.total));
  END IF;
  IF NEW.option_label IS DISTINCT FROM OLD.option_label THEN
    PERFORM log_comanda_event(NEW.comanda_id, 'item_changed',
      'Opção alterada: ' || NEW.product_name || ' — ' || coalesce(OLD.option_label, '(nenhuma)')
        || ' → ' || coalesce(NEW.option_label, '(nenhuma)'));
  END IF;
  IF NEW.notes IS DISTINCT FROM OLD.notes THEN
    PERFORM log_comanda_event(NEW.comanda_id, 'item_changed',
      CASE WHEN coalesce(NEW.notes, '') = '' THEN 'Observação removida: ' || NEW.product_name
           ELSE 'Observação em ' || NEW.product_name || ': ' || NEW.notes END);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS comanda_item_events_trg ON comanda_items;
CREATE TRIGGER comanda_item_events_trg AFTER INSERT OR UPDATE OR DELETE ON comanda_items
FOR EACH ROW EXECUTE FUNCTION trg_comanda_item_events();

-- ---------- pagamento ----------
CREATE OR REPLACE FUNCTION trg_sale_events() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_desc text;
BEGIN
  IF NEW.comanda_id IS NULL THEN RETURN NEW; END IF;
  SELECT string_agg(
    CASE p->>'method'
      WHEN 'cash' THEN 'Dinheiro' WHEN 'pix' THEN 'PIX'
      WHEN 'card_debit' THEN 'Débito' WHEN 'card_credit' THEN 'Crédito'
      ELSE p->>'method' END
    || ' R$ ' || replace(to_char((p->>'amount')::numeric, 'FM999999990.00'), '.', ','), ' + ')
  INTO v_desc
  FROM jsonb_array_elements(NEW.payments) p;

  PERFORM log_comanda_event(NEW.comanda_id, 'payment',
    'Pagamento de R$ ' || replace(to_char(NEW.total, 'FM999999990.00'), '.', ',')
      || coalesce(' (' || v_desc || ')', ''),
    jsonb_build_object('total', NEW.total, 'payments', NEW.payments));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sale_events_trg ON sales;
CREATE TRIGGER sale_events_trg AFTER INSERT ON sales
FOR EACH ROW EXECUTE FUNCTION trg_sale_events();

-- ---------- histórico anterior (melhor esforço, a partir dos dados existentes) ----------
INSERT INTO comanda_events (comanda_id, event_type, description, data, user_id, user_name, created_at)
SELECT c.id, 'opened',
  'Comanda aberta na Mesa ' || coalesce(t.number::text, '?') || coalesce(' para ' || nullif(c.customer_name, ''), ''),
  jsonb_build_object('table', t.number, 'customer_name', c.customer_name, 'backfill', true),
  c.opened_by, u.name, c.opened_at
FROM comandas c
LEFT JOIN dining_tables t ON t.id = c.table_id
LEFT JOIN app_users u ON u.id = c.opened_by
WHERE NOT EXISTS (SELECT 1 FROM comanda_events e WHERE e.comanda_id = c.id);

INSERT INTO comanda_events (comanda_id, event_type, description, data, created_at)
SELECT i.comanda_id, 'item_added',
  'Item lançado: ' || fmt_qty(i.quantity) || '× ' || i.product_name
    || coalesce(' — ' || nullif(i.option_label, ''), '')
    || ' (R$ ' || replace(i.total::text, '.', ',') || ')',
  jsonb_build_object('product_name', i.product_name, 'quantity', i.quantity, 'total', i.total, 'backfill', true),
  i.created_at
FROM comanda_items i
WHERE NOT EXISTS (SELECT 1 FROM comanda_events e WHERE e.comanda_id = i.comanda_id AND e.event_type = 'item_added');

INSERT INTO comanda_events (comanda_id, event_type, description, data, user_id, user_name, created_at)
SELECT c.id, CASE c.status WHEN 'closed' THEN 'closed' ELSE 'cancelled' END,
  CASE c.status WHEN 'closed' THEN 'Comanda fechada'
       ELSE 'Comanda cancelada' || coalesce(': ' || nullif(c.cancel_reason, ''), '') END,
  jsonb_build_object('backfill', true),
  c.closed_by, u.name, coalesce(c.closed_at, c.opened_at)
FROM comandas c
LEFT JOIN app_users u ON u.id = c.closed_by
WHERE c.status IN ('closed', 'cancelled')
  AND NOT EXISTS (SELECT 1 FROM comanda_events e WHERE e.comanda_id = c.id AND e.event_type IN ('closed', 'cancelled'));
