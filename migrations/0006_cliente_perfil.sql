-- área do cliente: foto de perfil, login com Google e data da última alteração
-- foto: 'data:image/jpeg;base64,...' ou 'data:image/webp;base64,...' (até ~150 KB; o navegador reduz para 256 px antes de enviar)
ALTER TABLE clientes ADD COLUMN foto TEXT;
ALTER TABLE clientes ADD COLUMN foto_em INTEGER;
-- "sub" do id_token do Google (conta Google ligada a este cliente NESTA loja)
ALTER TABLE clientes ADD COLUMN google_sub TEXT;
ALTER TABLE clientes ADD COLUMN atualizado_em INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS clientes_loja_google ON clientes(loja_id, google_sub);
-- sessões do cliente: apagar todas as de uma conta (troca de senha, exclusão) sem varrer a tabela
CREATE INDEX IF NOT EXISTS sessoes_loja_email ON sessoes(loja_id, email);
