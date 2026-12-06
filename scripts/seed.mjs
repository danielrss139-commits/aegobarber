// Gera o SQL de carga inicial: login do dono (Daniel) + 2 lojas de teste fictícias.
// Uso: node scripts/seed.mjs <arquivo-sql-saida> <arquivo-credenciais>
// As senhas são geradas aqui, vão SÓ para o arquivo de credenciais (fora do git) e o banco guarda apenas o hash.
import { hashSenha, gerarSenha, hoje, addDias } from '../server/util.js';
import { SERVICOS_PADRAO, CONFIG_PADRAO } from '../server/api.js';
import { writeFileSync } from 'node:fs';

const [, , saidaSql, saidaCred] = process.argv;
const q = (v) => v == null ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";
const linhas = [], cred = [];
const agora = Date.now();

const dono = { email: 'danielrss139@gmail.com', senha: gerarSenha() };
let h = await hashSenha(dono.senha);
linhas.push(`INSERT OR REPLACE INTO usuarios (email, hash, sal, iter, papel, loja_id, criado_em) VALUES (${q(dono.email)}, ${q(h.hash)}, ${q(h.sal)}, ${h.iter}, 'dono', NULL, ${agora});`);
cred.push('PAINEL DO DONO (Daniel): https://aegobarber.pages.dev/dono/', '  e-mail: ' + dono.email, '  senha:  ' + dono.senha, '');

const lojas = [
  { id: 'lteste1', slug: 'navalha-de-ouro', nome: 'Barbearia Navalha de Ouro', email: 'painel@navalhadeouro.test', plano: 'basico', periodo: 'mensal', situacao: 'ativa', teste: null,
    dados: { nomeCurto: 'Navalha de Ouro', slogan: 'Corte clássico, atendimento sem pressa.', whatsapp: '5571900000001', instagram: 'navalhadeouro.teste',
      endereco: 'Rua Fictícia das Tesouras, 12', bairroCidade: 'Rio Vermelho · Salvador', cor: '#8a6a3b', diasAntecedencia: 60,
      equipe: [{ id: 'b1', nome: 'Rui', funcao: 'Barbeiro', foto: 'img/equipe/b1.webp' }, { id: 'b2', nome: 'Téo', funcao: 'Barbeiro', foto: 'img/equipe/b2.webp' }] } },
  { id: 'lteste2', slug: 'studio-corte-fino', nome: 'Studio Corte Fino', email: 'painel@cortefino.test', plano: 'proprio', periodo: 'anual', situacao: 'teste', teste: addDias(hoje(), 14),
    dados: { nomeCurto: 'Corte Fino', slogan: 'Degradê na régua, do jeito que você pediu.', whatsapp: '5571900000002', instagram: 'cortefino.teste',
      endereco: 'Avenida Imaginária, 450, loja 3', bairroCidade: 'Pituba · Salvador', cor: '#1f3a5f', diasAntecedencia: 30,
      equipe: [{ id: 'b1', nome: 'Nando', funcao: 'Barbeiro', foto: 'img/equipe/b3.webp' }, { id: 'b2', nome: 'Beto', funcao: 'Barbeiro', foto: 'img/equipe/b1.webp' }] } }
];
for (const l of lojas) {
  const senha = gerarSenha(); h = await hashSenha(senha);
  const svcs = SERVICOS_PADRAO.map((s, i) => Object.assign({ ordem: i + 1, ativo: true }, s, l.id === 'lteste2' && s.id === 'corte' ? { preco: 45 } : {}));
  linhas.push(`INSERT OR REPLACE INTO lojas (id, slug, nome, dados, logo, servicos, config, plano, periodo, situacao, teste_ate, criada_em) VALUES (${q(l.id)}, ${q(l.slug)}, ${q(l.nome)}, ${q(JSON.stringify(l.dados))}, '', ${q(JSON.stringify(svcs))}, ${q(JSON.stringify(CONFIG_PADRAO))}, ${q(l.plano)}, ${q(l.periodo)}, ${q(l.situacao)}, ${q(l.teste)}, ${agora});`);
  linhas.push(`INSERT OR REPLACE INTO usuarios (email, hash, sal, iter, papel, loja_id, criado_em) VALUES (${q(l.email)}, ${q(h.hash)}, ${q(h.sal)}, ${h.iter}, 'loja', ${q(l.id)}, ${agora});`);
  cred.push(`LOJA DE TESTE (fictícia): ${l.nome}`, `  clientes: https://aegobarber.pages.dev/b/${l.slug}/`, `  painel:   https://aegobarber.pages.dev/b/${l.slug}/painel.html`,
    '  e-mail: ' + l.email, '  senha:  ' + senha, '');
}
writeFileSync(saidaSql, linhas.join('\n') + '\n');
writeFileSync(saidaCred, 'AEGO Barber · credenciais (NÃO enviar ao GitHub; não compartilhar)\nGerado em ' + new Date().toISOString() + '\n\n' + cred.join('\n'), { mode: 0o600 });
console.log('ok', lojas.length, 'lojas');
