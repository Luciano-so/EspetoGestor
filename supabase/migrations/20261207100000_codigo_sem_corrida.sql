-- Duas mesas abertas no mesmo instante não podem sortear o mesmo código: a geração passa a ser serializada.
CREATE OR REPLACE FUNCTION gen_access_code() RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  v text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('comandas_access_code'));
  LOOP
    v := lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint % 1000000)::text, 6, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM comandas WHERE access_code = v);
  END LOOP;
  RETURN v;
END;
$$;
