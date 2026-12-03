-- Observação por item da comanda (ex.: ponto da carne)
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS notes text;

DROP POLICY IF EXISTS "ci_update" ON comanda_items;
CREATE POLICY "ci_update" ON comanda_items FOR UPDATE
TO authenticated
USING (
  EXISTS (SELECT 1 FROM comandas c WHERE c.id = comanda_items.comanda_id AND c.status IN ('open', 'awaiting_payment'))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM comandas c WHERE c.id = comanda_items.comanda_id AND c.status IN ('open', 'awaiting_payment'))
);
