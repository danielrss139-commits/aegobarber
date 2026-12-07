/* AEGO Barber · contas de CLIENTE (por loja)
   Rotas (a loja vem do cabeçalho X-Loja ou de ?slug=):
     GET  /api/cliente/config                      { apple: bool }
     POST /api/cliente/cadastro   { nome, email, telefone?, senha }
     POST /api/cliente/login      { email, senha }
     POST /api/cliente/sair
     GET  /api/cliente/eu
     GET  /api/cliente/agendamentos
     POST /api/cliente/agendamentos/<id>/cancelar  (até 2h antes)
     GET  /api/cliente/apple/iniciar?slug=x        -> appleid.apple.com (só com APPLE_CLIENT_ID e APPLE_REDIRECT_URI)
     POST /api/cliente/apple/retorno               (form_post da Apple; confere o id_token nas chaves públicas da Apple)
   Sessão: igual à do barbeiro (token aleatório no cookie httpOnly, só o SHA-256 no banco, tabela sessoes),
   mas em outro cookie (aego_c) e com papel 'cliente', para não misturar com o login do painel. */
import {
  json, erro, ErroApi, ipDe, lerCookie, hashSenha, iguais, sha256, aleatorio, hex, idNovo, txt, soDigitos, emailOk,
  contar, ver, zerar, agoraLocal, ITER
} from './util.js';

export const COOKIE_CLI = 'aego_c';
const SESSAO_DIAS_CLI = 60;
const CANCELA_ATE_MIN = 120;                       // regra de cancelamento: até 2h antes do horário
const LIM_LOGIN_EMAIL = 5, LIM_LOGIN_IP = 30, JANELA_LOGIN = 15 * 60;
const LIM_CAD_IP_HORA = 8;
const APPLE_ISS = 'https://appleid.apple.com';

function https(request) { return new URL(request.url).protocol === 'https:'; }
function cookieCli(token, maxAge, seguro) {
  return `${COOKIE_CLI}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}` + (seguro ? '; Secure' : '');
}
// senha do cliente: 8 a 128 caracteres, com pelo menos uma letra e um número
export function senhaClienteOk(s) { s = String(s || ''); return s.length >= 8 && s.length <= 128 && /[A-Za-z]/.test(s) && /\d/.test(s); }
async function gerarHash(senha) { const h = await hashSenha(senha); return `pbkdf2$${h.iter}$${h.sal}$${h.hash}`; }
async function conferirHash(senha, guardado) {
  const p = String(guardado || '').split('$');
  if (p.length !== 4 || p[0] !== 'pbkdf2') { await hashSenha(senha, 'AAAAAAAAAAAAAAAAAAAAAA==', ITER); return false; }
  const h = await hashSenha(senha, p[2], parseInt(p[1], 10) || ITER);
  return iguais(h.hash, p[3]);
}
function publico(c) { return c ? { id: c.id, nome: c.nome, email: c.email || '', telefone: c.telefone || '', apple: !!c.apple_sub } : null; }

/* ---------- sessão ---------- */
export async function clienteDaSessao(env, request, loja) {
  const tk = lerCookie(request, COOKIE_CLI);
  if (!tk || !/^[0-9a-f]{64}$/.test(tk)) return null;
  const s = await env.DB.prepare(`SELECT * FROM sessoes WHERE token_hash = ? AND papel = 'cliente'`).bind(await sha256(tk)).first();
  if (!s || s.expira < Date.now() || !loja || s.loja_id !== loja.id) return null;
  const id = String(s.email || '').replace(/^cli:/, '');
  return env.DB.prepare('SELECT * FROM clientes WHERE loja_id = ? AND id = ?').bind(loja.id, id).first();
}
async function abrirSessao(env, request, loja, cliente) {
  const token = hex(aleatorio(32)), expira = Date.now() + SESSAO_DIAS_CLI * 86400000;
  await env.DB.prepare('DELETE FROM sessoes WHERE expira < ?').bind(Date.now()).run();
  await env.DB.prepare('INSERT INTO sessoes (token_hash, email, papel, loja_id, expira) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(token), 'cli:' + cliente.id, 'cliente', loja.id, expira).run();
  return cookieCli(token, SESSAO_DIAS_CLI * 86400, https(request));
}

/* ---------- horários ---------- */
// minutos entre agora (fuso da barbearia) e o início do agendamento
export function minutosAte(data, inicio) {
  return Math.round((Date.parse(data + 'T00:00:00Z') + Number(inicio) * 60000 - agoraLocal().getTime()) / 60000);
}
function paraCliente(r) {
  const falta = minutosAte(r.data, r.inicio);
  const futuro = r.status === 'marcado' && falta + Number(r.duracao || 0) > 0;
  return { id: r.id, servicoNome: r.servico_nome, preco: r.preco, duracao: r.duracao, data: r.data, inicio: r.inicio, fim: r.fim,
    status: r.status, barbeiroNome: r.barbeiro_nome || null, futuro, podeCancelar: r.status === 'marcado' && falta >= CANCELA_ATE_MIN };
}

/* ---------- Sign in with Apple ---------- */
export function appleLigado(env) { return !!(env.APPLE_CLIENT_ID && env.APPLE_REDIRECT_URI); }
function b64url(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }
function b64urlJSON(s) { return JSON.parse(new TextDecoder().decode(b64url(s))); }
let chavesApple = null, chavesAte = 0;
async function jwksApple(forcar) {
  if (!forcar && chavesApple && chavesAte > Date.now()) return chavesApple;
  const r = await fetch(APPLE_ISS + '/auth/keys', { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new ErroApi('apple-indisponivel', 502);
  chavesApple = (await r.json()).keys || []; chavesAte = Date.now() + 3600000;
  return chavesApple;
}
// confere assinatura (RS256 com a chave pública da Apple), emissor, público (APPLE_CLIENT_ID), validade e nonce
export async function verificarIdTokenApple(env, idToken, nonceEsperado) {
  const p = String(idToken || '').split('.');
  if (p.length !== 3) throw new ErroApi('apple-token', 401);
  let cab, corpo;
  try { cab = b64urlJSON(p[0]); corpo = b64urlJSON(p[1]); } catch (e) { throw new ErroApi('apple-token', 401); }
  if (cab.alg !== 'RS256' || !cab.kid) throw new ErroApi('apple-token', 401);
  let jwk = (await jwksApple(false)).find((k) => k.kid === cab.kid);
  if (!jwk) jwk = (await jwksApple(true)).find((k) => k.kid === cab.kid);   // a Apple troca as chaves de tempos em tempos
  if (!jwk) throw new ErroApi('apple-token', 401);
  const chave = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', chave, b64url(p[2]), new TextEncoder().encode(p[0] + '.' + p[1]));
  const agora = Math.floor(Date.now() / 1000);
  const aud = Array.isArray(corpo.aud) ? corpo.aud : [corpo.aud];
  if (!ok || corpo.iss !== APPLE_ISS || !aud.includes(env.APPLE_CLIENT_ID) || !(corpo.exp > agora) || (corpo.iat && corpo.iat > agora + 300) ||
    !corpo.sub || (nonceEsperado && corpo.nonce !== nonceEsperado)) throw new ErroApi('apple-token', 401);
  return { sub: String(corpo.sub).slice(0, 200), email: emailOk(String(corpo.email || '').toLowerCase()) ? String(corpo.email).toLowerCase() : '' };
}

/* ---------- roteador ---------- */
async function corpoJSON(request) {
  if (!(request.headers.get('Content-Type') || '').includes('application/json')) throw new ErroApi('invalido', 400, 'content-type');
  const s = await request.text();
  if (s.length > 6000) throw new ErroApi('grande', 413);
  try { return JSON.parse(s || '{}') || {}; } catch (e) { throw new ErroApi('invalido', 400, 'json'); }
}

/* partes = ['cliente', ...]; achaLoja(slug) devolve a loja (ou null) */
export async function rotaCliente(env, request, url, partes, achaLoja, situacaoEfetiva) {
  const db = env.DB, metodo = request.method, ip = ipDe(request), acao = partes[1];

  /* --- Apple: retorno (POST da Apple, form-urlencoded; a loja vem do state) --- */
  if (acao === 'apple' && partes[2] === 'retorno' && metodo === 'POST') {
    if (!appleLigado(env)) return erro('apple-off', 404);
    const f = await request.formData();
    const state = String(f.get('state') || '');
    const m = /^([a-z0-9-]{3,40})\.([0-9a-f]{32})$/.exec(state);
    if (!m || (await ver(db, 'apple:st:' + state)) < 1) return erro('apple-state', 400);
    await zerar(db, 'apple:st:' + state);                                      // uso único
    const loja = await achaLoja(m[1]);
    if (!loja) return erro('loja-nao-encontrada', 404);
    const ap = await verificarIdTokenApple(env, f.get('id_token'), await sha256(state));
    let nomeApple = '';
    try { const u = JSON.parse(String(f.get('user') || '{}')); nomeApple = txt([u.name && u.name.firstName, u.name && u.name.lastName].filter(Boolean).join(' '), 60); } catch (e) {}
    let c = await db.prepare('SELECT * FROM clientes WHERE loja_id = ? AND apple_sub = ?').bind(loja.id, ap.sub).first();
    if (!c && ap.email) {
      c = await db.prepare('SELECT * FROM clientes WHERE loja_id = ? AND email = ?').bind(loja.id, ap.email).first();
      if (c) await db.prepare('UPDATE clientes SET apple_sub = ? WHERE id = ?').bind(ap.sub, c.id).run();
    }
    if (!c) {
      c = { id: 'c' + idNovo(), loja_id: loja.id, nome: nomeApple || (ap.email ? ap.email.split('@')[0] : 'Cliente'), email: ap.email || null, telefone: '', apple_sub: ap.sub };
      await db.prepare('INSERT INTO clientes (id, loja_id, nome, email, telefone, senha_hash, apple_sub, criado_em) VALUES (?,?,?,?,?,NULL,?,?)')
        .bind(c.id, loja.id, c.nome, c.email, '', ap.sub, Date.now()).run();
    }
    const ck = await abrirSessao(env, request, loja, c);
    return new Response(null, { status: 303, headers: { Location: '/b/' + loja.slug + '/?conta=1', 'Set-Cookie': ck, 'Cache-Control': 'no-store' } });
  }

  const slug = url.searchParams.get('slug') || request.headers.get('X-Loja') || '';
  const loja = await achaLoja(slug);
  if (!loja) return erro('loja-nao-encontrada', 404);
  if (situacaoEfetiva(loja) === 'analise') return erro('analise', 423);

  if (acao === 'config' && metodo === 'GET') return json({ ok: true, r: { apple: appleLigado(env) } });

  /* --- Apple: início (redireciona para a Apple) --- */
  if (acao === 'apple' && partes[2] === 'iniciar' && metodo === 'GET') {
    if (!appleLigado(env)) return erro('apple-off', 404);
    if (await contar(db, 'apple:ip:' + ip, 600) > 30) return erro('limite', 429);
    const state = loja.slug + '.' + hex(aleatorio(16));
    await contar(db, 'apple:st:' + state, 600);                               // vale 10 min, uso único
    const q = new URLSearchParams({ client_id: env.APPLE_CLIENT_ID, redirect_uri: env.APPLE_REDIRECT_URI, response_type: 'code id_token',
      response_mode: 'form_post', scope: 'name email', state, nonce: await sha256(state) });
    return Response.redirect(APPLE_ISS + '/auth/authorize?' + q.toString(), 302);
  }

  if (acao === 'cadastro' && metodo === 'POST') {
    const c = await corpoJSON(request);
    if (c.hp) return erro('invalido', 400);                                    // honeypot
    const nome = txt(c.nome, 60), email = String(c.email || '').trim().toLowerCase(), tel = soDigitos(c.telefone);
    if (nome.length < 2) return erro('invalido', 400, 'nome');
    if (!emailOk(email)) return erro('invalido', 400, 'email');
    if (tel && (tel.length < 10 || tel.length > 13)) return erro('invalido', 400, 'telefone');
    if (!senhaClienteOk(c.senha)) return erro('senha-fraca', 400);
    if (await ver(db, 'ccad:ip:' + ip) >= LIM_CAD_IP_HORA) return erro('auth/too-many-requests', 429);
    await contar(db, 'ccad:ip:' + ip, 3600);
    if (await db.prepare('SELECT 1 FROM clientes WHERE loja_id = ? AND email = ?').bind(loja.id, email).first()) return erro('email-em-uso', 409);
    const cli = { id: 'c' + idNovo(), nome, email, telefone: tel, apple_sub: null };
    try {
      await db.prepare('INSERT INTO clientes (id, loja_id, nome, email, telefone, senha_hash, apple_sub, criado_em) VALUES (?,?,?,?,?,?,NULL,?)')
        .bind(cli.id, loja.id, nome, email, tel, await gerarHash(c.senha), Date.now()).run();
    } catch (e) { if (/UNIQUE/i.test(String(e && e.message))) return erro('email-em-uso', 409); throw e; }
    return json({ ok: true, r: publico(cli) }, 200, { 'Set-Cookie': await abrirSessao(env, request, loja, cli) });
  }

  if (acao === 'login' && metodo === 'POST') {
    const c = await corpoJSON(request);
    const email = String(c.email || '').trim().toLowerCase(), senha = String(c.senha || '');
    if (!emailOk(email) || !senha || senha.length > 128) return erro('auth/invalid-credential', 401);
    const kE = 'clogin:e:' + loja.id + ':' + email, kI = 'clogin:ip:' + ip;
    if (await ver(db, kE) >= LIM_LOGIN_EMAIL || await ver(db, kI) >= LIM_LOGIN_IP) return erro('auth/too-many-requests', 429);
    const cli = await db.prepare('SELECT * FROM clientes WHERE loja_id = ? AND email = ?').bind(loja.id, email).first();
    const ok = await conferirHash(senha, cli && cli.senha_hash);              // calcula o hash mesmo sem conta (tempo igual)
    if (!cli || !ok) { await contar(db, kE, JANELA_LOGIN); await contar(db, kI, JANELA_LOGIN); return erro('auth/invalid-credential', 401); }
    await zerar(db, kE);
    return json({ ok: true, r: publico(cli) }, 200, { 'Set-Cookie': await abrirSessao(env, request, loja, cli) });
  }

  if (acao === 'sair' && metodo === 'POST') {
    const tk = lerCookie(request, COOKIE_CLI);
    if (tk) await db.prepare(`DELETE FROM sessoes WHERE token_hash = ? AND papel = 'cliente'`).bind(await sha256(tk)).run();
    return json({ ok: true }, 200, { 'Set-Cookie': cookieCli('', 0, https(request)) });
  }

  const cli = await clienteDaSessao(env, request, loja);
  if (acao === 'eu' && metodo === 'GET') return json({ ok: true, r: publico(cli) });
  if (!cli) return erro('permission-denied', 401);

  if (acao === 'agendamentos' && !partes[2] && metodo === 'GET') {
    const r = await db.prepare('SELECT * FROM agendamentos WHERE loja_id = ? AND cliente_id = ? ORDER BY data DESC, inicio DESC LIMIT 100').bind(loja.id, cli.id).all();
    return json({ ok: true, r: { lista: r.results.map(paraCliente), regraMin: CANCELA_ATE_MIN } });
  }
  if (acao === 'agendamentos' && partes[2] && partes[3] === 'cancelar' && metodo === 'POST') {
    const id = String(partes[2]).slice(0, 60);
    const a = await db.prepare('SELECT * FROM agendamentos WHERE loja_id = ? AND id = ? AND cliente_id = ?').bind(loja.id, id, cli.id).first();
    if (!a) return erro('nao-encontrado', 404);
    if (a.status !== 'marcado') return erro('invalido', 400, 'status');
    if (minutosAte(a.data, a.inicio) < CANCELA_ATE_MIN) return erro('prazo', 409, 'Cancelamento só até 2h antes. Fale com a barbearia.');
    const r = await db.prepare(`UPDATE agendamentos SET status = 'cancelado', atualizado_em = ? WHERE loja_id = ? AND id = ? AND cliente_id = ? AND status = 'marcado'`)
      .bind(Date.now(), loja.id, id, cli.id).run();
    if (!r.meta || r.meta.changes !== 1) return erro('invalido', 400);
    await db.prepare('UPDATE lojas SET versao = versao + 1 WHERE id = ?').bind(loja.id).run();   // o painel atualiza sozinho
    return json({ ok: true, r: paraCliente(Object.assign({}, a, { status: 'cancelado' })) });
  }
  return erro('rota', 404);
}
