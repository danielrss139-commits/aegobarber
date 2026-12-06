-- período de cobrança da loja: semanal | quinzenal | mensal | anual
ALTER TABLE lojas ADD COLUMN periodo TEXT NOT NULL DEFAULT 'mensal';
