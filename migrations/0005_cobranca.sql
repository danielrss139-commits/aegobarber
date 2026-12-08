-- mensalidade das barbearias por Pix (sem gateway). Uma linha por fatura; o dono confirma o pagamento no /dono/.
-- status: aberta | vencida | paga  (a API marca "vencida" sozinha quando passa do vencimento)
CREATE TABLE IF NOT EXISTS faturas (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL REFERENCES lojas(id),
  competencia TEXT NOT NULL,                 -- AAAA-MM (mês do vencimento)
  vencimento TEXT NOT NULL,                  -- AAAA-MM-DD
  valor REAL NOT NULL,
  plano TEXT NOT NULL,
  periodo TEXT NOT NULL DEFAULT 'mensal',
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','paga','vencida')),
  pago_em INTEGER,                           -- ms; quando o dono confirmou
  txid TEXT NOT NULL UNIQUE,                 -- vai no Pix copia e cola (alfanumérico, até 25)
  criada_em INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS faturas_loja_venc ON faturas(loja_id, vencimento);
CREATE INDEX IF NOT EXISTS faturas_loja_status ON faturas(loja_id, status, vencimento);
