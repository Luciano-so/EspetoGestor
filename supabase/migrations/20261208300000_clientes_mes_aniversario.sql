-- Mês do aniversário calculado pelo banco: permite filtrar "aniversariantes do mês" na listagem paginada
ALTER TABLE customers ADD COLUMN IF NOT EXISTS birthday_month smallint GENERATED ALWAYS AS (extract(month FROM birthday)::smallint) STORED;
CREATE INDEX IF NOT EXISTS customers_birthday_month_idx ON customers (birthday_month) WHERE active;
CREATE INDEX IF NOT EXISTS customers_active_name_idx ON customers (name) WHERE active;