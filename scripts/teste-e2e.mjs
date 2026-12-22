// AEGO Barber · teste de ponta a ponta (Node 22+, sem dependências): roda os handlers REAIS de server/
// contra um SQLite em memória com as migrations. Uso: node scripts/teste-e2e.mjs
// Cobre: cadastro de 2 lojas (A e B) pelo /cadastro, aprovação no /dono/, painel completo de cada barbeiro,
// contas de cliente, cancelamento, mensalidade Pix (fatura, BR Code, bloqueio, confirmação, desfazer, próxima fatura)
// e isolamento entre lojas em todas as rotas.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

/* ---------- relógio controlável (as datas do servidor usam Date.now) ---------- */
const agoraReal = Date.now.bind(Date);
let DESLOCA = 0;
Date.now = () => agoraReal() + DESLOCA;
const DIA = 86400000;

/* ---------- D1 em memória ---------- */
const sq = new DatabaseSync(':memory:');
for (const f of readdirSync(join(RAIZ, 'migrations')).filter((f) => f.endsWith('.sql')).sort()) sq.exec(readFileSync(join(RAIZ, 'migrations', f), 'utf8'));
function stmt(sql) {
  let args = [];
  const o = {
    bind(...a) { args = a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v)); return o; },
    async first() { return sq.prepare(sql).get(...args) ?? null; },
    async all() { return { results: sq.prepare(sql).all(...args) }; },
    async run() {
      const s = sq.prepare(sql);
      if (/RETURNING/i.test(sql)) { const r = s.all(...args); return { meta: { changes: r.length }, results: r }; }
      const r = s.run(...args); return { meta: { changes: Number(r.changes) } };
    }
  };
  return o;
}
const DB = { prepare: stmt, async batch(l) { sq.exec('BEGIN'); try { for (const s of l) await s.run(); sq.exec('COMMIT'); } catch (e) { sq.exec('ROLLBACK'); throw e; } } };
// páginas /b/<slug>/: ASSETS devolve um HTML simples; HTMLRewriter (do Workers) vira passa-direto
globalThis.HTMLRewriter = class { on() { return this; } transform(r) { return r; } };
const ASSETS = { fetch: async (req) => new Response('<!doctype html><title>app</title>' + new URL(req.url).pathname, { headers: { 'Content-Type': 'text/html' } }) };
const PIX = { PIX_CHAVE: 'danielrss139@gmail.com', PIX_NOME: 'DANIEL RICKY S SOARES', PIX_CIDADE: 'SALVADOR' };
const env = { DB, ASSETS, ...PIX };
/* ---------- Web Push: chaves VAPID de teste e serviço de push falso (fcm.googleapis.com) ---------- */
{ const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  const j = await crypto.subtle.exportKey('jwk', par.privateKey), pub = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  env.VAPID_PUBLIC = Buffer.from(pub).toString('base64url'); env.VAPID_PRIVATE_KEY = j.d; }
const ENVIOS = [], RESPOSTA_PUSH = {};   // endpoint -> status forçado (ex.: 410)
const fetchReal = globalThis.fetch;
globalThis.fetch = async (url, op) => {
  const u = String(url && url.url || url);
  if (u.startsWith('https://fcm.googleapis.com/')) {
    ENVIOS.push({ endpoint: u, corpo: new Uint8Array(op.body), headers: op.headers });
    return new Response(null, { status: RESPOSTA_PUSH[u] || 201 });
  }
  return fetchReal(url, op);
};

const { onRequest } = await import(join(RAIZ, 'server/api.js'));
const pagina = (await import(join(RAIZ, 'server/loja-pagina.js'))).onRequest;
const { hashSenha, hoje, addDias } = await import(join(RAIZ, 'server/util.js'));
const { crc16 } = await import(join(RAIZ, 'server/cobranca.js'));

/* ---------- asserts ---------- */
let ok = 0, falhas = 0;
function checa(cond, nome, extra) {
  if (cond) { ok++; } else { falhas++; console.log('  FALHOU:', nome, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); }
}
function secao(t) { console.log('\n# ' + t); }

/* ---------- atores (cada um com seus cookies e IP) ---------- */
class Ator {
  constructor(nome, ip, slug) { this.nome = nome; this.ip = ip; this.slug = slug; this.jar = {}; }
  async req(metodo, caminho, corpo, extra = {}) {
    const h = { 'CF-Connecting-IP': this.ip, Origin: 'https://aego.test', Accept: 'application/json', ...extra };
    if (this.slug && !('X-Loja' in extra)) h['X-Loja'] = this.slug;
    const ck = Object.entries(this.jar).map(([k, v]) => k + '=' + v).join('; '); if (ck) h.Cookie = ck;
    if (corpo !== undefined) h['Content-Type'] = 'application/json';
    const res = await onRequest({ request: new Request('https://aego.test' + caminho, { method: metodo, headers: h, body: corpo !== undefined ? JSON.stringify(corpo) : undefined }), env });
    const sc = res.headers.get('Set-Cookie');
    if (sc) { const m = /^(\w+)=([^;]*)/.exec(sc); if (m) { if (m[2]) this.jar[m[1]] = m[2]; else delete this.jar[m[1]]; } }
    const t = await res.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; }
    return { s: res.status, j };
  }
  painel(fn, ...args) { return this.req('POST', '/api/painel/' + fn, { args }); }
  async pag(slug, arq) {
    const res = await pagina({ request: new Request('https://aego.test/b/' + slug + '/' + arq, { headers: { 'CF-Connecting-IP': this.ip } }), env,
      params: { slug, arquivo: arq ? arq.split('/') : [] } });
    return { s: res.status, t: await res.text() };
  }
}

/* ---------- dono (Daniel) ---------- */
const SENHA_DONO = 'Dono!Teste123';
{ const h = await hashSenha(SENHA_DONO);
  sq.prepare(`INSERT INTO usuarios (email, hash, sal, iter, papel, loja_id, criado_em) VALUES ('dono@aego.test', ?, ?, ?, 'dono', NULL, ?)`).run(h.hash, h.sal, h.iter, Date.now()); }
const dono = new Ator('dono', '10.0.0.1');
async function donoEntra() { const r = await dono.req('POST', '/api/auth/entrar', { email: 'dono@aego.test', senha: SENHA_DONO, area: 'dono' }); checa(r.s === 200, 'dono entra', r); }
await donoEntra();

/* ===================== 1. cadastro das duas lojas ===================== */
secao('cadastro pelo /cadastro (A: Básico mensal, B: Próprio mensal)');
const HOR = { 1: ['09:00', '20:00'], 2: ['09:00', '20:00'], 3: ['09:00', '20:00'], 4: ['09:00', '20:00'], 5: ['09:00', '20:00'], 6: ['09:00', '20:00'], 0: ['09:00', '20:00'] };
const LOJAS = {
  A: { slug: 'barbearia-alfa', nome: 'Barbearia Alfa', email: 'alfa@loja.test', senha: 'Alfa!Senha2026', plano: 'basico', valor: 24.9 },
  B: { slug: 'barbearia-beta', nome: 'Barbearia Beta', email: 'beta@loja.test', senha: 'Beta!Senha2026', plano: 'proprio', valor: 34.99 }
};
const visit = new Ator('visitante', '10.0.0.9');
for (const [k, L] of Object.entries(LOJAS)) {
  const cad = new Ator('cad' + k, '10.0.1.' + (k === 'A' ? 1 : 2));
  const sl = await cad.req('GET', '/api/cadastro/slug?s=' + L.slug + '&nome=' + encodeURIComponent(L.nome));
  checa(sl.j.livre === true, 'slug livre ' + k, sl);
  const r = await cad.req('POST', '/api/cadastro', { t: Date.now() - 20000, plano: L.plano, periodo: 'mensal', nome: L.nome, donoNome: 'Dono ' + k,
    whatsapp: '7199999000' + (k === 'A' ? 1 : 2), bairroCidade: 'Centro · Salvador', endereco: 'Rua ' + k + ', 10', slug: L.slug, email: L.email,
    senha: L.senha, numBarbeiros: 2, servicos: [{ nome: 'Corte', preco: 40, duracao: 30 }, { nome: 'Barba', preco: 30, duracao: 30 }], horarios: HOR });
  checa(r.s === 200 && r.j.ok, 'cadastro ' + k, r);
}
const dup = await new Ator('x', '10.0.1.3').req('POST', '/api/cadastro', { t: Date.now() - 20000, plano: 'basico', periodo: 'mensal', nome: 'Outra', donoNome: 'Fulano',
  whatsapp: '71999990009', bairroCidade: 'Centro · Salvador', endereco: 'Rua X, 1', slug: LOJAS.A.slug, email: 'outra@loja.test', senha: 'Outra!Senha2026', numBarbeiros: 1,
  servicos: [{ nome: 'Corte', preco: 40, duracao: 30 }], horarios: HOR });
checa(dup.s === 409, 'slug de A não pode ser usado por outra loja', dup);
// v52: link ao vivo (tela inicial e cadastro) usa a mesma regra do servidor e mostra a sugestão quando o link já existe
const lv = await new Ator('lv', '10.0.1.9').req('GET', '/api/cadastro/slug?s=' + encodeURIComponent('Barbearia São João') + '&nome=' + encodeURIComponent('Barbearia São João'));
checa(lv.j.ok && lv.j.slug === 'barbearia-sao-joao' && lv.j.livre === true, 'link ao vivo: "Barbearia São João" vira barbearia-sao-joao', lv);
const lv2 = await new Ator('lv', '10.0.1.9').req('GET', '/api/cadastro/slug?s=' + LOJAS.A.slug + '&nome=' + encodeURIComponent(LOJAS.A.nome));
checa(lv2.j.livre === false && lv2.j.sugestao === LOJAS.A.slug + '-2', 'link ao vivo: link em uso sugere -2', lv2);
checa((await visit.req('GET', '/api/l/' + LOJAS.A.slug + '/servicos')).s === 423, 'loja em análise: agenda fechada');
checa((await visit.pag(LOJAS.A.slug, '')).t.includes('em análise'), 'página em análise');

secao('dono aprova as duas');
let lst = await dono.req('POST', '/api/dono/lojas', {});
checa(lst.s === 200 && lst.j.r.lojas.filter((l) => l.emAnalise).length === 2, 'duas lojas em análise', lst);
for (const k of ['A', 'B']) {
  const l = lst.j.r.lojas.find((x) => x.slug === LOJAS[k].slug); LOJAS[k].id = l.id;
  const ap = await dono.req('POST', '/api/dono/aprovar', { id: l.id });
  checa(ap.s === 200 && ap.j.r.situacaoEfetiva === 'ativa', 'aprovar ' + k, ap);
}

/* ===================== 2. barbeiros usam o painel ===================== */
const barb = { A: new Ator('barbA', '10.0.2.1', LOJAS.A.slug), B: new Ator('barbB', '10.0.2.2', LOJAS.B.slug) };
async function entraBarbeiro(k) {
  const r = await barb[k].req('POST', '/api/auth/entrar', { email: LOJAS[k].email, senha: LOJAS[k].senha, area: 'loja', slug: LOJAS[k].slug });
  checa(r.s === 200, 'barbeiro ' + k + ' entra', r);
}
const amanha = addDias(hoje(), 1);
const IDS = { A: {}, B: {} };
for (const k of ['A', 'B']) {
  secao('painel da loja ' + k);
  const b = barb[k];
  const errado = await b.req('POST', '/api/auth/entrar', { email: LOJAS[k].email, senha: LOJAS[k].senha, area: 'loja', slug: LOJAS[k === 'A' ? 'B' : 'A'].slug });
  checa(errado.s === 401, 'login de ' + k + ' no painel da outra loja é recusado', errado);
  await entraBarbeiro(k);
  const eu = await b.req('GET', '/api/auth/eu?area=loja&slug=' + LOJAS[k].slug);
  checa(eu.j.usuario && eu.j.usuario.barbeiro === true, 'sessão ' + k, eu);
  checa((await b.painel('primeiraConfiguracao')).s === 200, 'primeiraConfiguracao ' + k);
  const sv = await b.req('GET', '/api/l/' + LOJAS[k].slug + '/servicos');
  checa(sv.j.r.length === 2, 'serviços do cadastro ' + k, sv);
  const novos = sv.j.r.concat([{ id: 'sobrancelha', nome: 'Sobrancelha ' + k, preco: 15, duracao: 15 }]);
  checa((await b.painel('salvarServicos', novos)).s === 200, 'salvarServicos ' + k);
  const cfg = { horarios: { 0: [480, 1320], 1: [480, 1320], 2: [480, 1320], 3: [480, 1320], 4: [480, 1320], 5: [480, 1320], 6: [480, 1320] }, almoco: [720, 780], folgas: [], intervalo: 15,
    equipe: [{ id: 'b1', nome: 'Rui ' + k }, { id: 'b2', nome: 'Téo ' + k }] };
  checa((await b.painel('salvarConfig', cfg)).s === 200, 'salvarConfig (horários + barbeiros) ' + k);
  const c2 = await b.req('GET', '/api/l/' + LOJAS[k].slug + '/config');
  checa(c2.j.r.equipe && c2.j.r.equipe[0].nome === 'Rui ' + k && c2.j.r.almoco[0] === 720, 'config salva ' + k, c2);
  const ag = await b.painel('criarAgendamento', { nome: 'Cliente Balcão ' + k, telefone: '7198888000' + (k === 'A' ? 1 : 2), servicoId: 'corte', data: amanha, inicio: 600, origem: 'painel' });
  checa(ag.s === 200 && ag.j.r.id, 'criarAgendamento ' + k, ag); IDS[k].ag = ag.j.r.id;
  const conflito = await b.painel('criarAgendamento', { nome: 'Outro', servicoId: 'corte', data: amanha, inicio: 600 });
  checa(conflito.s === 409, 'horário ocupado ' + k, conflito);
  const at = await b.painel('atualizarAgendamento', IDS[k].ag, { inicio: 660 });
  checa(at.s === 200 && at.j.r.inicio === 660, 'atualizarAgendamento ' + k, at);
  checa((await b.painel('marcarAtendido', IDS[k].ag)).s === 200, 'marcarAtendido ' + k);
  const cortes = await b.painel('cortes', addDias(hoje(), -1), addDias(hoje(), 3));
  checa(cortes.j.r.length === 1, 'corte lançado ' + k, cortes);
  checa((await b.painel('desfazerStatus', IDS[k].ag)).s === 200, 'desfazerStatus ' + k);
  const ag2 = await b.painel('criarAgendamento', { nome: 'Para apagar ' + k, servicoId: 'barba', data: amanha, inicio: 900 });
  IDS[k].ag2 = ag2.j.r.id;
  const sa = await b.painel('addSaida', { data: hoje(), descricao: 'Lâminas ' + k, valor: 12.5 });
  checa(sa.s === 200, 'addSaida ' + k, sa); IDS[k].saida = sa.j.r.id;
  const pr = await b.painel('salvarProduto', { nome: 'Pomada ' + k, preco: 30, estoque: 5, ativo: true });
  checa(pr.s === 200 && pr.j.r.id, 'salvarProduto ' + k, pr); IDS[k].prod = pr.j.r.id;
  const pr2 = await b.painel('salvarProduto', { nome: 'Óleo ' + k, preco: 20, estoque: 2 }); IDS[k].prod2 = pr2.j.r.id;
  const vd = await b.painel('venderProduto', IDS[k].prod, 2, 'pix');
  checa(vd.s === 200 && vd.j.r.valor === 60, 'venderProduto ' + k, vd); IDS[k].venda = vd.j.r.id;
  const pl = await b.painel('produtos');
  checa(pl.j.r.find((p) => p.id === IDS[k].prod).estoque === 3, 'estoque baixou ' + k, pl);
  const pub = await visit.req('GET', '/api/l/' + LOJAS[k].slug + '/produtos');
  checa(pub.s === 200 && pub.j.r.length === 2, 'produtos públicos ' + k, pub);
}

/* ===================== 2b. v80 · Sua barbearia (site) ===================== */
secao('v80 · Sua barbearia: progresso, frase, ano, clientes, álbum');
{
  const b = barb.A, PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  let r = await b.painel('barbearia');
  checa(r.s === 200 && r.j.r.progresso.total === 6 && r.j.r.progresso.itens.endereco && r.j.r.progresso.itens.whatsapp && !r.j.r.progresso.itens.frase, 'progresso inicial (endereço e WhatsApp do cadastro já contam)', r);
  let cfgJs = (await visit.pag(LOJAS.A.slug, 'loja.config.js')).t;
  checa(/"site":\{\}/.test(cfgJs), 'site vazio no loja.config.js antes de preencher', cfgJs.slice(0, 200));
  r = await b.painel('salvarBarbearia', { frase: 'Tradição na navalha', anoFundacao: new Date().getFullYear() - 8, clientes: '12.500' });
  checa(r.s === 200 && r.j.r.frase === 'Tradição na navalha' && r.j.r.clientes === 12500 && r.j.r.progresso.feitos === 5, 'salvar frase, ano e clientes', r);
  checa((await b.painel('salvarBarbearia', { anoFundacao: 1800 })).s === 400, 'ano inválido recusado');
  checa((await b.painel('salvarBarbearia', { whatsapp: '123' })).s === 400, 'WhatsApp inválido recusado');
  r = await b.painel('salvarFotoAlbum', PNG);
  checa(r.s === 200 && r.j.r.album.length === 1 && r.j.r.progresso.feitos === 6, 'foto no álbum, 100%', r);
  checa((await b.painel('salvarFotoAlbum', 'data:text/html;base64,PGI+')).s === 400, 'foto que não é imagem recusada');
  cfgJs = (await visit.pag(LOJAS.A.slug, 'loja.config.js')).t;
  checa(cfgJs.includes('"frase":"Tradição na navalha"') && cfgJs.includes('"anos":8') && cfgJs.includes('"clientes":12500') && cfgJs.includes('album-0.img'), 'loja.config.js leva o site preenchido', cfgJs.slice(0, 600));
  const img = await pagina({ request: new Request('https://aego.test/b/' + LOJAS.A.slug + '/album-0.img'), env, params: { slug: LOJAS.A.slug, arquivo: ['album-0.img'] } });
  checa(img.status === 200 && img.headers.get('Content-Type') === 'image/png', 'foto do álbum servida', img.status);
  const imgB = await pagina({ request: new Request('https://aego.test/b/' + LOJAS.B.slug + '/album-0.img'), env, params: { slug: LOJAS.B.slug, arquivo: ['album-0.img'] } });
  checa(imgB.status === 404, 'álbum de A não aparece em B', imgB.status);
  checa((await barb.B.painel('barbearia')).j.r.frase === '', 'B não vê a frase de A');
  for (let i = 0; i < 5; i++) await b.painel('salvarFotoAlbum', PNG);
  const cheio = await b.painel('salvarFotoAlbum', PNG);
  checa(cheio.s === 400 && cheio.j.erro === 'album-cheio', 'álbum limitado a 6 fotos', cheio);
  r = await b.painel('removerFotoAlbum', 0);
  checa(r.s === 200 && r.j.r.album.length === 5 && !r.j.r.album.some((a) => a.n === 0), 'remover foto', r);
  r = await b.painel('salvarFotoAlbum', PNG);
  checa(r.s === 200 && r.j.r.album.some((a) => a.n === 0), 'nova foto reaproveita o espaço livre', r);
  checa((await visit.req('POST', '/api/painel/salvarBarbearia', { args: [{ frase: 'x' }] }, { 'X-Loja': LOJAS.A.slug })).s === 401, 'sem login não salva');
}

/* ===================== 3. clientes ===================== */
const cli = { A: new Ator('cliA', '10.0.3.1', LOJAS.A.slug), B: new Ator('cliB', '10.0.3.2', LOJAS.B.slug) };
for (const k of ['A', 'B']) {
  secao('cliente da loja ' + k);
  const c = cli[k];
  const cad = await c.req('POST', '/api/cliente/cadastro', { nome: 'Zé ' + k, email: 'ze@cliente.test', telefone: '7199123400' + (k === 'A' ? 1 : 2), senha: 'senha1234' });
  checa(cad.s === 200, 'cliente se cadastra em ' + k + ' (mesmo e-mail nas duas lojas é permitido: contas separadas)', cad);
  const ag = await c.req('POST', '/api/l/' + LOJAS[k].slug + '/agendar', { nome: 'Zé ' + k, telefone: '7199123400' + (k === 'A' ? 1 : 2), servicoId: 'corte', data: amanha, inicio: 1020 });
  checa(ag.s === 200, 'cliente agenda em ' + k, ag); IDS[k].agCli = ag.j.r.id;
  const l = await c.req('GET', '/api/cliente/agendamentos');
  checa(l.j.r.lista.length === 1 && l.j.r.lista[0].podeCancelar, 'cliente vê o próprio agendamento ' + k, l);
  const anon = await visit.req('POST', '/api/l/' + LOJAS[k].slug + '/agendar', { nome: 'Anônimo ' + k, telefone: '7197777000' + (k === 'A' ? 1 : 2), servicoId: 'barba', data: amanha, inicio: 1080 });
  checa(anon.s === 200, 'agendamento anônimo ' + k, anon);
}
secao('isolamento de contas de cliente');
{
  const a = cli.A;
  const euB = await a.req('GET', '/api/cliente/eu', undefined, { 'X-Loja': LOJAS.B.slug });
  checa(euB.j.r === null, 'cookie do cliente de A não vale em B (eu)', euB);
  const lsB = await a.req('GET', '/api/cliente/agendamentos', undefined, { 'X-Loja': LOJAS.B.slug });
  checa(lsB.s === 401, 'cookie do cliente de A não lista agendamentos de B', lsB);
  const lsB2 = await a.req('GET', '/api/cliente/agendamentos?slug=' + LOJAS.B.slug, undefined, { 'X-Loja': LOJAS.A.slug });
  checa(lsB2.s === 401, '?slug=B com cookie de A também não', lsB2);
  const cancB = await a.req('POST', '/api/cliente/agendamentos/' + IDS.B.agCli + '/cancelar', {}, { 'X-Loja': LOJAS.B.slug });
  checa(cancB.s === 401, 'cliente de A não cancela agendamento de B', cancB);
  const cancB2 = await a.req('POST', '/api/cliente/agendamentos/' + IDS.B.agCli + '/cancelar', {});
  checa(cancB2.s === 404, 'cliente de A não cancela id de B pela própria loja', cancB2);
  const agB = await a.req('POST', '/api/l/' + LOJAS.B.slug + '/agendar', { nome: 'Zé A em B', telefone: '71991234009', servicoId: 'barba', data: amanha, inicio: 1140 }, { 'X-Loja': LOJAS.B.slug });
  const doB = sq.prepare('SELECT cliente_id FROM agendamentos WHERE loja_id = ? AND id = ?').get(LOJAS.B.id, agB.j.r.id);
  checa(agB.s === 200 && doB.cliente_id === null, 'agendar em B com cookie de cliente de A não liga a conta de A', doB);
  const loginB = await new Ator('x', '10.0.3.9', LOJAS.B.slug).req('POST', '/api/cliente/login', { email: 'ze@cliente.test', senha: 'senhaerrada1' });
  checa(loginB.s === 401, 'senha errada em B recusada', loginB);
  // conta só de A: e-mail que não existe em B
  await a.req('POST', '/api/cliente/sair', {});
  await a.req('POST', '/api/cliente/cadastro', { nome: 'Só em A', email: 'soa@cliente.test', senha: 'senha1234' });
  const soA = await new Ator('y', '10.0.3.8', LOJAS.B.slug).req('POST', '/api/cliente/login', { email: 'soa@cliente.test', senha: 'senha1234' });
  checa(soA.s === 401, 'conta criada em A não entra em B', soA);
  // cookie de cliente usado como cookie do painel
  const fake = new Ator('fake', '10.0.3.7', LOJAS.A.slug); fake.jar.aego_s = a.jar.aego_c;
  const p = await fake.painel('agendamentos');
  checa(p.s === 401, 'cookie de cliente não abre o painel', p);
  const eu = await fake.req('GET', '/api/auth/eu?area=loja&slug=' + LOJAS.A.slug);
  checa(eu.j.usuario === null, 'cookie de cliente não vira sessão do painel em /auth/eu', eu);
  // e o contrário: cookie do barbeiro como cookie de cliente
  const fake2 = new Ator('fake2', '10.0.3.6', LOJAS.A.slug); fake2.jar.aego_c = barb.A.jar.aego_s;
  checa((await fake2.req('GET', '/api/cliente/eu')).j.r === null, 'cookie do barbeiro não vira conta de cliente');
  await a.req('POST', '/api/cliente/login', { email: 'ze@cliente.test', senha: 'senha1234' });
  const canc = await a.req('POST', '/api/cliente/agendamentos/' + IDS.A.agCli + '/cancelar', {});
  checa(canc.s === 200 && canc.j.r.status === 'cancelado', 'cliente de A cancela o próprio', canc);
  checa(sq.prepare('SELECT status FROM agendamentos WHERE id = ?').get(IDS.B.agCli).status === 'marcado', 'agendamento do cliente de B intacto');
}

/* ===================== 3a. notificações (Web Push) ===================== */
secao('notificações: inscrição só na própria loja/sessão, aviso ao barbeiro, lembrete de 30 min');
{
  const P = await import(join(RAIZ, 'server/push.js'));
  const enc = new TextEncoder(), dec = new TextDecoder();
  async function hmac(k, d) { const c = await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return new Uint8Array(await crypto.subtle.sign('HMAC', c, d)); }
  async function hkdf(sl, ikm, info, n) { const prk = await hmac(sl, ikm); const i = new Uint8Array(info.length + 1); i.set(info); i[info.length] = 1; return (await hmac(prk, i)).slice(0, n); }
  const junta = (...p) => { const r = new Uint8Array(p.reduce((t, x) => t + x.length, 0)); let o = 0; for (const x of p) { r.set(x, o); o += x.length; } return r; };
  const SUBS = {};
  async function novaSub(nome) {
    const k = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const pub = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)), auth = crypto.getRandomValues(new Uint8Array(16));
    const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/' + nome, keys: { p256dh: P.b64u(pub), auth: P.b64u(auth) } };
    SUBS[sub.endpoint] = { priv: k.privateKey, pub, auth };
    return sub;
  }
  async function abrir(envio) {   // decifra como o navegador
    const c = envio.corpo, sal = c.slice(0, 16), n = c[20], as = c.slice(21, 21 + n), cif = c.slice(21 + n), k = SUBS[envio.endpoint];
    const ak = await crypto.subtle.importKey('raw', as, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: ak }, k.priv, 256));
    const ikm = await hkdf(k.auth, ecdh, junta(enc.encode('WebPush: info\0'), k.pub, as), 32);
    const cek = await hkdf(sal, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(sal, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
    const claro = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), cif));
    return JSON.parse(dec.decode(claro.slice(0, claro.lastIndexOf(2))));
  }
  const conta = (w, ...a) => sq.prepare('SELECT COUNT(*) n FROM push_inscricoes WHERE ' + w).get(...a).n;
  const idLoja = (k) => sq.prepare('SELECT id FROM lojas WHERE slug = ?').get(LOJAS[k].slug).id;
  const LA = idLoja('A'), LB = idLoja('B');

  // barbeiro
  const sBA = await novaSub('barbA'), sBB = await novaSub('barbB');
  checa((await barb.A.painel('pushInscrever', sBA)).s === 200 && conta('loja_id = ? AND barbeiro = 1 AND endpoint = ?', LA, sBA.endpoint) === 1, 'barbeiro A inscreve o aparelho na loja A');
  checa((await barb.B.painel('pushInscrever', sBB)).s === 200 && conta('loja_id = ? AND barbeiro = 1', LB) === 1, 'barbeiro B inscreve na loja B');
  const cruz = await barb.A.req('POST', '/api/painel/pushInscrever', { args: [await novaSub('barbAemB')] }, { 'X-Loja': LOJAS.B.slug });
  checa(cruz.s === 403 && conta('endpoint LIKE ?', '%barbAemB') === 0, 'barbeiro A não inscreve aparelho na loja B', cruz);
  const semSessao = await new Ator('anon', '10.0.4.1', LOJAS.A.slug).painel('pushInscrever', await novaSub('anonBarb'));
  checa(semSessao.s === 401 && conta('endpoint LIKE ?', '%anonBarb') === 0, 'sem login de barbeiro: 401', semSessao);
  const cliComoBarb = new Ator('cb', '10.0.4.2', LOJAS.A.slug); cliComoBarb.jar.aego_s = cli.A.jar.aego_c;
  checa((await cliComoBarb.painel('pushInscrever', await novaSub('cliBarb'))).s === 401, 'cookie de cliente não inscreve como barbeiro');
  const mal = await barb.A.painel('pushInscrever', { endpoint: 'https://evil.example.com/x', keys: sBA.keys });
  checa(mal.s === 400, 'endpoint fora dos serviços de push: 400', mal);
  checa((await barb.A.painel('pushInscrever', sBA)).s === 200 && conta('endpoint = ?', sBA.endpoint) === 1, 'reinscrever o mesmo aparelho não duplica');

  // cliente logado
  const sCB = await novaSub('cliB'), sCA = await novaSub('cliA');
  const cB = await cli.B.req('POST', '/api/cliente/push', { sub: sCB });
  const idCliB = sq.prepare(`SELECT cliente_id FROM agendamentos WHERE id = ?`).get(IDS.B.agCli).cliente_id;
  checa(cB.s === 200 && cB.j.r.conta === true && conta('loja_id = ? AND cliente_id = ? AND endpoint = ?', LB, idCliB, sCB.endpoint) === 1, 'cliente de B inscreve a conta dele em B', cB);
  const cA = await cli.A.req('POST', '/api/cliente/push', { sub: sCA });
  const idCliA = sq.prepare(`SELECT id FROM clientes WHERE loja_id = ? AND email = 'ze@cliente.test'`).get(LA).id;
  checa(cA.s === 200 && conta('loja_id = ? AND cliente_id = ?', LA, idCliA) === 1, 'cliente de A inscreve a conta dele em A');
  const aEmB = await cli.A.req('POST', '/api/cliente/push', { sub: await novaSub('cliAemB') }, { 'X-Loja': LOJAS.B.slug });
  checa(aEmB.s === 403 && conta('endpoint LIKE ?', '%cliAemB') === 0, 'cookie de cliente de A não inscreve nada em B', aEmB);

  // cliente sem conta: só o próprio horário (id + WhatsApp)
  const anon = new Ator('anonCli', '10.0.4.3', LOJAS.A.slug);
  let agAnon = null;
  for (let t = 540; t <= 1140 && !agAnon; t += 30) {
    const r = await anon.req('POST', '/api/l/' + LOJAS.A.slug + '/agendar', { nome: 'Lia Sem Conta', telefone: '71988887777', servicoId: 'corte', data: amanha, inicio: t });
    if (r.s === 200) agAnon = r.j.r;
  }
  checa(!!agAnon, 'cliente sem conta agenda em A');
  const envBarb = ENVIOS.filter((e) => e.endpoint === sBA.endpoint);
  checa(envBarb.length === 1 && ENVIOS.every((e) => e.endpoint !== sBB.endpoint), 'novo horário em A avisa só o barbeiro de A', ENVIOS.map((e) => e.endpoint));
  const msgB = await abrir(envBarb[0]);
  checa(msgB.title === 'Novo horário' && msgB.body.includes('Lia Sem Conta') && msgB.url === '/b/' + LOJAS.A.slug + '/painel.html', 'aviso do barbeiro decifrado', msgB);
  checa(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/.test(envBarb[0].headers.Authorization) && envBarb[0].headers['Content-Encoding'] === 'aes128gcm', 'cabeçalhos VAPID + aes128gcm');
  const nEnv = ENVIOS.length;
  await barb.A.painel('criarAgendamento', { nome: 'Do Balcão', telefone: '', servicoId: 'barba', data: addDias(hoje(), 3), inicio: 600 });
  checa(ENVIOS.length === nEnv, 'horário lançado pelo próprio barbeiro não gera aviso');
  const sAnon = await novaSub('anon');
  const errTel = await anon.req('POST', '/api/cliente/push', { sub: sAnon, agendamentoId: agAnon.id, telefone: '71900000000' });
  checa(errTel.s === 403, 'sem conta: WhatsApp errado recusado', errTel);
  const outraLoja = await anon.req('POST', '/api/cliente/push', { sub: sAnon, agendamentoId: agAnon.id, telefone: '71988887777' }, { 'X-Loja': LOJAS.B.slug });
  checa(outraLoja.s === 403, 'sem conta: id de A usado em B recusado', outraLoja);
  const deConta = await anon.req('POST', '/api/cliente/push', { sub: sAnon, agendamentoId: IDS.B.agCli, telefone: '71991234002' }, { 'X-Loja': LOJAS.B.slug });
  checa(deConta.s === 403, 'sem conta: horário que é de uma conta recusado', deConta);
  const okAnon = await anon.req('POST', '/api/cliente/push', { sub: sAnon, agendamentoId: agAnon.id, telefone: '(71) 98888-7777' });
  checa(okAnon.s === 200 && okAnon.j.r.conta === false && conta('loja_id = ? AND agendamento_id = ? AND cliente_id IS NULL', LA, agAnon.id) === 1, 'sem conta: inscreve só aquele horário', okAnon);

  // lembrete: só os horários certos
  const agora = Date.now();
  const alvo = (min) => { const m = Math.floor((agora - 180 * 60000) / 60000) + min; return { data: new Date(m * 60000).toISOString().slice(0, 10), inicio: ((m % 1440) + 1440) % 1440 }; };
  const ins = (lojaId, id, quando, extra = {}) => sq.prepare(`INSERT INTO agendamentos (loja_id, id, nome, telefone, duracao, data, inicio, fim, status, criado_em, cliente_id, lembrete_enviado)
    VALUES (?, ?, 'Teste', '71900000000', 30, ?, ?, ?, ?, ?, ?, ?)`).run(lojaId, id, quando.data, quando.inicio, quando.inicio + 30, extra.status || 'marcado', agora, extra.cli || null, extra.lembrado || null);
  const t30 = alvo(30);
  ins(LB, 'lm-cliB', t30, { cli: idCliB });                       // conta de B inscrita -> SIM
  sq.prepare('UPDATE agendamentos SET data = ?, inicio = ?, fim = ? WHERE loja_id = ? AND id = ?').run(t30.data, t30.inicio, t30.inicio + 30, LA, agAnon.id);   // sem conta inscrito -> SIM
  ins(LA, 'lm-cancel', t30, { cli: idCliA, status: 'cancelado' }); // cancelado -> não
  ins(LA, 'lm-faltou', t30, { cli: idCliA, status: 'faltou' });    // faltou -> não
  ins(LA, 'lm-cedo', alvo(50), { cli: idCliA });                   // 50 min -> não (ainda)
  ins(LA, 'lm-tarde', alvo(15), { cli: idCliA });                  // 15 min -> não (passou a janela)
  ins(LA, 'lm-semsub', t30, {});                                   // ninguém inscrito -> não
  ins(LA, 'lm-ja', t30, { cli: idCliA, lembrado: agora - 60000 }); // já avisado -> não
  ins(LB, 'lm-cruz', t30, { cli: idCliA });                        // id de cliente de A num horário de B -> não
  ins(LA, 'lm-limite', alvo(25), { cli: idCliA });                 // borda: 25 min -> SIM
  const pend = (await P.lembretesPendentes(DB, agora)).map((r) => r.id).sort();
  const esperado = ['lm-cliB', 'lm-limite', agAnon.id].sort();
  checa(JSON.stringify(pend) === JSON.stringify(esperado), 'consulta do lembrete pega só os horários certos', { pend, esperado });
  RESPOSTA_PUSH[sAnon.endpoint] = 410;                             // aparelho que saiu: some da tabela
  const n0 = ENVIOS.length;
  const r1 = await P.enviarLembretes(env, agora);
  const novos = ENVIOS.slice(n0);
  checa(r1.pendentes === 3 && r1.enviados === 2 && novos.length === 3, 'cron envia 3 lembretes (1 recusado com 410)', { r1, n: novos.length });
  const mB = await abrir(novos.find((e) => e.endpoint === sCB.endpoint));
  const hh = String(Math.floor(t30.inicio / 60)).padStart(2, '0') + ':' + String(t30.inicio % 60).padStart(2, '0');
  checa(mB.title === LOJAS.B.nome && mB.body === 'Seu horário na ' + LOJAS.B.nome + ' é às ' + hh && mB.url === '/b/' + LOJAS.B.slug + '/conta.html', 'texto do lembrete (cliente de B)', mB);
  checa(novos.every((e) => e.endpoint !== sBA.endpoint && e.endpoint !== sBB.endpoint), 'lembrete não vai para aparelhos de barbeiro');
  checa(conta('endpoint = ?', sAnon.endpoint) === 0, 'inscrição 410 apagada');
  checa(sq.prepare(`SELECT COUNT(*) n FROM agendamentos WHERE lembrete_enviado IS NOT NULL AND id IN ('lm-cliB', 'lm-limite', ?)`).get(agAnon.id).n === 3, 'lembrete_enviado marcado');
  checa((await P.enviarLembretes(env, agora + 5 * 60000)).pendentes === 0, 'próxima rodada (5 min depois) não repete');
  await barb.B.painel('atualizarAgendamento', 'lm-cliB', { inicio: t30.inicio + 60 > 1435 ? t30.inicio - 60 : t30.inicio + 60 });
  checa(sq.prepare(`SELECT lembrete_enviado FROM agendamentos WHERE loja_id = ? AND id = 'lm-cliB'`).get(LB).lembrete_enviado === null, 'remarcar zera o lembrete');
  delete env.VAPID_PRIVATE_KEY;
  checa((await P.enviarLembretes(env, agora)).pendentes === 0 && (await barb.A.painel('pushInscrever', sBA)).s === 404, 'sem chave VAPID: push desligado sem erro');
  const cfgSem = await new Ator('c', '10.0.4.9').pag(LOJAS.A.slug, 'loja.config.js');
  checa(/"vapid":""/.test(cfgSem.t), 'sem chave: loja.config.js sem vapid');
  env.VAPID_PRIVATE_KEY = (await crypto.subtle.exportKey('jwk', (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])).privateKey)).d;
  const cfgCom = await new Ator('c', '10.0.4.9').pag(LOJAS.A.slug, 'loja.config.js');
  checa(cfgCom.t.includes('"vapid":"' + env.VAPID_PUBLIC + '"'), 'loja.config.js leva a chave pública VAPID');
  const man = JSON.parse((await new Ator('c', '10.0.4.9').pag(LOJAS.A.slug, 'manifest.json')).t);
  const manC = JSON.parse((await new Ator('c', '10.0.4.9').pag(LOJAS.A.slug, 'manifest-cliente.json')).t);
  checa(man.name === LOJAS.A.nome + ' · Painel' && man.start_url === 'painel.html' && man.scope === './' && manC.name === LOJAS.A.nome && manC.start_url === './' &&
    manC.icons.some((i) => i.purpose === 'maskable') && man.background_color === '#acaaa6', 'manifests da loja: nome, start_url/scope e ícones', [man, manC]);
  // limpeza: horários artificiais não atrapalham o resto
  sq.prepare(`DELETE FROM agendamentos WHERE id LIKE 'lm-%'`).run();
  checa(conta('cliente_id = ?', idCliA) === 1, 'inscrição do cliente de A segue só na loja A');
}

/* ===================== 3b. avaliações reais ===================== */
secao('avaliações: só cliente com conta e atendimento passado, isoladas por loja');
{
  const urlA = '/api/l/' + LOJAS.A.slug, urlB = '/api/l/' + LOJAS.B.slug, ontem = addDias(hoje(), -1);
  const semConta = await visit.req('POST', urlA + '/avaliar', { estrelas: 5, texto: 'fake' });
  checa(semConta.s === 401, 'avaliar sem conta: 401', semConta);
  const cookieAemB = await cli.A.req('POST', urlB + '/avaliar', { estrelas: 1, texto: 'sabotagem' }, { 'X-Loja': LOJAS.B.slug });
  checa(cookieAemB.s === 401, 'cookie de cliente de A avaliando B: 401', cookieAemB);
  const semAtend = await cli.A.req('POST', urlA + '/avaliar', { estrelas: 5, texto: 'antes de ir' });
  checa(semAtend.s === 403, 'sem atendimento passado (só um cancelado): 403', semAtend);
  const futuroB = await cli.B.req('POST', urlB + '/avaliar', { estrelas: 5 });
  checa(futuroB.s === 403, 'agendamento ainda no futuro não conta: 403', futuroB);
  checa((await cli.A.req('GET', urlA + '/avaliacoes')).j.r.podeAvaliar === false, 'podeAvaliar falso antes do atendimento');
  // A foi atendido ontem; B também
  sq.prepare(`UPDATE agendamentos SET status = 'atendido', data = ? WHERE id = ?`).run(ontem, IDS.A.agCli);
  sq.prepare(`UPDATE agendamentos SET data = ? WHERE id = ?`).run(ontem, IDS.B.agCli);
  checa((await cli.A.req('GET', urlA + '/avaliacoes')).j.r.podeAvaliar === true, 'podeAvaliar verdadeiro depois do atendimento');
  const ruim = await cli.A.req('POST', urlA + '/avaliar', { estrelas: 7 });
  checa(ruim.s === 400, 'estrelas fora de 1-5: 400', ruim);
  const av1 = await cli.A.req('POST', urlA + '/avaliar', { estrelas: 5, texto: 'Corte <b>top</b>' + 'x'.repeat(700) });
  checa(av1.s === 200 && av1.j.r.minha.nome === 'Zé A.' && av1.j.r.minha.texto.length === 500 && !/[<>]/.test(av1.j.r.minha.texto), 'cliente de A avalia (nome curto, texto limpo e cortado)', av1);
  const av2 = await cli.A.req('POST', urlA + '/avaliar', { estrelas: 4, texto: 'Mudei de ideia' });
  checa(av2.s === 200 && av2.j.r.total === 1 && av2.j.r.media === 4, 'editar substitui (continua 1)', av2);
  const avB = await cli.B.req('POST', urlB + '/avaliar', { estrelas: 2, texto: 'Avaliação de B' });
  checa(avB.s === 200, 'cliente de B avalia B', avB);
  const pubA = (await visit.req('GET', urlA + '/avaliacoes')).j.r, pubB = (await visit.req('GET', urlB + '/avaliacoes')).j.r;
  checa(pubA.total === 1 && pubA.lista.length === 1 && pubA.lista[0].texto === 'Mudei de ideia' && pubA.minha === null && pubA.podeAvaliar === false, 'público de A: só a de A', pubA);
  checa(pubB.total === 1 && pubB.lista.every((x) => x.texto === 'Avaliação de B'), 'avaliação de A não aparece em B', pubB);
  checa(!('cliente_id' in pubA.lista[0]) && !('oculta' in pubA.lista[0]), 'público não expõe cliente_id nem oculta', pubA.lista[0]);
  // painel
  const pA = (await barb.A.painel('avaliacoes')).j.r, pB = (await barb.B.painel('avaliacoes')).j.r;
  checa(pA.length === 1 && pA[0].texto === 'Mudei de ideia', 'painel A lista só as de A', pA);
  const hackB = await barb.A.painel('ocultarAvaliacao', pB[0].id, true);
  checa(hackB.s === 404, 'barbeiro A ocultando avaliação de B: 404', hackB);
  checa((await visit.req('GET', urlB + '/avaliacoes')).j.r.total === 1, 'avaliação de B continua visível');
  checa((await barb.A.painel('ocultarAvaliacao', pA[0].id, true)).s === 200, 'barbeiro A oculta a própria');
  checa((await visit.req('GET', urlA + '/avaliacoes')).j.r.total === 0, 'oculta some do público');
  await cli.A.req('POST', urlA + '/avaliar', { estrelas: 5, texto: 'Editando para reaparecer' });
  checa((await visit.req('GET', urlA + '/avaliacoes')).j.r.total === 0 && (await cli.A.req('GET', urlA + '/avaliacoes')).j.r.minha.estrelas === 5, 'editar não desoculta');
  checa((await barb.A.painel('ocultarAvaliacao', pA[0].id, false)).s === 200 && (await visit.req('GET', urlA + '/avaliacoes')).j.r.total === 1, 'mostrar de novo');
  // excluir conta apaga as avaliações dela
  const tmp = new Ator('cliTmp', '10.0.3.20', LOJAS.A.slug);
  await tmp.req('POST', '/api/cliente/cadastro', { nome: 'Maria Souza Lima', email: 'maria@cliente.test', senha: 'senha1234' });
  const ag = await tmp.req('POST', urlA + '/agendar', { nome: 'Maria', telefone: '71988887777', servicoId: 'corte', data: amanha, inicio: 1200 });
  sq.prepare('UPDATE agendamentos SET data = ? WHERE id = ?').run(ontem, ag.j.r.id);
  const avT = await tmp.req('POST', urlA + '/avaliar', { estrelas: 3 });
  checa(avT.s === 200 && avT.j.r.minha.nome === 'Maria L.' && avT.j.r.total === 2, 'segunda cliente avalia (Maria L.)', avT);
  const ex = await tmp.req('POST', '/api/cliente/excluir', { confirmar: true, senha: 'senha1234' });
  checa(ex.s === 200 && (await visit.req('GET', urlA + '/avaliacoes')).j.r.total === 1, 'excluir a conta apaga a avaliação', ex);
}

/* ===================== 4. isolamento do painel ===================== */
secao('isolamento do painel: barbeiro A tentando dados de B');
{
  const a = barb.A, B = LOJAS.B.id;
  const snap = () => JSON.stringify([
    sq.prepare('SELECT * FROM agendamentos WHERE loja_id = ? ORDER BY id').all(B), sq.prepare('SELECT * FROM lancamentos WHERE loja_id = ? ORDER BY id').all(B),
    sq.prepare('SELECT * FROM produtos WHERE loja_id = ? ORDER BY id').all(B), sq.prepare('SELECT servicos, config, dados, logo, plano, periodo, situacao FROM lojas WHERE id = ?').all(B)]);
  const antes = snap();
  const outroSlug = await a.req('POST', '/api/painel/agendamentos', { args: [] }, { 'X-Loja': LOJAS.B.slug });
  checa(outroSlug.s === 403, 'cookie de A com X-Loja de B: 403', outroSlug);
  const semSlug = await a.req('POST', '/api/painel/agendamentos', { args: [] }, { 'X-Loja': '' });
  checa(semSlug.s === 403, 'sem X-Loja: 403', semSlug);
  const lista = await a.painel('agendamentos');
  checa(lista.j.r.every((x) => !Object.values(IDS.B).includes(x.id)), 'lista de A não tem nada de B', lista);
  checa((await a.painel('agendamentos', amanha)).j.r.every((x) => !/ B$|Zé B|Beta/.test(x.nome)), 'lista do dia de A não tem clientes de B');
  const tent = [
    ['atualizarAgendamento', [IDS.B.ag, { nome: 'hackeado', inicio: 700 }], 404],
    ['marcarAtendido', [IDS.B.ag], 404],
    ['desfazerStatus', [IDS.B.ag], 404],
    ['removerAgendamento', [IDS.B.ag2], 200],
    ['removerLancamento', ['saidas', IDS.B.saida], 200],
    ['removerLancamento', ['cortes', IDS.B.venda], 200],
    ['removerProduto', [IDS.B.prod2], 200],
    ['venderProduto', [IDS.B.prod, 1, 'pix'], 404],
    ['salvarProduto', [{ id: IDS.B.prod, nome: 'hackeado', preco: 1, estoque: 999 }], 200]
  ];
  for (const [fn, args, esperado] of tent) {
    const r = await a.painel(fn, ...args);
    checa(r.s === esperado, fn + ' com id de B responde ' + esperado, r);
  }
  const prodA = (await a.painel('produtos')).j.r;
  checa(prodA.some((p) => p.id === IDS.B.prod && p.nome === 'hackeado'), 'salvarProduto com id de B cria cópia só em A (não toca B)');
  checa((await a.painel('saidas', addDias(hoje(), -1), addDias(hoje(), 1))).j.r.every((x) => x.id !== IDS.B.saida), 'saídas de A não têm as de B');
  checa((await a.painel('cortes', addDias(hoje(), -1), addDias(hoje(), 1))).j.r.every((x) => x.id !== IDS.B.venda), 'caixa de A não tem o de B');
  checa(snap() === antes, 'NADA de B mudou depois de todas as tentativas de A');
  // rotas do dono com cookie de barbeiro
  for (const fn of ['lojas', 'aprovar', 'situacao', 'novaSenha', 'editarLoja', 'confirmarPagamento', 'desfazerPagamento', 'recusar']) {
    const r = await a.req('POST', '/api/dono/' + fn, { id: B, situacao: 'pausada' });
    checa(r.s === 401, 'barbeiro não usa /api/dono/' + fn, r);
  }
  checa((await a.req('GET', '/api/auth/eu?area=dono')).j.usuario === null, 'barbeiro não é dono em /auth/eu');
  checa(snap() === antes, 'B intacto depois das rotas do dono');
}

/* ===================== 5. mensalidade Pix ===================== */
secao('mensalidade: faturas por loja');
const cobr = async (k) => (await barb[k].painel('cobranca')).j.r;
let cA = await cobr('A'), cB = await cobr('B');
checa(cA.ligada && cA.fatura && !cA.mostrar && !cA.bloqueada, '1ª fatura de A criada, ainda sem aviso', cA);
const venc = cA.fatura.vencimento;
checa(cA.fatura.valor === 24.9 && cB.fatura.valor === 34.99, 'valor = plano de cada loja (A Básico 24,90; B Próprio 34,99)', [cA.fatura, cB.fatura]);
checa(cA.fatura.id !== cB.fatura.id && cA.fatura.txid !== cB.fatura.txid, 'faturas e txids diferentes por loja');
checa(sq.prepare('SELECT COUNT(*) n FROM faturas').get().n === 2, 'uma fatura por loja');
checa(venc > hoje() && !cA.pix, 'sem Pix antes da janela de aviso');
const ttest = sq.prepare(`SELECT id FROM lojas WHERE slug = ?`);
// loja em teste não é cobrada
{
  const tl = await dono.req('POST', '/api/dono/criarLoja', { nome: 'Gama Teste', slug: 'gama-teste', email: 'gama@loja.test', situacao: 'teste', senha: 'Gama!Senha2026' });
  checa(tl.s === 200, 'loja em teste criada', tl);
  const g = new Ator('gama', '10.0.2.3', 'gama-teste');
  await g.req('POST', '/api/auth/entrar', { email: 'gama@loja.test', senha: 'Gama!Senha2026', area: 'loja', slug: 'gama-teste' });
  const cg = (await g.painel('cobranca')).j.r;
  checa(cg.ligada === false, 'loja em teste não tem mensalidade', cg);
  checa(sq.prepare('SELECT COUNT(*) n FROM faturas WHERE loja_id = ?').get(ttest.get('gama-teste').id).n === 0, 'nenhuma fatura para a loja em teste');
}

function irPara(iso) { DESLOCA += Date.parse(iso + 'T15:00:00Z') - Date.parse(hoje() + 'T15:00:00Z'); }
async function reentrar() { await donoEntra(); await entraBarbeiro('A'); await entraBarbeiro('B'); }

secao('5 dias antes: aviso + Pix');
irPara(addDias(venc, -6)); await reentrar();
checa((await cobr('A')).mostrar === false, '6 dias antes: sem aviso');
irPara(addDias(venc, -5));
cA = await cobr('A');
checa(cA.mostrar && cA.pix && cA.qrSvg, '5 dias antes: aviso com Pix', cA);
const cc = cA.pix.copiaECola;
checa(cc.startsWith('000201') && cc.includes('0014br.gov.bcb.pix0122danielrss139@gmail.com') && cc.includes('540524.90') && cc.includes('5802BR')
  && cc.includes('5921DANIEL RICKY S SOARES') && cc.includes('6008SALVADOR') && cc.includes('0522' + cA.fatura.txid), 'BR Code com chave, valor, nome, cidade e txid', cc);
checa(cc.slice(-4) === crc16(cc.slice(0, -4)) && cc.slice(-8, -4) === '6304', 'CRC16 confere', cc);
checa(/^AEGO[0-9A-F]{18}$/.test(cA.fatura.txid), 'txid alfanumérico ≤ 25', cA.fatura.txid);
checa(cA.qrSvg.startsWith('<svg') && cA.qrSvg.includes('<path'), 'QR em SVG');
cB = await cobr('B');
checa(cB.pix.copiaECola.includes('540534.99') && !cB.pix.copiaECola.includes(cA.fatura.txid), 'Pix de B com valor e txid de B');

secao('vencimento + 3 dias: ainda não bloqueia');
irPara(addDias(venc, 3)); await reentrar();
cA = await cobr('A'); cB = await cobr('B');
checa(cB.fatura.status === 'vencida' && !cB.bloqueada, 'B vencida, sem bloqueio no 3º dia', cB);
checa((await visit.req('GET', '/api/l/' + LOJAS.B.slug + '/servicos')).s === 200, 'agenda de B ainda aberta');

secao('A paga (dono confirma); B não paga');
lst = await dono.req('POST', '/api/dono/lojas', {});
const fA = lst.j.r.lojas.find((l) => l.id === LOJAS.A.id).cobranca.faturas[0];
const fB = lst.j.r.lojas.find((l) => l.id === LOJAS.B.id).cobranca.faturas[0];
checa(lst.j.r.cobrancaLigada && fA.lojaId === LOJAS.A.id && fB.lojaId === LOJAS.B.id && lst.j.r.lojas.find((l) => l.id === LOJAS.A.id).cobranca.faturas.length === 1, 'dono vê faturas por loja', lst.j.r.lojas.map((l) => l.cobranca));
const conf = await dono.req('POST', '/api/dono/confirmarPagamento', { id: fA.id });
checa(conf.s === 200 && conf.j.r.status === 'paga' && conf.j.r.pagoEm, 'confirmar pagamento de A', conf);
checa((await cobr('A')).mostrar === false, 'A paga: aviso some');

secao('vencimento + 4 dias: B bloqueada, A segue normal');
irPara(addDias(venc, 4)); await reentrar();
cB = await cobr('B');
checa(cB.bloqueada === true && cB.pix, 'B bloqueada (painel recebe só a cobrança)', cB);
const pB = await barb.B.painel('agendamentos');
checa(pB.s === 423 && pB.j.erro === 'bloqueada', 'painel de B: demais funções 423', pB);
checa((await barb.B.painel('salvarServicos', [])).s === 423, 'B bloqueada não grava nada');
const pubB = await visit.req('GET', '/api/l/' + LOJAS.B.slug + '/servicos');
checa(pubB.s === 423 && pubB.j.erro === 'bloqueada', 'API pública de B fechada', pubB);
const agB = await visit.req('POST', '/api/l/' + LOJAS.B.slug + '/agendar', { nome: 'Tenta', telefone: '71966660000', servicoId: 'corte', data: addDias(hoje(), 1), inicio: 600 });
checa(agB.s === 423, 'não dá para agendar em B', agB);
const vB = await visit.req('GET', '/api/l/' + LOJAS.B.slug + '/versao');
checa(vB.j.situacao === 'bloqueada', 'versao de B avisa bloqueio', vB);
const pgB = await visit.pag(LOJAS.B.slug, '');
checa(pgB.s === 503 && pgB.t.includes('Agenda indisponível no momento') && !/mensalidade|débito|pagamento/i.test(pgB.t), 'página pública de B: "Agenda indisponível no momento" (sem falar de cobrança)', pgB);
checa((await visit.pag(LOJAS.B.slug, 'agendar.html')).s === 503, 'agendar.html de B fechado');
checa((await visit.pag(LOJAS.B.slug, 'painel.html')).s === 200, 'painel.html de B abre (para mostrar o pagamento)');
// A não é afetada
checa((await barb.A.painel('agendamentos')).s === 200, 'painel de A normal');
checa((await visit.req('GET', '/api/l/' + LOJAS.A.slug + '/servicos')).s === 200, 'API pública de A normal');
checa((await visit.pag(LOJAS.A.slug, '')).s === 200, 'página pública de A normal');
const agA = await visit.req('POST', '/api/l/' + LOJAS.A.slug + '/agendar', { nome: 'Pedro', telefone: '71955550000', servicoId: 'corte', data: addDias(hoje(), 1), inicio: 600 });
checa(agA.s === 200, 'A continua recebendo agendamentos', agA);
checa((await cobr('A')).bloqueada === false, 'cobrança de A sem bloqueio');

secao('dono confirma B: desbloqueia na hora; desfazer bloqueia de novo');
checa((await dono.req('POST', '/api/dono/confirmarPagamento', { id: fB.id })).s === 200, 'confirmar B');
checa((await barb.B.painel('agendamentos')).s === 200 && (await visit.req('GET', '/api/l/' + LOJAS.B.slug + '/servicos')).s === 200, 'B volta na hora');
checa((await visit.pag(LOJAS.B.slug, '')).s === 200, 'página de B volta');
const desf = await dono.req('POST', '/api/dono/desfazerPagamento', { id: fB.id });
checa(desf.s === 200 && desf.j.r.status === 'vencida' && desf.j.r.pagoEm === null, 'desfazer volta para vencida', desf);
checa((await barb.B.painel('agendamentos')).s === 423, 'B bloqueada de novo');
await dono.req('POST', '/api/dono/confirmarPagamento', { id: fB.id });
checa((await barb.B.painel('agendamentos')).s === 200, 'B liberada');
checa((await dono.req('POST', '/api/dono/confirmarPagamento', { id: 'f-nao-existe' })).s === 404, 'fatura inexistente: 404');

secao('próxima mensalidade criada sozinha');
const vencA = sq.prepare(`SELECT vencimento FROM faturas WHERE loja_id = ? ORDER BY vencimento DESC`).get(LOJAS.A.id).vencimento;
const prox = (() => { const [a, m, d] = vencA.split('-').map(Number); const t = a * 12 + m; const na = Math.floor(t / 12), nm = t % 12 + 1;
  const ult = new Date(Date.UTC(na, nm, 0)).getUTCDate(); return na + '-' + String(nm).padStart(2, '0') + '-' + String(Math.min(d, ult)).padStart(2, '0'); })();
irPara(addDias(prox, -6)); await reentrar();
checa(sq.prepare('SELECT COUNT(*) n FROM faturas WHERE loja_id = ?').get(LOJAS.A.id).n === 1 || (await cobr('A')).mostrar === false, 'antes da janela: sem nova cobrança visível');
irPara(addDias(prox, -5));
cA = await cobr('A');
checa(cA.mostrar && cA.fatura.vencimento === prox && cA.fatura.txid !== fA.txid, '2ª fatura de A (mês seguinte, mesmo dia) com txid novo', cA.fatura);
checa(sq.prepare('SELECT COUNT(*) n FROM faturas WHERE loja_id = ?').get(LOJAS.A.id).n === 2, 'A tem 2 faturas');
checa(sq.prepare(`SELECT COUNT(*) n FROM faturas f JOIN lojas l ON l.id = f.loja_id WHERE f.loja_id <> l.id`).get().n === 0, 'toda fatura pertence a uma loja');
const cA2 = await barb.A.req('POST', '/api/painel/cobranca', { args: [] }, { 'X-Loja': LOJAS.B.slug });
checa(cA2.s === 403, 'barbeiro A não lê a cobrança de B');

secao('sem PIX_CHAVE: cobrança some e nada bloqueia');
irPara(addDias(prox, 10)); await reentrar();
checa((await barb.A.painel('agendamentos')).s === 423, '(com PIX) A bloqueada 10 dias depois da 2ª fatura');
delete env.PIX_CHAVE;
checa((await cobr('A')).ligada === false, 'cobrança desligada');
checa((await barb.A.painel('agendamentos')).s === 200 && (await visit.req('GET', '/api/l/' + LOJAS.A.slug + '/servicos')).s === 200 && (await visit.pag(LOJAS.A.slug, '')).s === 200, 'nada bloqueia sem PIX_CHAVE');
lst = await dono.req('POST', '/api/dono/lojas', {});
checa(lst.j.r.cobrancaLigada === false && lst.j.r.lojas.every((l) => l.cobranca === null), 'dono não vê cobrança sem PIX_CHAVE');
Object.assign(env, PIX);

secao('pausa manual e recusa continuam funcionando');
for (const f of sq.prepare(`SELECT id FROM faturas WHERE loja_id = ? AND status <> 'paga'`).all(LOJAS.A.id)) await dono.req('POST', '/api/dono/confirmarPagamento', { id: f.id });
checa((await barb.A.painel('agendamentos')).s === 200, 'A em dia de novo');
await dono.req('POST', '/api/dono/situacao', { id: LOJAS.B.id, situacao: 'pausada' });
checa((await visit.req('GET', '/api/l/' + LOJAS.B.slug + '/servicos')).j.erro === 'pausada', 'B pausada pelo dono');
const pp = await barb.B.painel('cobranca');
checa(pp.s === 423 && pp.j.erro === 'pausada', 'painel de B pausado (aviso de plano, não de mensalidade)', pp);
checa((await visit.req('GET', '/api/l/' + LOJAS.A.slug + '/servicos')).s === 200, 'pausar B não afeta A');
await dono.req('POST', '/api/dono/situacao', { id: LOJAS.B.id, situacao: 'ativa' });
const cadC = await new Ator('cadC', '10.0.1.4').req('POST', '/api/cadastro', { t: Date.now() - 20000, plano: 'basico', periodo: 'mensal', nome: 'Delta', donoNome: 'Dono D',
  whatsapp: '71999990004', bairroCidade: 'Centro · Salvador', endereco: 'Rua D, 1', slug: 'barbearia-delta', email: 'delta@loja.test', senha: 'Delta!Senha2026', numBarbeiros: 1,
  servicos: [{ nome: 'Corte', preco: 40, duracao: 30 }], horarios: HOR });
lst = await dono.req('POST', '/api/dono/lojas', {});
const dl = lst.j.r.lojas.find((l) => l.slug === 'barbearia-delta');
checa(cadC.s === 200 && dl && dl.emAnalise && dl.cobranca.faturas.length === 0, 'cadastro em análise não gera fatura', [cadC, dl && dl.cobranca]);
checa((await dono.req('POST', '/api/dono/recusar', { id: dl.id })).s === 200 && !sq.prepare('SELECT 1 FROM lojas WHERE id = ?').get(dl.id), 'recusar apaga o cadastro');
checa(sq.prepare('SELECT COUNT(*) n FROM faturas WHERE loja_id IN (?, ?)').get(LOJAS.A.id, LOJAS.B.id).n === 4, 'faturas de A e B intactas');

console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
