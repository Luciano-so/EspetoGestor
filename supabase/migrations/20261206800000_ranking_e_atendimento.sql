-- Ranking de itens e atendimento por pessoa, ambos por período (somente administradores).
BEGIN;

CREATE OR REPLACE FUNCTION report_ranking(p_from timestamptz, p_to timestamptz) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Somente administradores'; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('name', name, 'quantity', qty, 'total', total, 'comandas', comandas) ORDER BY qty DESC, total DESC)
    FROM (
      SELECT ci.product_name AS name,
             sum(greatest(ci.quantity - coalesce(ci.cancelled_quantity, 0), 0)) AS qty,
             sum(ci.total) AS total,
             count(DISTINCT ci.comanda_id) AS comandas
      FROM sales s JOIN comanda_items ci ON ci.comanda_id = s.comanda_id
      WHERE s.created_at >= p_from AND s.created_at <= p_to AND ci.prep_status <> 'cancelled'
      GROUP BY ci.product_name
    ) r), '[]'::jsonb);
END;
$$;
REVOKE EXECUTE ON FUNCTION report_ranking(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION report_ranking(timestamptz, timestamptz) TO authenticated;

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
      WHERE a.active
      GROUP BY a.id, a.name
    ) x), '[]'::jsonb);
END;
$$;
REVOKE EXECUTE ON FUNCTION report_staff(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION report_staff(timestamptz, timestamptz) TO authenticated;

COMMIT;
