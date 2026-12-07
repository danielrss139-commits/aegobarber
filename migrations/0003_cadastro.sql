-- cadastro público (/cadastro/): loja nasce "em análise" até o dono aprovar no /dono/
ALTER TABLE lojas ADD COLUMN em_analise INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lojas ADD COLUMN cadastro TEXT;            -- JSON: donoNome, numBarbeiros, enviadoEm
CREATE INDEX IF NOT EXISTS lojas_em_analise ON lojas(em_analise);
