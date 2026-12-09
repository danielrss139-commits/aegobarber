-- Web Push: inscrições por loja (barbeiro, cliente logado ou cliente sem conta para um horário) e lembrete de 30 min
CREATE TABLE IF NOT EXISTS push_inscricoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  loja_id TEXT NOT NULL REFERENCES lojas(id),
  barbeiro INTEGER NOT NULL DEFAULT 0,          -- 1 = aparelho do barbeiro da loja
  cliente_id TEXT,                              -- cliente logado (clientes.id, da mesma loja)
  agendamento_id TEXT,                          -- cliente sem conta: só este horário
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  criado_em INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS push_loja_barb ON push_inscricoes(loja_id, barbeiro);
CREATE INDEX IF NOT EXISTS push_loja_cli ON push_inscricoes(loja_id, cliente_id);
CREATE INDEX IF NOT EXISTS push_loja_ag ON push_inscricoes(loja_id, agendamento_id);
CREATE INDEX IF NOT EXISTS push_endpoint ON push_inscricoes(loja_id, endpoint);
-- quando o lembrete saiu (ms); NULL = ainda não
ALTER TABLE agendamentos ADD COLUMN lembrete_enviado INTEGER;
CREATE INDEX IF NOT EXISTS ag_data_inicio ON agendamentos(data, inicio);
