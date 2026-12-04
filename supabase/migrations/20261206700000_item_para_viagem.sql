-- Item "para viagem" dentro de uma comanda de mesa (aparece nas esteiras e na entrega).
ALTER TABLE comanda_items ADD COLUMN IF NOT EXISTS takeaway boolean NOT NULL DEFAULT false;
