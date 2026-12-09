-- avaliações reais: só clientes com conta e com atendimento passado na loja; uma por cliente por loja (editar substitui)
CREATE TABLE IF NOT EXISTS avaliacoes (
  id TEXT PRIMARY KEY,
  loja_id TEXT NOT NULL REFERENCES lojas(id),
  cliente_id TEXT NOT NULL,
  nome TEXT NOT NULL,                                        -- "Primeiro S." (nunca o nome completo)
  estrelas INTEGER NOT NULL CHECK (estrelas BETWEEN 1 AND 5),
  texto TEXT NOT NULL DEFAULT '' CHECK (length(texto) <= 500),
  criado_em INTEGER NOT NULL,
  oculta INTEGER NOT NULL DEFAULT 0,
  UNIQUE (loja_id, cliente_id)
);
CREATE INDEX IF NOT EXISTS av_loja_visiveis ON avaliacoes(loja_id, oculta, criado_em);
