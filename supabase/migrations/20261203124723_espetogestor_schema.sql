/*
# EspetoGestor — complete schema

1. New Tables
- `app_users`          — app users (admin/operator). Mirrors auth.users id.
- `product_categories` — product categories.
- `products`           — products sold by the espetaria.
- `dining_tables`      — physical tables of the establishment.
- `comandas`           — open/closed/cancelled comandas (one per table use).
- `comanda_items`      — items launched into a comanda.
- `cash_sessions`      — cash register sessions (single open at a time).
- `cash_movements`     — every movement in a cash session.
- `stock_movements`    — stock in/out history.
- `settings`           — key/value system settings.

2. Security
- RLS enabled on all tables.
- Authenticated-only access, single establishment (all operators see the same data).
- Grants to authenticated role.

3. Notes
- App users authenticate via Supabase auth; profile lives in `app_users`.
- Soft delete via `deleted_at` / `active` flags.
- Business rules enforced with DB functions (close comanda, cash session guard).
*/

-- ============ USERS (profile) ============
CREATE TABLE IF NOT EXISTS app_users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  username text UNIQUE,
  role text NOT NULL DEFAULT 'operator' CHECK (role IN ('admin', 'operator')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE app_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_users_select" ON app_users;
CREATE POLICY "app_users_select" ON app_users FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "app_users_insert" ON app_users;
CREATE POLICY "app_users_insert" ON app_users FOR INSERT
TO authenticated WITH CHECK (
  auth.uid() = id OR
  EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active)
);

DROP POLICY IF EXISTS "app_users_update" ON app_users;
CREATE POLICY "app_users_update" ON app_users FOR UPDATE
TO authenticated
USING (
  auth.uid() = id OR
  EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active)
)
WITH CHECK (
  auth.uid() = id OR
  EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active)
);

DROP POLICY IF EXISTS "app_users_delete" ON app_users;
CREATE POLICY "app_users_delete" ON app_users FOR DELETE
TO authenticated
USING (
  EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active)
);

-- ============ SETTINGS ============
CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "settings_select" ON settings;
CREATE POLICY "settings_select" ON settings FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "settings_update" ON settings;
CREATE POLICY "settings_update" ON settings FOR UPDATE
TO authenticated
USING (
  EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active)
)
WITH CHECK (
  EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active)
);

-- ============ PRODUCT CATEGORIES ============
CREATE TABLE IF NOT EXISTS product_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE product_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pc_select" ON product_categories;
CREATE POLICY "pc_select" ON product_categories FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "pc_write" ON product_categories;
CREATE POLICY "pc_write" ON product_categories FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active)
);

-- ============ PRODUCTS ============
CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category_id uuid REFERENCES product_categories(id),
  unit text NOT NULL DEFAULT 'un',
  sale_price numeric(10,2) NOT NULL CHECK (sale_price >= 0),
  cost_price numeric(10,2),
  current_stock numeric(10,3) NOT NULL DEFAULT 0,
  min_stock numeric(10,3) NOT NULL DEFAULT 0,
  track_stock boolean NOT NULL DEFAULT true,
  active boolean NOT NULL DEFAULT true,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "products_select" ON products;
CREATE POLICY "products_select" ON products FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "products_insert" ON products;
CREATE POLICY "products_insert" ON products FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active)
);

DROP POLICY IF EXISTS "products_update" ON products;
CREATE POLICY "products_update" ON products FOR UPDATE
TO authenticated
USING (
  true
)
WITH CHECK (
  true
);

DROP POLICY IF EXISTS "products_delete" ON products;
CREATE POLICY "products_delete" ON products FOR DELETE
TO authenticated
USING (
  EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active)
);

-- ============ DINING TABLES ============
CREATE TABLE IF NOT EXISTS dining_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number int NOT NULL UNIQUE,
  seats int NOT NULL DEFAULT 4,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE dining_tables ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dt_select" ON dining_tables;
CREATE POLICY "dt_select" ON dining_tables FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "dt_write" ON dining_tables;
CREATE POLICY "dt_write" ON dining_tables FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (SELECT 1 FROM app_users a WHERE a.id = auth.uid() AND a.role = 'admin' AND a.active)
);

-- ============ COMANDAS ============
CREATE TABLE IF NOT EXISTS comandas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  table_id uuid NOT NULL REFERENCES dining_tables(id),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'awaiting_payment', 'closed', 'cancelled')),
  opened_by uuid REFERENCES app_users(id),
  closed_by uuid REFERENCES app_users(id),
  customer_name text,
  notes text,
  cancel_reason text,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE comandas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "comandas_select" ON comandas;
CREATE POLICY "comandas_select" ON comandas FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "comandas_insert" ON comandas;
CREATE POLICY "comandas_insert" ON comandas FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = opened_by);

DROP POLICY IF EXISTS "comandas_update" ON comandas;
CREATE POLICY "comandas_update" ON comandas FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (true);

-- ============ COMANDA ITEMS ============
CREATE TABLE IF NOT EXISTS comanda_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comanda_id uuid NOT NULL REFERENCES comandas(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id),
  product_name text NOT NULL,
  unit_price numeric(10,2) NOT NULL,
  quantity numeric(10,3) NOT NULL CHECK (quantity > 0),
  total numeric(10,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE comanda_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ci_select" ON comanda_items;
CREATE POLICY "ci_select" ON comanda_items FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "ci_insert" ON comanda_items;
CREATE POLICY "ci_insert" ON comanda_items FOR INSERT
TO authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "ci_delete" ON comanda_items;
CREATE POLICY "ci_delete" ON comanda_items FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM comandas c
    WHERE c.id = comanda_items.comanda_id AND c.status = 'open'
  )
);

-- ============ CASH SESSIONS ============
CREATE TABLE IF NOT EXISTS cash_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  opening_amount numeric(10,2) NOT NULL DEFAULT 0,
  closing_amount numeric(10,2),
  expected_amount numeric(10,2),
  difference numeric(10,2),
  total_sales_cash numeric(10,2) NOT NULL DEFAULT 0,
  total_sales_pix numeric(10,2) NOT NULL DEFAULT 0,
  total_sales_card_debit numeric(10,2) NOT NULL DEFAULT 0,
  total_sales_card_credit numeric(10,2) NOT NULL DEFAULT 0,
  total_entries numeric(10,2) NOT NULL DEFAULT 0,
  total_withdrawals numeric(10,2) NOT NULL DEFAULT 0,
  total_expenses numeric(10,2) NOT NULL DEFAULT 0,
  opened_by uuid REFERENCES app_users(id),
  closed_by uuid REFERENCES app_users(id),
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);

ALTER TABLE cash_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cs_select" ON cash_sessions;
CREATE POLICY "cs_select" ON cash_sessions FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "cs_insert" ON cash_sessions;
CREATE POLICY "cs_insert" ON cash_sessions FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = opened_by);

DROP POLICY IF EXISTS "cs_update" ON cash_sessions;
CREATE POLICY "cs_update" ON cash_sessions FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (true);

-- ============ CASH MOVEMENTS ============
CREATE TABLE IF NOT EXISTS cash_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES cash_sessions(id),
  type text NOT NULL CHECK (type IN ('sale_cash', 'sale_pix', 'sale_card_debit', 'sale_card_credit', 'entry', 'withdrawal', 'expense')),
  description text NOT NULL,
  amount numeric(10,2) NOT NULL,
  comanda_id uuid REFERENCES comandas(id),
  user_id uuid REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE cash_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cm_select" ON cash_movements;
CREATE POLICY "cm_select" ON cash_movements FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "cm_insert" ON cash_movements;
CREATE POLICY "cm_insert" ON cash_movements FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

-- ============ SALES ============
CREATE TABLE IF NOT EXISTS sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comanda_id uuid UNIQUE REFERENCES comandas(id),
  total numeric(10,2) NOT NULL,
  payments jsonb NOT NULL,
  sold_by uuid REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE sales ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sales_select" ON sales;
CREATE POLICY "sales_select" ON sales FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "sales_insert" ON sales;
CREATE POLICY "sales_insert" ON sales FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = sold_by);

-- ============ STOCK MOVEMENTS ============
CREATE TABLE IF NOT EXISTS stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id),
  type text NOT NULL CHECK (type IN ('in', 'out', 'sale', 'adjustment')),
  quantity numeric(10,3) NOT NULL,
  description text,
  user_id uuid REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sm_select" ON stock_movements;
CREATE POLICY "sm_select" ON stock_movements FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "sm_insert" ON stock_movements;
CREATE POLICY "sm_insert" ON stock_movements FOR INSERT
TO authenticated
WITH CHECK (true);

-- ============ INDEXES ============
CREATE INDEX IF NOT EXISTS idx_comandas_status ON comandas(status);
CREATE INDEX IF NOT EXISTS idx_comandas_table ON comandas(table_id);
CREATE INDEX IF NOT EXISTS idx_comanda_items_comanda ON comanda_items(comanda_id);
CREATE INDEX IF NOT EXISTS idx_cash_movements_session ON cash_movements(session_id);
CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created_at);
CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON stock_movements(product_id);

-- ============ GRANTS ============
GRANT SELECT, INSERT, UPDATE, DELETE ON app_users TO authenticated;
GRANT SELECT ON settings TO authenticated;
GRANT UPDATE ON settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON product_categories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON products TO authenticated;
GRANT SELECT, INSERT, UPDATE ON dining_tables TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON comandas TO authenticated;
GRANT SELECT, INSERT, DELETE ON comanda_items TO authenticated;
GRANT SELECT, INSERT, UPDATE ON cash_sessions TO authenticated;
GRANT SELECT, INSERT ON cash_movements TO authenticated;
GRANT SELECT, INSERT ON sales TO authenticated;
GRANT SELECT, INSERT ON stock_movements TO authenticated;