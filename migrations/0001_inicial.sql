-- AEGO Barber · banco D1 (multi-loja). Toda tabela de dados tem loja_id e toda consulta da API filtra por ele.
CREATE TABLE IF NOT EXISTS lojas (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  nome TEXT NOT NULL,
  dados TEXT NOT NULL DEFAULT '{}',          -- JSON: nomeCurto, slogan, whatsapp, instagram, endereco, bairroCidade, cor, equipe[], avaliacao
  logo TEXT NOT NULL DEFAULT '',             -- data:image/...;base64 (opcional)
  servicos TEXT NOT NULL DEFAULT '[]',       -- JSON
  config TEXT,                               -- JSON (horarios, almoco, folgas, intervalo); NULL = ainda não configurado
  plano TEXT NOT NULL DEFAULT 'basico' CHECK (plano IN ('basico','proprio')),
  situacao TEXT NOT NULL DEFAULT 'teste' CHECK (situacao IN ('teste','ativa','pausada')),
  teste_ate TEXT,                            -- AAAA-MM-DD
  versao INTEGER NOT NULL DEFAULT 1,         -- muda a cada gravação (o painel atualiza sozinho)
  criada_em INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS usuarios (
  email TEXT PRIMARY KEY,
  hash TEXT NOT NULL,
  sal TEXT NOT NULL,
  iter INTEGER NOT NULL,
  papel TEXT NOT NULL CHECK (papel IN ('dono','loja')),
  loja_id TEXT REFERENCES lojas(id),
  criado_em INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessoes (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  papel TEXT NOT NULL,
  loja_id TEXT,
  expira INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessoes_expira ON sessoes(expira);

CREATE TABLE IF NOT EXISTS limites (
  chave TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  ate INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS agendamentos (
  loja_id TEXT NOT NULL,
  id TEXT NOT NULL,
  nome TEXT NOT NULL,
  telefone TEXT NOT NULL,
  servico_id TEXT, servico_nome TEXT,
  preco REAL NOT NULL DEFAULT 0,
  duracao INTEGER NOT NULL,
  data TEXT NOT NULL,
  inicio INTEGER NOT NULL,
  fim INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'marcado',
  origem TEXT NOT NULL DEFAULT 'online',
  barbeiro_id TEXT, barbeiro_nome TEXT,
  ip TEXT,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER,
  PRIMARY KEY (loja_id, id)
);
CREATE INDEX IF NOT EXISTS ag_loja_data ON agendamentos(loja_id, data);
CREATE INDEX IF NOT EXISTS ag_loja_tel ON agendamentos(loja_id, telefone);

CREATE TABLE IF NOT EXISTS lancamentos (
  loja_id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('cortes','saidas')),
  id TEXT NOT NULL,
  agendamento_id TEXT,
  data TEXT NOT NULL,
  hora TEXT NOT NULL DEFAULT '00:00',
  descricao TEXT NOT NULL DEFAULT '',
  valor REAL NOT NULL DEFAULT 0,
  categoria TEXT, produto_id TEXT, qtd INTEGER, forma TEXT,
  criado_em INTEGER NOT NULL,
  PRIMARY KEY (loja_id, tipo, id)
);
CREATE INDEX IF NOT EXISTS lanc_loja_data ON lancamentos(loja_id, tipo, data);

CREATE TABLE IF NOT EXISTS produtos (
  loja_id TEXT NOT NULL,
  id TEXT NOT NULL,
  ordem REAL NOT NULL DEFAULT 0,
  dados TEXT NOT NULL,
  PRIMARY KEY (loja_id, id)
);
