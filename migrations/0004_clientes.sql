-- contas de cliente (por loja): e-mail + senha (PBKDF2) e/ou Sign in with Apple
CREATE TABLE IF NOT EXISTS clientes (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL REFERENCES lojas(id),
  nome TEXT NOT NULL,
  email TEXT,                                   -- minúsculo; único por loja (NULL permitido para conta só Apple sem e-mail)
  telefone TEXT NOT NULL DEFAULT '',
  senha_hash TEXT,                              -- 'pbkdf2$<iter>$<sal b64>$<hash b64>' (NULL = conta só Apple)
  apple_sub TEXT,                               -- "sub" do id_token da Apple
  criado_em INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS clientes_loja_email ON clientes(loja_id, email);
CREATE UNIQUE INDEX IF NOT EXISTS clientes_loja_apple ON clientes(loja_id, apple_sub);
-- agendamento feito por cliente logado fica ligado à conta
ALTER TABLE agendamentos ADD COLUMN cliente_id TEXT;
CREATE INDEX IF NOT EXISTS ag_loja_cliente ON agendamentos(loja_id, cliente_id);
