/* AEGO Barber · API (Cloudflare Pages Functions + D1)
   Rotas:
     POST /api/auth/entrar      { email, senha, area: 'loja'|'dono', slug }
     POST /api/auth/sair
     GET  /api/auth/eu?area=loja&slug=x
     GET  /api/l/<slug>/<servicos|config|produtos|ocupados|versao>     público (só a loja da URL)
     POST /api/l/<slug>/agendar                                           público, com limites
     POST /api/painel/<funcao>  { args: [...] }   sessão de loja; a loja vem SEMPRE da sessão
     POST /api/dono/<funcao>    { ... }           sessão do dono (Daniel)
     POST /api/painel/cobranca                     mensalidade por Pix (responde mesmo com a loja bloqueada)
     /api/cliente/...                                contas de cliente (server/clientes.js), inclusive /api/cliente/push
     POST /api/painel/pushInscrever|pushRemover     notificações do barbeiro (Web Push, server/push.js)
   Toda consulta a dados filtra por loja_id. Nenhum segredo vai para o navegador. */
import {
  json, erro, ErroApi, ipDe, lerCookie, cookieSessao, COOKIE, SESSAO_DIAS, hashSenha, iguais, sha256, aleatorio, hex,
  senhaForte, gerarSenha, hoje, minutoAgora, addDias, diaSemana, dataOk, hhmm, txt, soDigitos, emailOk, slugOk,
  idNovo, contar, ver, zerar, ITER
} from './util.js';

import { rotaCliente, clienteDaSessao } from './clientes.js';
import { rotaAvaliacoes, PAINEL_AV } from './avaliacoes.js';
import { PAINEL_BARB } from './barbearia.js';
import { cobrancaLigada, cobravel, garantirFaturas, lojaBloqueada, cobrancaDoPainel, deFatura } from './cobranca.js';
import { salvarInscricao, removerInscricao, avisarBarbeiro, pushLigado } from './push.js';
import '../precos.js';   // tabela única de preços (window/globalThis.AEGO_PRECOS)
export const PRECOS = globalThis.AEGO_PRECOS;
const PERIODOS = ['semanal', 'quinzenal', 'mensal', 'anual'];
function periodoOk(p) { return PERIODOS.includes(p) ? p : 'mensal'; }
const LIM_LOGIN_EMAIL = 5, LIM_LOGIN_IP = 30, JANELA_LOGIN = 15 * 60;

/* ===================== loja ===================== */
export async function lojaPorSlug(db, slug) {
  if (!slugOk(slug)) return null;
  return db.prepare('SELECT * FROM lojas WHERE slug = ?').bind(slug).first();
}
export function situacaoEfetiva(l) {
  if (!l) return 'pausada';
  if (l.em_analise) return 'analise';           // cadastro novo, esperando o dono aprovar
  if (l.situacao === 'pausada') return 'pausada';
  if (l.situacao === 'teste' && l.teste_ate && l.teste_ate < hoje()) return 'pausada';
  return l.situacao;
}
function parse(s, def) { try { const v = JSON.parse(s); return v == null ? def : v; } catch (e) { return def; } }
async function tocar(db, lojaId) { await db.prepare('UPDATE lojas SET versao = versao + 1 WHERE id = ?').bind(lojaId).run(); }

export const SERVICOS_PADRAO = [
  { id: 'corte', nome: 'Corte', preco: 40, duracao: 40, icone: 'tesoura', foto: 'img/svc/corte.webp', descricao: 'Corte social na tesoura e no pente' },
  { id: 'barba', nome: 'Barba', preco: 30, duracao: 30, icone: 'barba', foto: 'img/svc/barba.webp', descricao: 'Toalha quente, navalha e contorno alinhado' },
  { id: 'corte-barba', nome: 'Corte + Barba', preco: 60, duracao: 60, icone: 'combo', foto: 'img/svc/corte-barba.webp', descricao: 'O combo completo, com calma' },
  { id: 'degrade', nome: 'Degradê', preco: 45, duracao: 45, icone: 'maquina', foto: 'img/svc/degrade.webp', descricao: 'Transição suave na máquina e na navalha' },
  { id: 'sobrancelha', nome: 'Sobrancelha', preco: 15, duracao: 15, icone: 'sobrancelha', foto: 'img/svc/sobrancelha.webp', descricao: 'Desenho limpo, sem exagero' }
];
export const CONFIG_PADRAO = {
  horarios: { 0: null, 1: [540, 1140], 2: [540, 1140], 3: [540, 1140], 4: [540, 1140], 5: [540, 1140], 6: [540, 1020] },
  almoco: [720, 780], folgas: [], intervalo: 15
};

function limparServicos(lista) {
  if (!Array.isArray(lista) || lista.length > 60) throw new ApiInvalido();
  const ids = {};
  return lista.map((s, i) => {
    const id = /^[A-Za-z0-9_-]{1,60}$/.test(s && s.id || '') ? s.id : 's' + i + hex(aleatorio(2));
    if (ids[id]) throw new ApiInvalido(); ids[id] = 1;
    const preco = Number(s.preco), dur = parseInt(s.duracao, 10);
    if (!(preco >= 0 && preco <= 100000) || !(dur >= 5 && dur <= 480)) throw new ApiInvalido();
    const foto = typeof s.foto === 'string' && /^img\/[\w\-./]+\.(webp|png|jpe?g)$/.test(s.foto) && s.foto.indexOf('..') < 0 ? s.foto : '';
    return { id, nome: txt(s.nome, 60) || 'Serviço', preco: Math.round(preco * 100) / 100, duracao: dur, ordem: s.ordem != null ? Number(s.ordem) || i + 1 : i + 1,
      ativo: s.ativo !== false, icone: txt(s.icone, 30), descricao: txt(s.descricao, 90), foto };
  });
}
function faixaOk(f) { return Array.isArray(f) && f.length === 2 && Number.isInteger(+f[0]) && Number.isInteger(+f[1]) && +f[0] >= 0 && +f[1] <= 1440 && +f[0] < +f[1]; }
function limparConfig(c) {
  if (!c || typeof c !== 'object') throw new ApiInvalido();
  const h = {};
  for (let i = 0; i < 7; i++) { const f = c.horarios && (c.horarios[i] || c.horarios[String(i)]); h[i] = f && faixaOk(f) ? [+f[0], +f[1]] : null; }
  const folgas = (Array.isArray(c.folgas) ? c.folgas : []).filter(dataOk).slice(0, 400);
  const iv = parseInt(c.intervalo, 10);
  const out = { horarios: h, almoco: c.almoco && faixaOk(c.almoco) ? [+c.almoco[0], +c.almoco[1]] : null, folgas,
    intervalo: iv >= 5 && iv <= 240 ? iv : 15 };
  if (c.equipe != null) out.equipe = limparEquipe(c.equipe);
  if (c.mostrarUnico === true) out.mostrarUnico = true;
  return out;
}
/* equipe (barbeiros) editada no painel: até 12, nome obrigatório, foto opcional (imagem pequena ou arquivo img/) */
function fotoEquipeOk(f) {
  return typeof f === 'string' && ((f.length < 200000 && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(f)) ||
    (/^img\/[\w\-./]+\.(webp|png|jpe?g)$/.test(f) && f.indexOf('..') < 0));
}
function limparEquipe(l) {
  if (!Array.isArray(l) || l.length > 12) throw new ApiInvalido('equipe');
  const ids = {};
  return l.map((b, i) => {
    const nome = txt(b && b.nome, 30);
    if (!nome) throw new ApiInvalido('equipe');
    let id = /^[\w-]{1,40}$/.test(b.id || '') ? b.id : 'b' + (i + 1) + hex(aleatorio(2));
    if (ids[id]) id = 'b' + (i + 1) + hex(aleatorio(2));
    ids[id] = 1;
    return { id, nome, foto: fotoEquipeOk(b.foto) ? b.foto : '' };
  });
}
function equipeDaLoja(loja, cfg) {
  if (cfg && Array.isArray(cfg.equipe)) return cfg.equipe;
  return parse(loja.dados, {}).equipe || [];
}
class ApiInvalido extends ErroApi { constructor(m) { super('invalido', 400, m); } }

/* ---------- produto (mesmas regras do db-firebase.js limparProduto) ---------- */
function imgOk(u) { return typeof u === 'string' && u.length < 260000 && (/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(u) || /^img\/[\w\-./]+\.(webp|jpe?g|png)$/i.test(u)); }
function limparProduto(x) {
  x = x || {};
  const t = (v, n) => txt(v, n);
  const fotos = {}, m = x.modelo3d || null;
  ['frente', 'direita', 'verso', 'esquerda', 'topo', 'base'].forEach((k) => { if (x.fotos && imgOk(x.fotos[k])) fotos[k] = x.fotos[k]; });
  return {
    nome: t(x.nome, 80) || 'Produto', marca: t(x.marca, 40), categoria: t(x.categoria, 30), conteudo: t(x.conteudo, 20),
    fixacao: Math.max(0, Math.min(5, parseInt(x.fixacao, 10) || 0)), brilho: t(x.brilho, 20),
    descricao: t(x.descricao, 600), comoUsar: t(x.comoUsar, 300), indicacao: t(x.indicacao, 120),
    preco: Math.max(0, Math.min(100000, Math.round((Number(x.preco) || 0) * 100) / 100)),
    estoque: Math.max(0, Math.min(99999, parseInt(x.estoque, 10) || 0)), estoqueMin: Math.max(0, Math.min(999, parseInt(x.estoqueMin, 10) || 0)),
    ativo: x.ativo !== false, destaque: !!x.destaque, vendidos: Math.max(0, parseInt(x.vendidos, 10) || 0), fotos,
    modelo3d: m && imgOk(m.lateral) ? { lateral: m.lateral, topo: imgOk(m.topo) ? m.topo : '', capa: imgOk(m.capa) ? m.capa : '',
      proporcao: Math.max(.18, Math.min(3.2, Number(m.proporcao) || .5)), cor: /^#[0-9a-f]{6}$/i.test(m.cor || '') ? m.cor : '#222222', versao: 1 } : null,
    ia: x.ia && typeof x.ia === 'object' ? { confianca: Math.max(0, Math.min(1, Number(x.ia.confianca) || 0)), modelo: t(x.ia.modelo, 40), em: Number(x.ia.em) || Date.now() } : null
  };
}

/* ===================== conversões ===================== */
function deAg(r) {
  return { id: r.id, nome: r.nome, telefone: r.telefone, whatsapp: r.telefone, servicoId: r.servico_id, servicoNome: r.servico_nome,
    preco: r.preco, duracao: r.duracao, data: r.data, inicio: r.inicio, fim: r.fim, status: r.status, origem: r.origem,
    barbeiroId: r.barbeiro_id || null, barbeiroNome: r.barbeiro_nome || null, criadoEm: r.criado_em };
}
function deLanc(r) {
  const o = { id: r.id, agendamentoId: r.agendamento_id || null, data: r.data, hora: r.hora, descricao: r.descricao, valor: r.valor, criadoEm: r.criado_em };
  if (r.categoria) { o.categoria = r.categoria; o.produtoId = r.produto_id; o.qtd = r.qtd; o.forma = r.forma || ''; }
  return o;
}
function sobrepoe(a1, a2, b1, b2) { return a1 < b2 && b1 < a2; }
function ocupa(s) { return s !== 'faltou' && s !== 'cancelado'; }

async function faixasDoDia(db, lojaId, data) {
  const r = await db.prepare(`SELECT inicio, fim FROM agendamentos WHERE loja_id = ? AND data = ? AND status NOT IN ('faltou','cancelado') ORDER BY inicio`).bind(lojaId, data).all();
  return r.results.map((x) => [x.inicio, x.fim]);
}

/* ===================== agendar (público e painel) ===================== */
async function criarAgendamento(env, loja, x, opts) {
  const db = env.DB, painel = !!opts.painel;
  x = x || {};
  if (!painel && x.hp) throw new ApiInvalido();                                  // honeypot: campo escondido preenchido = robô
  const nome = txt(x.nome, 60), tel = soDigitos(x.telefone || x.whatsapp);
  if (nome.length < 2) throw new ApiInvalido('nome');
  if (!painel && (tel.length < 10 || tel.length > 13)) throw new ApiInvalido('telefone');
  if (painel && tel && (tel.length < 10 || tel.length > 13)) throw new ApiInvalido('telefone');
  const data = x.data;
  if (!dataOk(data)) throw new ApiInvalido('data');
  const cfg = parse(loja.config, null);
  if (!cfg) throw new ApiInvalido('config');
  const svcs = parse(loja.servicos, []).filter((s) => s.ativo !== false);
  const ids = Array.isArray(x.servicoIds) && x.servicoIds.length ? x.servicoIds.slice(0, 6) : [x.servicoId];
  const escolhidos = ids.map((id) => svcs.find((s) => s.id === id));
  if (!escolhidos.length || escolhidos.some((s) => !s)) throw new ApiInvalido('servico');
  let preco = escolhidos.reduce((t, s) => t + Number(s.preco || 0), 0);
  let duracao = escolhidos.reduce((t, s) => t + Number(s.duracao || 0), 0);
  const servicoNome = escolhidos.map((s) => s.nome).join(' + ');
  if (painel) {   // o barbeiro pode ajustar preço e tempo
    if (x.duracao != null) { const d = parseInt(x.duracao, 10); if (d >= 5 && d <= 480) duracao = d; }
    if (x.preco != null) { const p = Number(x.preco); if (p >= 0 && p <= 100000) preco = Math.round(p * 100) / 100; }
  }
  const inicio = Number(x.inicio), fim = inicio + duracao;
  if (!Number.isInteger(inicio) || inicio < 0 || fim > 1440) throw new ApiInvalido('inicio');
  const h = hoje();
  const dados = parse(loja.dados, {});
  const antecedencia = Math.max(1, Math.min(90, parseInt(dados.diasAntecedencia, 10) || 60));
  if (!painel) {
    if (data < h || data > addDias(h, antecedencia)) throw new ApiInvalido('data');
    if (data === h && inicio <= minutoAgora()) throw new ApiInvalido('passou');
    if (inicio % 5 !== 0) throw new ApiInvalido('inicio');
  } else if (data < addDias(h, -90) || data > addDias(h, 366)) throw new ApiInvalido('data');
  const f = cfg.horarios && cfg.horarios[diaSemana(data)];
  if (!f || inicio < f[0] || fim > f[1] || (cfg.folgas || []).includes(data) ||
    (cfg.almoco && sobrepoe(inicio, fim, cfg.almoco[0], cfg.almoco[1]))) throw new ApiInvalido('fora-do-horario');

  const ip = opts.ip || '';
  if (!painel) {
    // limites anti-spam: por IP (12/h) e por telefone (4/dia; no máximo 3 horários futuros marcados)
    const nIp = await contar(db, 'ag:ip:' + loja.id + ':' + ip, 3600);
    if (nIp > 12) throw new ErroApi('limite', 429);
    const nTel = await contar(db, 'ag:tel:' + loja.id + ':' + tel, 86400);
    if (nTel > 4) throw new ErroApi('limite', 429);
    const fut = await db.prepare(`SELECT COUNT(*) AS n FROM agendamentos WHERE loja_id = ? AND telefone = ? AND data >= ? AND status = 'marcado'`).bind(loja.id, tel, h).first();
    if (fut && fut.n >= 3) throw new ErroApi('limite', 429);
  }
  const equipe = equipeDaLoja(loja, cfg);
  // 1 barbeiro só: o agendamento já vai no nome dele; 2+: o que o cliente escolheu (opcional)
  const barbeiro = equipe.length === 1 ? equipe[0] : (equipe.find((b) => b.id === x.barbeiroId) || null);
  const id = idNovo(), agora = Date.now();
  // grava só se não houver outro horário ocupando a faixa (um comando só = sem corrida)
  const r = await db.prepare(
    `INSERT INTO agendamentos (loja_id, id, nome, telefone, servico_id, servico_nome, preco, duracao, data, inicio, fim, status, origem, barbeiro_id, barbeiro_nome, ip, criado_em, cliente_id)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'marcado', ?12, ?13, ?14, ?15, ?16, ?17
     WHERE NOT EXISTS (SELECT 1 FROM agendamentos WHERE loja_id = ?1 AND data = ?9 AND status NOT IN ('faltou','cancelado') AND inicio < ?11 AND fim > ?10)`)
    .bind(loja.id, id, nome, tel || '', escolhidos[0].id, servicoNome.slice(0, 120), preco, duracao, data, inicio, fim,
      painel ? 'painel' : 'online', barbeiro ? barbeiro.id : null, barbeiro ? barbeiro.nome : null, painel ? null : ip.slice(0, 64), agora, opts.cliente ? opts.cliente.id : null).run();
  if (!r.meta || r.meta.changes !== 1) throw new ErroApi('ocupado', 409);
  // cliente logado sem WhatsApp na conta: guarda o deste agendamento (o próximo já vem preenchido)
  if (opts.cliente && !opts.cliente.telefone && tel) await db.prepare(`UPDATE clientes SET telefone = ? WHERE id = ? AND telefone = ''`).bind(tel, opts.cliente.id).run();
  await tocar(db, loja.id);
  return deAg({ id, nome, telefone: tel, servico_id: escolhidos[0].id, servico_nome: servicoNome, preco, duracao, data, inicio, fim, status: 'marcado',
    origem: painel ? 'painel' : 'online', barbeiro_id: barbeiro && barbeiro.id, barbeiro_nome: barbeiro && barbeiro.nome, criado_em: agora });
}

/* ===================== sessão ===================== */
async function sessaoDe(env, request) {
  const tk = lerCookie(request, COOKIE);
  if (!tk || !/^[0-9a-f]{64}$/.test(tk)) return null;
  // só sessões de barbeiro/dono (a de cliente tem cookie e papel próprios e nunca vale aqui)
  const s = await env.DB.prepare(`SELECT * FROM sessoes WHERE token_hash = ? AND papel IN ('dono','loja')`).bind(await sha256(tk)).first();
  if (!s || s.expira < Date.now()) return null;
  return s;
}
function https(request) { return new URL(request.url).protocol === 'https:'; }

async function entrar(env, request, corpo) {
  const db = env.DB, ip = ipDe(request);
  const email = String(corpo.email || '').trim().toLowerCase(), senha = String(corpo.senha || '');
  const area = corpo.area === 'dono' ? 'dono' : 'loja';
  if (!emailOk(email) || !senha || senha.length > 128) return erro('auth/invalid-credential', 401);
  const kE = 'login:e:' + email, kI = 'login:ip:' + ip;
  if (await ver(db, kE) >= LIM_LOGIN_EMAIL || await ver(db, kI) >= LIM_LOGIN_IP) return erro('auth/too-many-requests', 429);
  const u = await db.prepare('SELECT * FROM usuarios WHERE email = ?').bind(email).first();
  // calcula o hash mesmo sem usuário (não revela quais e-mails existem pelo tempo de resposta)
  const h = await hashSenha(senha, u ? u.sal : 'AAAAAAAAAAAAAAAAAAAAAA==', u ? u.iter : ITER);
  let ok = !!u && iguais(h.hash, u.hash);
  let loja = null;
  if (ok && area === 'dono' && u.papel !== 'dono') ok = false;
  if (ok && area === 'loja') {
    if (u.papel !== 'loja') ok = false;
    else {
      loja = await db.prepare('SELECT id, slug FROM lojas WHERE id = ?').bind(u.loja_id).first();
      if (!loja || (corpo.slug && loja.slug !== corpo.slug)) ok = false;
    }
  }
  if (!ok) {
    await contar(db, kE, JANELA_LOGIN); await contar(db, kI, JANELA_LOGIN);
    return erro('auth/invalid-credential', 401);
  }
  await zerar(db, kE);
  const dias = u.papel === 'dono' ? 365 : SESSAO_DIAS;   // dono fica logado 1 ano no próprio aparelho
  const token = hex(aleatorio(32)), expira = Date.now() + dias * 86400000;
  await db.prepare('DELETE FROM sessoes WHERE expira < ?').bind(Date.now()).run();
  await db.prepare('INSERT INTO sessoes (token_hash, email, papel, loja_id, expira) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(token), email, u.papel, u.loja_id || null, expira).run();
  return json({ ok: true, usuario: { email, papel: u.papel, barbeiro: u.papel === 'loja' } }, 200,
    { 'Set-Cookie': cookieSessao(token, dias * 86400, https(request)) });
}

/* ===================== painel da loja ===================== */
const PAINEL = {
  // Web Push do barbeiro: a loja vem da sessão (nunca do corpo)
  async pushInscrever(env, loja, [sub]) {
    if (!pushLigado(env)) throw new ErroApi('push-off', 404);
    if (!(await salvarInscricao(env.DB, loja.id, { barbeiro: true }, sub))) throw new ApiInvalido('inscricao');
    return true;
  },
  async pushRemover(env, loja, [endpoint]) { await removerInscricao(env.DB, loja.id, endpoint); return true; },
  async agendamentos(env, loja, [data]) {
    const q = data && dataOk(data)
      ? env.DB.prepare('SELECT * FROM agendamentos WHERE loja_id = ? AND data = ? ORDER BY data, inicio, criado_em').bind(loja.id, data)
      : env.DB.prepare('SELECT * FROM agendamentos WHERE loja_id = ? AND data >= ? ORDER BY data, inicio, criado_em').bind(loja.id, addDias(hoje(), -90));
    return (await q.all()).results.map(deAg);
  },
  async criarAgendamento(env, loja, [x]) { return criarAgendamento(env, loja, x, { painel: true }); },
  async atualizarAgendamento(env, loja, [id, patch]) { return atualizar(env, loja, id, patch || {}); },
  async marcarAtendido(env, loja, [id]) {
    const a = await atualizar(env, loja, id, { status: 'atendido' });
    await env.DB.prepare(`INSERT OR REPLACE INTO lancamentos (loja_id, tipo, id, agendamento_id, data, hora, descricao, valor, criado_em) VALUES (?, 'cortes', ?, ?, ?, ?, ?, ?, ?)`)
      .bind(loja.id, 'ag_' + id, id, a.data, hhmm(a.inicio), (a.servicoNome + ' · ' + String(a.nome).split(' ')[0]).slice(0, 120), Number(a.preco) || 0, Date.now()).run();
    return a;
  },
  async desfazerStatus(env, loja, [id]) {
    const a = await atualizar(env, loja, id, { status: 'marcado' });
    await env.DB.prepare(`DELETE FROM lancamentos WHERE loja_id = ? AND tipo = 'cortes' AND id = ?`).bind(loja.id, 'ag_' + id).run();
    return a;
  },
  async removerAgendamento(env, loja, [id]) {
    await env.DB.prepare('DELETE FROM agendamentos WHERE loja_id = ? AND id = ?').bind(loja.id, String(id)).run();
    return null;
  },
  async cortes(env, loja, [de, ate]) { return lancs(env, loja, 'cortes', de, ate); },
  async saidas(env, loja, [de, ate]) { return lancs(env, loja, 'saidas', de, ate); },
  async addCorte(env, loja, [x]) { return addLanc(env, loja, 'cortes', x); },
  async addSaida(env, loja, [x]) { return addLanc(env, loja, 'saidas', x); },
  async removerLancamento(env, loja, [tipo, id]) {
    if (tipo !== 'cortes' && tipo !== 'saidas') throw new ApiInvalido();
    await env.DB.prepare('DELETE FROM lancamentos WHERE loja_id = ? AND tipo = ? AND id = ?').bind(loja.id, tipo, String(id)).run();
    return null;
  },
  async salvarServicos(env, loja, [lista]) {
    const l = limparServicos(lista);
    await env.DB.prepare('UPDATE lojas SET servicos = ? WHERE id = ?').bind(JSON.stringify(l), loja.id).run();
    return null;
  },
  async salvarConfig(env, loja, [cfg]) {
    await env.DB.prepare('UPDATE lojas SET config = ? WHERE id = ?').bind(JSON.stringify(limparConfig(cfg)), loja.id).run();
    return null;
  },
  async primeiraConfiguracao(env, loja) {
    let svc = 0, cfg = false;
    if (!loja.config) { await env.DB.prepare('UPDATE lojas SET config = ? WHERE id = ? AND config IS NULL').bind(JSON.stringify(CONFIG_PADRAO), loja.id).run(); cfg = true; }
    if (parse(loja.servicos, []).length === 0) { await env.DB.prepare('UPDATE lojas SET servicos = ? WHERE id = ?').bind(JSON.stringify(SERVICOS_PADRAO.map((s, i) => Object.assign({ ordem: i + 1, ativo: true }, s))), loja.id).run(); svc = SERVICOS_PADRAO.length; }
    return { servicos: svc, config: cfg };
  },
  async produtos(env, loja) {
    const r = await env.DB.prepare('SELECT id, dados FROM produtos WHERE loja_id = ? ORDER BY ordem').bind(loja.id).all();
    return r.results.map((p) => Object.assign(parse(p.dados, {}), { id: p.id }));
  },
  async salvarProduto(env, loja, [x]) {
    const p = limparProduto(x);
    let id = x && typeof x.id === 'string' && /^[\w-]{1,60}$/.test(x.id) ? x.id : null;
    const antigo = id ? await env.DB.prepare('SELECT dados, ordem FROM produtos WHERE loja_id = ? AND id = ?').bind(loja.id, id).first() : null;
    if (!id) id = 'pr_' + idNovo();
    const ordem = antigo ? antigo.ordem : Date.now();
    const final = Object.assign({}, antigo ? parse(antigo.dados, {}) : { criadoEm: Date.now() }, p, { ordem });
    const s = JSON.stringify(final);
    if (s.length > 1800000) throw new ErroApi('cheio', 413, 'Fotos grandes demais. Use fotos menores.');
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM produtos WHERE loja_id = ?').bind(loja.id).first();
    if (!antigo && n && n.n >= 60) throw new ErroApi('cheio', 413, 'Limite de 60 produtos.');
    await env.DB.prepare('INSERT OR REPLACE INTO produtos (loja_id, id, ordem, dados) VALUES (?, ?, ?, ?)').bind(loja.id, id, ordem, s).run();
    return Object.assign({}, final, { id });
  },
  async removerProduto(env, loja, [id]) {
    await env.DB.prepare('DELETE FROM produtos WHERE loja_id = ? AND id = ?').bind(loja.id, String(id)).run();
    return null;
  },
  async venderProduto(env, loja, [id, qtd, forma]) {
    qtd = Math.max(1, Math.min(999, parseInt(qtd, 10) || 1));
    const row = await env.DB.prepare('SELECT dados FROM produtos WHERE loja_id = ? AND id = ?').bind(loja.id, String(id)).first();
    if (!row) throw new ErroApi('nao-encontrado', 404);
    const p = parse(row.dados, {});
    if ((p.estoque || 0) < qtd) throw new ErroApi('sem-estoque', 409);
    p.estoque -= qtd; p.vendidos = (p.vendidos || 0) + qtd;
    await env.DB.prepare('UPDATE produtos SET dados = ? WHERE loja_id = ? AND id = ?').bind(JSON.stringify(p), loja.id, String(id)).run();
    return addLanc(env, loja, 'cortes', { data: hoje(), hora: hhmm(minutoAgora()), categoria: 'produto', produtoId: String(id), qtd, forma: forma || '',
      descricao: p.nome + (qtd > 1 ? ' ×' + qtd : '') + ' · venda', valor: Math.round(p.preco * qtd * 100) / 100 }, true);
  },
  ...PAINEL_AV,
  ...PAINEL_BARB
};
async function atualizar(env, loja, id, patch) {
  const db = env.DB;
  const v = await db.prepare('SELECT * FROM agendamentos WHERE loja_id = ? AND id = ?').bind(loja.id, String(id)).first();
  if (!v) throw new ErroApi('nao-encontrado', 404);
  const n = Object.assign({}, v);
  if (patch.nome != null) { n.nome = txt(patch.nome, 60); if (n.nome.length < 2) throw new ApiInvalido(); }
  if (patch.telefone != null || patch.whatsapp != null) n.telefone = soDigitos(patch.telefone != null ? patch.telefone : patch.whatsapp).slice(0, 13);
  if (patch.servicoId != null) n.servico_id = txt(patch.servicoId, 60);
  if (patch.servicoNome != null) n.servico_nome = txt(patch.servicoNome, 120);
  if (patch.preco != null) { const p = Number(patch.preco); if (!(p >= 0 && p <= 100000)) throw new ApiInvalido(); n.preco = p; }
  if (patch.duracao != null) { const d = parseInt(patch.duracao, 10); if (!(d >= 5 && d <= 480)) throw new ApiInvalido(); n.duracao = d; }
  if (patch.data != null) { if (!dataOk(patch.data)) throw new ApiInvalido(); n.data = patch.data; }
  if (patch.inicio != null) { const i = Number(patch.inicio); if (!Number.isInteger(i) || i < 0 || i > 1435) throw new ApiInvalido(); n.inicio = i; }
  if (patch.status != null) { if (!['marcado', 'atendido', 'faltou', 'cancelado'].includes(patch.status)) throw new ApiInvalido(); n.status = patch.status; }
  n.fim = n.inicio + n.duracao;
  if (n.fim > 1440) throw new ApiInvalido();
  const remarcou = n.data !== v.data || n.inicio !== v.inicio;   // horário novo: o lembrete de 30 min vale de novo
  const r = await db.prepare(
    `UPDATE agendamentos SET nome=?3, telefone=?4, servico_id=?5, servico_nome=?6, preco=?7, duracao=?8, data=?9, inicio=?10, fim=?11, status=?12, atualizado_em=?13,
       lembrete_enviado = CASE WHEN ?15 = 1 THEN NULL ELSE lembrete_enviado END
     WHERE loja_id=?1 AND id=?2 AND (?14 = 0 OR NOT EXISTS (SELECT 1 FROM agendamentos o WHERE o.loja_id=?1 AND o.id<>?2 AND o.data=?9 AND o.status NOT IN ('faltou','cancelado') AND o.inicio < ?11 AND o.fim > ?10))`)
    .bind(loja.id, v.id, n.nome, n.telefone, n.servico_id, n.servico_nome, n.preco, n.duracao, n.data, n.inicio, n.fim, n.status, Date.now(), ocupa(n.status) ? 1 : 0, remarcou ? 1 : 0).run();
  if (!r.meta || r.meta.changes !== 1) throw new ErroApi('ocupado', 409);
  await tocar(db, loja.id);
  return deAg(n);
}
async function lancs(env, loja, tipo, de, ate) {
  if (!dataOk(de) || !dataOk(ate)) throw new ApiInvalido();
  const r = await env.DB.prepare('SELECT * FROM lancamentos WHERE loja_id = ? AND tipo = ? AND data >= ? AND data <= ? ORDER BY data, hora').bind(loja.id, tipo, de, ate).all();
  return r.results.map(deLanc);
}
async function addLanc(env, loja, tipo, x) {
  x = x || {};
  if (!dataOk(x.data)) throw new ApiInvalido();
  const valor = Number(x.valor);
  if (!(valor >= 0 && valor <= 1000000)) throw new ApiInvalido();
  const hora = /^\d{2}:\d{2}$/.test(x.hora || '') ? x.hora : '00:00';
  const id = idNovo(), agora = Date.now();
  const o = { id, agendamentoId: null, data: x.data, hora, descricao: txt(x.descricao, 120), valor: Math.round(valor * 100) / 100, criadoEm: agora };
  if (x.categoria) { o.categoria = txt(x.categoria, 20); o.produtoId = x.produtoId ? txt(x.produtoId, 60) : null; o.qtd = Math.max(1, parseInt(x.qtd, 10) || 1); o.forma = txt(x.forma, 20); }
  await env.DB.prepare('INSERT INTO lancamentos (loja_id, tipo, id, agendamento_id, data, hora, descricao, valor, categoria, produto_id, qtd, forma, criado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(loja.id, tipo, id, null, o.data, o.hora, o.descricao, o.valor, o.categoria || null, o.produtoId || null, o.qtd || null, o.forma || null, agora).run();
  await tocar(env.DB, loja.id);
  return o;
}

/* ===================== dono (Daniel) ===================== */
function resumoLoja(l, extra) {
  const d = parse(l.dados, {});
  const cfg = parse(l.config, null), cad = parse(l.cadastro, null);
  const analise = l.em_analise ? {
    donoNome: cad && cad.donoNome || '', numBarbeiros: cad && cad.numBarbeiros || 0, enviadoEm: cad && cad.enviadoEm || l.criada_em,
    servicos: parse(l.servicos, []).map((s) => ({ nome: s.nome, preco: s.preco, duracao: s.duracao })),
    horarios: cfg && cfg.horarios ? cfg.horarios : null
  } : null;
  return Object.assign({ emAnalise: !!l.em_analise, analise, id: l.id, slug: l.slug, nome: l.nome, plano: l.plano, periodo: periodoOk(l.periodo), situacao: l.situacao, situacaoEfetiva: situacaoEfetiva(l),
    testeAte: l.teste_ate, criadaEm: l.criada_em, whatsapp: d.whatsapp || '', endereco: d.endereco || '', bairroCidade: d.bairroCidade || '',
    instagram: d.instagram || '', equipe: equipeDaLoja(l, cfg).map((b) => b.nome), temLogo: !!l.logo }, extra || {});
}
function dadosLoja(c, antigo) {
  const d = Object.assign({}, antigo || {});
  if (c.nomeCurto != null) d.nomeCurto = txt(c.nomeCurto, 20);
  if (c.slogan != null) d.slogan = txt(c.slogan, 90);
  if (c.whatsapp != null) { let z = soDigitos(c.whatsapp); if (z && z.length <= 11) z = '55' + z; if (z && (z.length < 12 || z.length > 13)) throw new ApiInvalido('whatsapp'); d.whatsapp = z; }
  if (c.instagram != null) d.instagram = txt(c.instagram, 40).replace(/^@/, '').replace(/[^\w.]/g, '');
  if (c.endereco != null) d.endereco = txt(c.endereco, 120);
  if (c.bairroCidade != null) d.bairroCidade = txt(c.bairroCidade, 60);
  if (c.cor != null) d.cor = /^#[0-9a-f]{6}$/i.test(c.cor) ? c.cor : '#151515';
  if (c.equipe != null) {
    const nomes = (Array.isArray(c.equipe) ? c.equipe : String(c.equipe).split(',')).map((n) => txt(n, 30)).filter(Boolean).slice(0, 4);
    if (!nomes.length) throw new ApiInvalido('equipe');
    d.equipe = nomes.map((n, i) => ({ id: 'b' + (i + 1), nome: n, funcao: 'Barbeiro', foto: 'img/equipe/b' + ((i % 3) + 1) + '.webp' }));
  }
  return d;
}
function logoOk(u) { return u === '' || (typeof u === 'string' && u.length < 300000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(u)); }

const DONO = {
  async lojas(env) {
    const r = await env.DB.prepare(
      `SELECT l.*, (SELECT COUNT(*) FROM agendamentos a WHERE a.loja_id = l.id AND a.data >= ?) AS ag30,
              (SELECT email FROM usuarios u WHERE u.loja_id = l.id LIMIT 1) AS email
       FROM lojas l ORDER BY l.criada_em DESC`).bind(addDias(hoje(), -30)).all();
    const ligada = cobrancaLigada(env), porLoja = {};
    if (ligada) {
      for (const l of r.results) if (cobravel(l)) await garantirFaturas(env, l, PRECOS);
      const fs = await env.DB.prepare('SELECT * FROM faturas ORDER BY vencimento DESC').all();
      fs.results.forEach((f) => { const a = porLoja[f.loja_id] || (porLoja[f.loja_id] = []); if (a.length < 12) a.push(deFatura(f)); });
    }
    return { lojas: r.results.map((l) => resumoLoja(l, { agendamentos30d: l.ag30, email: l.email,
      cobranca: ligada ? { cobrada: cobravel(l), faturas: porLoja[l.id] || [] } : null })), cobrancaLigada: ligada, precos: PRECOS, hoje: hoje() };
  },
  async confirmarPagamento(env, c) { return marcarFatura(env, c, true); },
  async desfazerPagamento(env, c) { return marcarFatura(env, c, false); },
  async criarLoja(env, c) {
    const nome = txt(c.nome, 60), slug = String(c.slug || '').trim().toLowerCase(), email = String(c.email || '').trim().toLowerCase();
    if (nome.length < 2) throw new ApiInvalido('nome');
    if (!slugOk(slug)) throw new ApiInvalido('slug');
    if (!emailOk(email)) throw new ApiInvalido('email');
    const plano = c.plano === 'proprio' ? 'proprio' : 'basico', periodo = periodoOk(c.periodo);
    const situacao = ['teste', 'ativa', 'pausada'].includes(c.situacao) ? c.situacao : 'teste';
    const dias = Math.max(1, Math.min(90, parseInt(c.diasTeste, 10) || 14));
    if (c.logo != null && !logoOk(c.logo)) throw new ApiInvalido('logo');
    if (await env.DB.prepare('SELECT 1 FROM lojas WHERE slug = ?').bind(slug).first()) throw new ErroApi('slug-em-uso', 409);
    if (await env.DB.prepare('SELECT 1 FROM usuarios WHERE email = ?').bind(email).first()) throw new ErroApi('email-em-uso', 409);
    const dados = dadosLoja(Object.assign({ equipe: c.equipe || ['Barbeiro'], cor: c.cor || '#151515' }, c), { diasAntecedencia: 60 });
    const id = 'l' + idNovo(), senha = c.senha && senhaForte(c.senha) ? c.senha : gerarSenha();
    const h = await hashSenha(senha);
    const svcs = SERVICOS_PADRAO.map((s, i) => Object.assign({ ordem: i + 1, ativo: true }, s));
    await env.DB.batch([
      env.DB.prepare('INSERT INTO lojas (id, slug, nome, dados, logo, servicos, config, plano, periodo, situacao, teste_ate, criada_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .bind(id, slug, nome, JSON.stringify(dados), c.logo || '', JSON.stringify(svcs), JSON.stringify(CONFIG_PADRAO), plano, periodo, situacao,
          situacao === 'teste' ? addDias(hoje(), dias) : null, Date.now()),
      env.DB.prepare('INSERT INTO usuarios (email, hash, sal, iter, papel, loja_id, criado_em) VALUES (?,?,?,?,?,?,?)')
        .bind(email, h.hash, h.sal, h.iter, 'loja', id, Date.now())
    ]);
    return { loja: { id, slug, nome }, email, senha };   // a senha aparece UMA vez para o Daniel repassar
  },
  async editarLoja(env, c) {
    const l = await env.DB.prepare('SELECT * FROM lojas WHERE id = ?').bind(String(c.id)).first();
    if (!l) throw new ErroApi('nao-encontrado', 404);
    const nome = c.nome != null ? txt(c.nome, 60) : l.nome;
    if (nome.length < 2) throw new ApiInvalido('nome');
    const plano = c.plano ? (c.plano === 'proprio' ? 'proprio' : 'basico') : l.plano;
    const periodo = c.periodo ? periodoOk(c.periodo) : periodoOk(l.periodo);
    let teste = l.teste_ate;
    if (c.testeAte != null) { if (c.testeAte !== '' && !dataOk(c.testeAte)) throw new ApiInvalido('testeAte'); teste = c.testeAte || null; }
    if (c.logo != null && !logoOk(c.logo)) throw new ApiInvalido('logo');
    const dados = dadosLoja(c, parse(l.dados, {}));
    // e-mail de login da barbearia (corrigir digitação errada no cadastro)
    const ops = [];
    let emailNovo = null;
    if (c.email != null) {
      const e = String(c.email).trim().toLowerCase();
      if (!emailOk(e)) throw new ApiInvalido('email');
      const u = await env.DB.prepare(`SELECT email FROM usuarios WHERE loja_id = ? AND papel = 'loja'`).bind(l.id).first();
      if (u && u.email !== e) {
        if (await env.DB.prepare('SELECT 1 FROM usuarios WHERE email = ?').bind(e).first()) throw new ErroApi('email-em-uso', 409);
        ops.push(env.DB.prepare('UPDATE usuarios SET email = ? WHERE email = ?').bind(e, u.email));
        ops.push(env.DB.prepare('UPDATE sessoes SET email = ? WHERE email = ?').bind(e, u.email));
        emailNovo = e;
      }
    }
    // nome do responsável (fica no cadastro)
    let cad = l.cadastro;
    if (c.donoNome != null && l.cadastro) { const o = parse(l.cadastro, {}) || {}; o.donoNome = txt(c.donoNome, 60); cad = JSON.stringify(o); }
    ops.push(env.DB.prepare('UPDATE lojas SET nome = ?, plano = ?, periodo = ?, teste_ate = ?, dados = ?, logo = ?, cadastro = ?, versao = versao + 1 WHERE id = ?')
      .bind(nome, plano, periodo, teste, JSON.stringify(dados), c.logo != null ? c.logo : l.logo, cad, l.id));
    await env.DB.batch(ops);
    return resumoLoja(await env.DB.prepare('SELECT * FROM lojas WHERE id = ?').bind(l.id).first(), emailNovo ? { email: emailNovo } : undefined);
  },
  async aprovar(env, c) {
    const l = await env.DB.prepare('SELECT * FROM lojas WHERE id = ? AND em_analise = 1').bind(String(c.id)).first();
    if (!l) throw new ErroApi('nao-encontrado', 404);
    await env.DB.prepare(`UPDATE lojas SET em_analise = 0, situacao = 'ativa', teste_ate = NULL, versao = versao + 1 WHERE id = ?`).bind(l.id).run();
    return resumoLoja(await env.DB.prepare('SELECT * FROM lojas WHERE id = ?').bind(l.id).first());
  },
  async recusar(env, c) {
    // só apaga cadastros ainda em análise (loja aprovada se pausa, não se apaga por aqui)
    const l = await env.DB.prepare('SELECT id FROM lojas WHERE id = ? AND em_analise = 1').bind(String(c.id)).first();
    if (!l) throw new ErroApi('nao-encontrado', 404);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessoes WHERE loja_id = ?').bind(l.id),
      env.DB.prepare('DELETE FROM usuarios WHERE loja_id = ?').bind(l.id),
      env.DB.prepare('DELETE FROM agendamentos WHERE loja_id = ?').bind(l.id),
      env.DB.prepare('DELETE FROM lancamentos WHERE loja_id = ?').bind(l.id),
      env.DB.prepare('DELETE FROM produtos WHERE loja_id = ?').bind(l.id),
      env.DB.prepare('DELETE FROM clientes WHERE loja_id = ?').bind(l.id),
      env.DB.prepare('DELETE FROM faturas WHERE loja_id = ?').bind(l.id),
      env.DB.prepare('DELETE FROM lojas WHERE id = ? AND em_analise = 1').bind(l.id)
    ]);
    return null;
  },
  async situacao(env, c) {
    if (!['teste', 'ativa', 'pausada'].includes(c.situacao)) throw new ApiInvalido();
    const pend = await env.DB.prepare('SELECT em_analise FROM lojas WHERE id = ?').bind(String(c.id)).first();
    if (pend && pend.em_analise) throw new ApiInvalido('use Aprovar');
    const l = await env.DB.prepare('SELECT * FROM lojas WHERE id = ?').bind(String(c.id)).first();
    if (!l) throw new ErroApi('nao-encontrado', 404);
    let teste = l.teste_ate;
    if (c.situacao === 'teste') { const dias = Math.max(1, Math.min(90, parseInt(c.diasTeste, 10) || 14)); teste = addDias(hoje(), dias); }
    await env.DB.prepare('UPDATE lojas SET situacao = ?, teste_ate = ?, versao = versao + 1 WHERE id = ?').bind(c.situacao, teste, l.id).run();
    return resumoLoja(await env.DB.prepare('SELECT * FROM lojas WHERE id = ?').bind(l.id).first());
  },
  async novaSenha(env, c) {
    const u = await env.DB.prepare(`SELECT email FROM usuarios WHERE loja_id = ? AND papel = 'loja'`).bind(String(c.id)).first();
    if (!u) throw new ErroApi('nao-encontrado', 404);
    const senha = gerarSenha(), h = await hashSenha(senha);
    await env.DB.batch([
      env.DB.prepare('UPDATE usuarios SET hash = ?, sal = ?, iter = ? WHERE email = ?').bind(h.hash, h.sal, h.iter, u.email),
      env.DB.prepare('DELETE FROM sessoes WHERE email = ?').bind(u.email)   // derruba quem estava logado
    ]);
    return { email: u.email, senha };
  },
  async trocarMinhaSenha(env, c, s) {
    if (!senhaForte(c.nova)) throw new ApiInvalido('senha-fraca');
    const h = await hashSenha(c.nova);
    await env.DB.prepare('UPDATE usuarios SET hash = ?, sal = ?, iter = ? WHERE email = ?').bind(h.hash, h.sal, h.iter, s.email).run();
    return null;
  }
};

// dono confirma (ou desfaz) o pagamento de uma fatura; a loja desbloqueia na hora
async function marcarFatura(env, c, paga) {
  if (!cobrancaLigada(env)) throw new ErroApi('cobranca-desligada', 409);
  const f = await env.DB.prepare('SELECT * FROM faturas WHERE id = ?').bind(String(c.id || '')).first();
  if (!f) throw new ErroApi('nao-encontrado', 404);
  if (paga) await env.DB.prepare(`UPDATE faturas SET status = 'paga', pago_em = ? WHERE id = ?`).bind(Date.now(), f.id).run();
  else await env.DB.prepare(`UPDATE faturas SET status = CASE WHEN vencimento < ? THEN 'vencida' ELSE 'aberta' END, pago_em = NULL WHERE id = ?`).bind(hoje(), f.id).run();
  await tocar(env.DB, f.loja_id);
  return deFatura(await env.DB.prepare('SELECT * FROM faturas WHERE id = ?').bind(f.id).first());
}

/* ===================== cadastro público (/cadastro/) =====================
   A barbearia preenche o quiz; a loja nasce com em_analise = 1 (link e painel ainda não funcionam).
   O dono (Daniel) aprova ou recusa no /dono/. Proteções: honeypot, tempo mínimo, limite por IP,
   limite de cadastros pendentes, validação e tamanho de cada campo, slug e e-mail únicos. */
const SLUGS_RESERVADOS = new Set(['demo', 'dono', 'api', 'admin', 'cadastro', 'planos', 'painel', 'ajuda', 'termos', 'privacidade',
  'aego', 'aegobarber', 'www', 'app', 'login', 'suporte', 'teste', 'b', 'static', 'assets']);
const LIM_CAD_HORA = 3, LIM_CAD_DIA = 6, LIM_SLUG_10MIN = 80, MAX_PENDENTES = 40;
export function slugDe(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, ''); }
async function slugLivre(db, slug) {
  if (!slugOk(slug) || SLUGS_RESERVADOS.has(slug)) return false;
  return !(await db.prepare('SELECT 1 FROM lojas WHERE slug = ?').bind(slug).first());
}
async function sugerirSlug(db, base) {
  base = slugDe(base).slice(0, 34);
  if (base.length < 3) base = (base + '-barbearia').replace(/^-/, '');
  if (await slugLivre(db, base)) return base;
  for (let i = 2; i < 30; i++) { const s = (base.slice(0, 36) + '-' + i); if (await slugLivre(db, s)) return s; }
  return '';
}
function hm2min(v) { const m = /^(\d{2}):(\d{2})$/.exec(String(v || '')); if (!m) return null; const h = +m[1], mi = +m[2]; return h < 24 && mi < 60 ? h * 60 + mi : null; }
const FOTO_SVC = [[/sobrancel/, 'sobrancelha', 'img/svc/sobrancelha.webp'], [/(corte|cabelo).*(barba)|(barba).*(corte|cabelo)|combo|\+/, 'combo', 'img/svc/corte-barba.webp'],
  [/barba/, 'barba', 'img/svc/barba.webp'], [/degrad|disfar|maquin|pezinho/, 'maquina', 'img/svc/degrade.webp'], [/corte|cabelo|social|tesoura/, 'tesoura', 'img/svc/corte.webp']];
function servicosDoCadastro(lista) {
  if (!Array.isArray(lista) || lista.length < 1 || lista.length > 30) throw new ApiInvalido('servicos');
  const usados = {};
  return limparServicos(lista.map((x, i) => {
    const nome = txt(x && x.nome, 60), preco = Number(x && x.preco), dur = parseInt(x && x.duracao, 10);
    if (nome.length < 2) throw new ApiInvalido('servicos');
    if (!(preco >= 0 && preco <= 10000)) throw new ApiInvalido('servicos');
    if (!(dur >= 5 && dur <= 480)) throw new ApiInvalido('servicos');
    let id = slugDe(nome).slice(0, 40) || 's' + i; while (usados[id]) id += '-' + i; usados[id] = 1;
    const n = nome.toLowerCase(), f = FOTO_SVC.find((r) => r[0].test(n));
    return { id, nome, preco, duracao: dur, ordem: i + 1, ativo: true, icone: f ? f[1] : 'tesoura', foto: f ? f[2] : '', descricao: '' };
  }));
}
function horariosDoCadastro(h) {
  if (!h || typeof h !== 'object') throw new ApiInvalido('horarios');
  const out = {}; let abertos = 0;
  for (let i = 0; i < 7; i++) {
    const f = h[i] || h[String(i)];
    if (!f) { out[i] = null; continue; }
    const a = hm2min(f[0]), b = hm2min(f[1]);
    if (a == null || b == null || b - a < 30) throw new ApiInvalido('horarios');
    out[i] = [a, b]; abertos++;
  }
  if (!abertos) throw new ApiInvalido('horarios');
  return limparConfig({ horarios: out, almoco: null, folgas: [], intervalo: 15 });
}
async function cadastroSlug(env, request, url) {
  const ip = ipDe(request);
  if (await contar(env.DB, 'cadslug:ip:' + ip, 600) > LIM_SLUG_10MIN) return erro('limite', 429);
  const pedido = slugDe(url.searchParams.get('s') || '');
  const livre = await slugLivre(env.DB, pedido);
  return json({ ok: true, slug: pedido, livre, sugestao: livre ? pedido : await sugerirSlug(env.DB, url.searchParams.get('nome') || pedido) });
}
async function cadastroEnviar(env, request) {
  const db = env.DB, ip = ipDe(request);
  const c = await lerJSON(request, 400000);
  if (c.site || c.hp) throw new ApiInvalido();                                     // honeypot
  const t = Number(c.t);                                                          // quando o quiz abriu (ms)
  if (!(t > 0) || Date.now() - t < 8000) throw new ApiInvalido('rapido');          // robô preenche em segundos
  if (await ver(db, 'cad:ip:' + ip) >= LIM_CAD_HORA || await ver(db, 'cad:ipd:' + ip) >= LIM_CAD_DIA) throw new ErroApi('limite', 429);
  const plano = c.plano === 'proprio' ? 'proprio' : c.plano === 'basico' ? 'basico' : null;
  if (!plano) throw new ApiInvalido('plano');
  if (!PERIODOS.includes(c.periodo)) throw new ApiInvalido('periodo');
  const nome = txt(c.nome, 60), donoNome = txt(c.donoNome, 60);
  if (nome.length < 2) throw new ApiInvalido('nome');
  if (donoNome.length < 2) throw new ApiInvalido('donoNome');
  const zap = soDigitos(c.whatsapp);
  if (zap.length < 10 || zap.length > 13) throw new ApiInvalido('whatsapp');
  const bairroCidade = txt(c.bairroCidade, 60), endereco = txt(c.endereco, 120);
  if (bairroCidade.length < 3) throw new ApiInvalido('bairroCidade');
  if (endereco.length < 5) throw new ApiInvalido('endereco');
  const slug = String(c.slug || '').trim().toLowerCase();
  if (!slugOk(slug) || SLUGS_RESERVADOS.has(slug)) throw new ApiInvalido('slug');
  const email = String(c.email || '').trim().toLowerCase();
  if (!emailOk(email)) throw new ApiInvalido('email');
  if (!senhaForte(c.senha)) throw new ApiInvalido('senha');
  const nb = parseInt(c.numBarbeiros, 10);
  if (!(nb >= 1 && nb <= 30)) throw new ApiInvalido('numBarbeiros');
  if (c.logo && !logoOk(c.logo)) throw new ApiInvalido('logo');
  const servicos = servicosDoCadastro(c.servicos);
  const config = horariosDoCadastro(c.horarios);
  if (!(await slugLivre(db, slug))) throw new ErroApi('slug-em-uso', 409);
  if (await db.prepare('SELECT 1 FROM usuarios WHERE email = ?').bind(email).first()) throw new ErroApi('email-em-uso', 409);
  const pend = await db.prepare('SELECT COUNT(*) AS n FROM lojas WHERE em_analise = 1').first();
  if (pend && pend.n >= MAX_PENDENTES) throw new ErroApi('fila-cheia', 503);
  // conta a tentativa só depois de passar na validação (erro de digitação não gasta o limite)
  await contar(db, 'cad:ip:' + ip, 3600); await contar(db, 'cad:ipd:' + ip, 86400);
  const primeiro = donoNome.split(' ')[0];
  const dados = dadosLoja({ whatsapp: zap, instagram: c.instagram || '', endereco, bairroCidade, cor: '#151515', equipe: [primeiro] }, { diasAntecedencia: 60 });
  const id = 'l' + idNovo(), h = await hashSenha(c.senha), agora = Date.now();
  const cad = { donoNome, numBarbeiros: nb, enviadoEm: agora, origem: 'cadastro' };
  try {
    await db.batch([
      db.prepare(`INSERT INTO lojas (id, slug, nome, dados, logo, servicos, config, plano, periodo, situacao, teste_ate, criada_em, em_analise, cadastro)
                  VALUES (?,?,?,?,?,?,?,?,?,'teste',NULL,?,1,?)`)
        .bind(id, slug, nome, JSON.stringify(dados), c.logo || '', JSON.stringify(servicos), JSON.stringify(config), plano, c.periodo, agora, JSON.stringify(cad)),
      db.prepare('INSERT INTO usuarios (email, hash, sal, iter, papel, loja_id, criado_em) VALUES (?,?,?,?,?,?,?)')
        .bind(email, h.hash, h.sal, h.iter, 'loja', id, agora)
    ]);
  } catch (e) {
    if (/UNIQUE/i.test(String(e && e.message))) throw new ErroApi('slug-em-uso', 409);   // corrida: outro pegou o mesmo link
    throw e;
  }
  return json({ ok: true, r: { slug, nome, plano, periodo: c.periodo } });
}

/* ===================== roteador ===================== */
function mesmaOrigem(request) {
  // proteção CSRF extra (além do cookie SameSite=Strict): POST só da própria origem
  const o = request.headers.get('Origin');
  if (!o) return true;   // navegadores antigos/fetch same-origin sem Origin
  return o === new URL(request.url).origin;
}
async function lerJSON(request, max = 4000000) {
  const t = request.headers.get('Content-Type') || '';
  if (!t.includes('application/json')) throw new ApiInvalido('content-type');
  const s = await request.text();
  if (s.length > max) throw new ErroApi('grande', 413);
  try { return JSON.parse(s || '{}') || {}; } catch (e) { throw new ApiInvalido('json'); }
}

export async function onRequest(ctx) {
  const { request, env } = ctx;
  try {
    if (!env.DB) return erro('sem-banco', 503, 'Banco de dados ainda não configurado.');
    const url = new URL(request.url);
    const partes = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
    const metodo = request.method;
    // o retorno do "Entrar com Apple" é um POST vindo de appleid.apple.com (protegido pelo state de uso único + id_token assinado)
    const retornoApple = partes[0] === 'cliente' && (partes[1] === 'apple' || partes[1] === 'google') && partes[2] === 'retorno';
    if (metodo === 'POST' && !retornoApple && !mesmaOrigem(request)) return erro('origem', 403);

    /* ----- contas de cliente ----- */
    if (partes[0] === 'cliente') return await rotaCliente(env, request, url, partes, (s) => lojaPorSlug(env.DB, s), situacaoEfetiva);

    /* ----- auth ----- */
    if (partes[0] === 'auth') {
      if (partes[1] === 'entrar' && metodo === 'POST') return await entrar(env, request, await lerJSON(request, 10000));
      if (partes[1] === 'sair' && metodo === 'POST') {
        const tk = lerCookie(request, COOKIE);
        if (tk) await env.DB.prepare('DELETE FROM sessoes WHERE token_hash = ?').bind(await sha256(tk)).run();
        return json({ ok: true }, 200, { 'Set-Cookie': cookieSessao('', 0, https(request)) });
      }
      if (partes[1] === 'eu' && metodo === 'GET') {
        const s = await sessaoDe(env, request);
        if (!s) return json({ ok: true, usuario: null });
        const area = url.searchParams.get('area');
        if (area === 'dono') return json({ ok: true, usuario: s.papel === 'dono' ? { email: s.email, papel: 'dono' } : null });
        let barbeiro = false;
        if (s.papel === 'loja') {
          const l = await env.DB.prepare('SELECT slug FROM lojas WHERE id = ?').bind(s.loja_id).first();
          barbeiro = !!l && l.slug === url.searchParams.get('slug');
        }
        return json({ ok: true, usuario: { email: s.email, papel: s.papel, barbeiro } });
      }
      return erro('rota', 404);
    }

    /* ----- cadastro público ----- */
    if (partes[0] === 'cadastro') {
      if (partes[1] === 'slug' && metodo === 'GET') return await cadastroSlug(env, request, url);
      if (!partes[1] && metodo === 'POST') return await cadastroEnviar(env, request);
      return erro('rota', 404);
    }

    /* ----- público por loja ----- */
    if (partes[0] === 'l') {
      const loja = await lojaPorSlug(env.DB, partes[1]);
      if (!loja) return erro('loja-nao-encontrada', 404);
      const fn = partes[2];
      const bloqueada = await lojaBloqueada(env, loja, PRECOS);
      if (fn === 'versao' && metodo === 'GET') return json({ ok: true, v: loja.versao, situacao: bloqueada ? 'bloqueada' : situacaoEfetiva(loja) });
      const sitPub = situacaoEfetiva(loja);
      if (sitPub === 'pausada' || sitPub === 'analise') return erro(sitPub, 423);
      if (bloqueada) return erro('bloqueada', 423);   // mensalidade vencida há mais de 3 dias
      if (metodo === 'GET') {
        if (fn === 'servicos') return json({ ok: true, r: parse(loja.servicos, []) });
        if (fn === 'config') { const c = parse(loja.config, null); return json({ ok: true, r: c ? Object.assign(c, { existe: true }) : Object.assign(JSON.parse(JSON.stringify(CONFIG_PADRAO)), { existe: false }) }); }
        if (fn === 'produtos') {
          const r = await env.DB.prepare('SELECT id, dados FROM produtos WHERE loja_id = ? ORDER BY ordem').bind(loja.id).all();
          return json({ ok: true, r: r.results.map((p) => Object.assign(parse(p.dados, {}), { id: p.id })).filter((p) => p.ativo !== false) });
        }
        if (fn === 'ocupados') {
          const d = url.searchParams.get('data');
          if (!dataOk(d)) return erro('invalido', 400);
          return json({ ok: true, r: await faixasDoDia(env.DB, loja.id, d) });
        }
      }
      if (fn === 'avaliacoes' || fn === 'avaliar') { const ra = await rotaAvaliacoes(env, request, loja, fn, metodo, lerJSON); if (ra) return ra; }
      if (fn === 'agendar' && metodo === 'POST') {
        const corpo = await lerJSON(request, 5000);
        const cliente = await clienteDaSessao(env, request, loja);   // cliente logado: o agendamento fica na conta dele
        const ag = await criarAgendamento(env, loja, corpo, { ip: ipDe(request), cliente });
        // avisa o celular do barbeiro na hora (Web Push), sem atrasar a resposta
        const aviso = avisarBarbeiro(env, loja, ag).catch((e) => console.warn('[push] barbeiro', e && e.message));
        if (ctx.waitUntil) ctx.waitUntil(aviso); else await aviso;
        // devolve só o necessário para a tela de sucesso
        return json({ ok: true, r: ag });
      }
      return erro('rota', 404);
    }

    /* ----- painel da loja ----- */
    if (partes[0] === 'painel' && metodo === 'POST') {
      const s = await sessaoDe(env, request);
      if (!s || s.papel !== 'loja') return erro('permission-denied', 401);
      const loja = await env.DB.prepare('SELECT * FROM lojas WHERE id = ?').bind(s.loja_id).first();
      // a loja vem da sessão; o cabeçalho só confere que o painel aberto é o da mesma loja
      if (!loja || loja.slug !== request.headers.get('X-Loja')) return erro('permission-denied', 403);
      const corpo = await lerJSON(request);
      const sitPainel = situacaoEfetiva(loja);
      if (sitPainel === 'pausada' || sitPainel === 'analise') return erro(sitPainel, 423);
      // mensalidade: sempre responde (com a loja bloqueada, o painel mostra só a tela de pagamento)
      if (partes[1] === 'cobranca') return json({ ok: true, r: await cobrancaDoPainel(env, loja, PRECOS) });
      const fn = Object.prototype.hasOwnProperty.call(PAINEL, partes[1]) ? PAINEL[partes[1]] : null;
      if (!fn) return erro('rota', 404);
      if (await lojaBloqueada(env, loja, PRECOS)) return erro('bloqueada', 423);
      return json({ ok: true, r: await fn(env, loja, Array.isArray(corpo.args) ? corpo.args : []) });
    }

    /* ----- dono ----- */
    if (partes[0] === 'dono' && metodo === 'POST') {
      const s = await sessaoDe(env, request);
      if (!s || s.papel !== 'dono') return erro('permission-denied', 401);
      const fn = Object.prototype.hasOwnProperty.call(DONO, partes[1]) ? DONO[partes[1]] : null;
      if (!fn) return erro('rota', 404);
      return json({ ok: true, r: await fn(env, await lerJSON(request, 1000000), s) });
    }
    return erro('rota', 404);
  } catch (e) {
    if (e instanceof ErroApi) return erro(e.code, e.status, e.message !== e.code ? e.message : undefined);
    console.error('[api]', e && e.stack || e);
    return erro('interno', 500);
  }
}
