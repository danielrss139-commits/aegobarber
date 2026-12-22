-- v80: fotos do álbum do site da barbearia (o painel envia; o site lê em /b/<slug>/album-<n>.img)
-- a API também cria esta tabela sozinha na 1ª vez (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS loja_fotos (loja_id TEXT NOT NULL, n INTEGER NOT NULL, foto TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (loja_id, n));
