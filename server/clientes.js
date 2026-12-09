/* AEGO Barber · contas de CLIENTE (por loja)
   Rotas (a loja vem do cabeçalho X-Loja ou de ?slug=):
     GET  /api/cliente/config                      { apple, google, googleClientId, googleGis }
     POST /api/cliente/cadastro   { nome, email, telefone?, senha }
     POST /api/cliente/login      { email, senha }
     POST /api/cliente/sair
     GET  /api/cliente/eu
     GET  /api/cliente/agendamentos
     POST /api/cliente/agendamentos/<id>/cancelar  (até 2h antes)
     POST /api/cliente/perfil     { nome, telefone, email, senhaAtual? }   (trocar o e-mail pede a senha atual, se a conta tiver senha)
     POST /api/cliente/senha      { atual?, nova }                          (sem senha ainda — conta Google/Apple — cria uma)
     GET  /api/cliente/foto                        a foto do próprio cliente (bytes)
     POST /api/cliente/foto       { foto: 'data:image/jpeg|webp;base64,...' | '' }   (até 150 KB; '' apaga)
     POST /api/cliente/excluir    { confirmar: true, senha? }
     POST /api/cliente/push       { sub, agendamentoId?, telefone? }   Web Push: lembrete 30 min antes. Logado: vale para os horários
                                   da conta NESTA loja. Sem conta: só para o horário informado (id + WhatsApp do próprio horário).
     POST /api/cliente/push/remover { endpoint }
     POST /api/cliente/google     { credential }   id_token do Google Identity Services (só com GOOGLE_GIS=1; ver CSP)
     GET  /api/cliente/google/iniciar?slug=x       -> accounts.google.com (OpenID Connect, response_mode=form_post)
     POST /api/cliente/google/retorno              (form_post do Google; confere o id_token no tokeninfo do Google)
     GET  /api/cliente/apple/iniciar?slug=x        -> appleid.apple.com (só com APPLE_CLIENT_ID e APPLE_REDIRECT_URI)
     POST /api/cliente/apple/retorno               (form_post da Apple; confere o id_token nas chaves públicas da Apple)
   Isolamento: toda consulta filtra por loja_id E pelo id do cliente da sessão; a sessão só vale na loja em que foi aberta.
   Sessão: igual à do barbeiro (token aleatório no cookie httpOnly, só o SHA-256 no banco, tabela sessoes),
   mas em outro cookie (aego_c) e com papel 'cliente', para não misturar com o login do painel. */
import { salvarInscricao, pushLigado } from './push.js';
import {
  json, erro, ErroApi, ipDe, lerCookie, hashSenha, iguais, sha256, aleatorio, hex, idNovo, txt, soDigitos, emailOk,
  contar, ver, zerar, agoraLocal, ITER, CABECALHOS_SEG
} from './util.js';

export const COOKIE_CLI = 'aego_c';
const SESSAO_DIAS_CLI = 60;
const CANCELA_ATE_MIN = 120;                       // regra de cancelamento: até 2h antes do horário
const LIM_LOGIN_EMAIL = 5, LIM_LOGIN_IP = 30, JANELA_LOGIN = 15 * 60;
const LIM_CAD_IP_HORA = 8;
const LIM_SENHA_CONTA = 5;                         // senha atual errada (perfil/senha/excluir): 5 em 15 min por conta
const LIM_EDITAR_HORA = 30, LIM_FOTO_HORA = 20, LIM_SOCIAL_IP = 30;
export const FOTO_MAX = 150 * 1024;                // bytes da imagem (já reduzida no navegador para ~256 px)
const APPLE_ISS = 'https://appleid.apple.com';
const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKENINFO = 'https://oauth2.googleapis.com/tokeninfo?id_token=';
const GOOGLE_ISS = ['accounts.google.com', 'https://accounts.google.com'];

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
function telOk(t) { return !t || (t.length >= 10 && t.length <= 13); }
function publico(c, loja) {
  if (!c) return null;
  return {
    id: c.id, nome: c.nome, email: c.email || '', telefone: c.telefone || '',
    apple: !!c.apple_sub, google: !!c.google_sub, temSenha: !!c.senha_hash,
    foto: c.foto ? '/api/cliente/foto?slug=' + encodeURIComponent(loja.slug) + '&v=' + (c.foto_em || 0) : ''
  };
}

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
// encerra as outras sessões deste cliente (troca de senha) ou todas (exclusão)
async function fecharSessoes(env, request, loja, cli, todas) {
  const tk = lerCookie(request, COOKIE_CLI);
  const atual = !todas && tk ? await sha256(tk) : '';
  await env.DB.prepare(`DELETE FROM sessoes WHERE papel = 'cliente' AND loja_id = ? AND email = ? AND token_hash <> ?`)
    .bind(loja.id, 'cli:' + cli.id, atual).run();
}

/* ---------- horários ---------- */
// minutos entre agora (fuso da barbearia) e o início do agendamento
export function minutosAte(data, inicio) {
  return Math.round((Date.parse(data + 'T00:00:00Z') + Number(inicio) * 60000 - agoraLocal().getTime()) / 60000);
}
function paraCliente(r) {
  const falta = minutosAte(r.data, r.inicio);
  const futuro = r.status === 'marcado' && falta + Number(r.duracao || 0) > 0;
  return { id: r.id, servicoId: r.servico_id || null, servicoNome: r.servico_nome, preco: r.preco, duracao: r.duracao, data: r.data, inicio: r.inicio, fim: r.fim,
    status: r.status, barbeiroId: r.barbeiro_id || null, barbeiroNome: r.barbeiro_nome || null, futuro,
    podeCancelar: r.status === 'marcado' && falta >= CANCELA_ATE_MIN };
}

/* ---------- utilidades JWT ---------- */
function b64url(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }
function b64urlJSON(s) { return JSON.parse(new TextDecoder().decode(b64url(s))); }

/* ---------- Sign in with Apple ---------- */
export function appleLigado(env) { return !!(env.APPLE_CLIENT_ID && env.APPLE_REDIRECT_URI); }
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

/* ---------- Google (OpenID Connect) ---------- */
export function googleLigado(env) { return !!env.GOOGLE_CLIENT_ID; }
function redirectGoogle(env, url) { return env.GOOGLE_REDIRECT_URI || (url.origin + '/api/cliente/google/retorno'); }
// O Google confere a assinatura no tokeninfo; aqui conferimos público (GOOGLE_CLIENT_ID), emissor, validade, e-mail verificado e nonce.
export async function verificarIdTokenGoogle(env, idToken, nonceEsperado) {
  const t = String(idToken || '');
  if (t.length > 4096 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(t)) throw new ErroApi('google-token', 401);
  let r;
  try { r = await fetch(GOOGLE_TOKENINFO + encodeURIComponent(t), { headers: { Accept: 'application/json' } }); }
  catch (e) { throw new ErroApi('google-indisponivel', 502); }
  if (r.status >= 500) throw new ErroApi('google-indisponivel', 502);
  if (!r.ok) throw new ErroApi('google-token', 401);
  let c;
  try { c = await r.json(); } catch (e) { throw new ErroApi('google-token', 401); }
  const agora = Math.floor(Date.now() / 1000);
  const email = String(c.email || '').toLowerCase();
  const verificado = c.email_verified === true || c.email_verified === 'true';
  if (c.aud !== env.GOOGLE_CLIENT_ID || !GOOGLE_ISS.includes(c.iss) || !(Number(c.exp) > agora) || !c.sub ||
    !verificado || !emailOk(email) || (nonceEsperado && c.nonce !== nonceEsperado)) throw new ErroApi('google-token', 401);
  return { sub: String(c.sub).slice(0, 200), email, nome: txt(c.name || [c.given_name, c.family_name].filter(Boolean).join(' '), 60) };
}

/* Liga a conta social (Google/Apple) ao cliente DESTA loja: pelo sub; senão pelo e-mail (verificado pelo provedor); senão cria.
   Ao ligar por e-mail a uma conta que tem senha, a senha é apagada e as sessões abertas caem: quem criou a conta com esse e-mail
   nunca provou ser dono dele (evita "sequestro prévio" da conta). O cliente pode criar uma senha nova no Perfil. */
async function vincularSocial(db, loja, campo, dados) {
  const col = campo === 'google' ? 'google_sub' : 'apple_sub';
  let c = await db.prepare(`SELECT * FROM clientes WHERE loja_id = ? AND ${col} = ?`).bind(loja.id, dados.sub).first();
  if (c) return c;
  if (dados.email) {
    c = await db.prepare('SELECT * FROM clientes WHERE loja_id = ? AND email = ?').bind(loja.id, dados.email).first();
    if (c) {
      const outro = c.google_sub || c.apple_sub;
      if (c.senha_hash && !outro) {
        await db.prepare(`UPDATE clientes SET ${col} = ?, senha_hash = NULL, atualizado_em = ? WHERE loja_id = ? AND id = ?`).bind(dados.sub, Date.now(), loja.id, c.id).run();
        await db.prepare(`DELETE FROM sessoes WHERE papel = 'cliente' AND loja_id = ? AND email = ?`).bind(loja.id, 'cli:' + c.id).run();
        c.senha_hash = null;
      } else {
        await db.prepare(`UPDATE clientes SET ${col} = ?, atualizado_em = ? WHERE loja_id = ? AND id = ?`).bind(dados.sub, Date.now(), loja.id, c.id).run();
      }
      c[col] = dados.sub;
      return c;
    }
  }
  c = { id: 'c' + idNovo(), loja_id: loja.id, nome: dados.nome || (dados.email ? dados.email.split('@')[0].slice(0, 60) : 'Cliente'), email: dados.email || null,
    telefone: '', senha_hash: null, apple_sub: null, google_sub: null, foto: null, foto_em: null };
  c[col] = dados.sub;
  await db.prepare(`INSERT INTO clientes (id, loja_id, nome, email, telefone, senha_hash, ${col}, criado_em) VALUES (?,?,?,?,?,NULL,?,?)`)
    .bind(c.id, loja.id, c.nome, c.email, '', dados.sub, Date.now()).run();
  return c;
}

/* ---------- corpo ---------- */
async function corpoJSON(request, max = 6000) {
  if (!(request.headers.get('Content-Type') || '').includes('application/json')) throw new ErroApi('invalido', 400, 'content-type');
  const n = parseInt(request.headers.get('Content-Length') || '0', 10);
  if (n > max) throw new ErroApi('grande', 413);
  const s = await request.text();
  if (s.length > max) throw new ErroApi('grande', 413);
  try { const v = JSON.parse(s || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { throw new ErroApi('invalido', 400, 'json'); }
}
// foto: só JPEG ou WebP (confere os bytes iniciais, não só o texto), até FOTO_MAX
export function validarFoto(dataUrl) {
  const m = /^data:image\/(jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(dataUrl || ''));
  if (!m) throw new ErroApi('foto-invalida', 400);
  if (m[2].length > Math.ceil(FOTO_MAX / 3) * 4 + 4) throw new ErroApi('foto-grande', 413);
  let bin;
  try { bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)); } catch (e) { throw new ErroApi('foto-invalida', 400); }
  if (bin.length > FOTO_MAX) throw new ErroApi('foto-grande', 413);
  const jpeg = bin[0] === 0xff && bin[1] === 0xd8 && bin[2] === 0xff;
  const webp = String.fromCharCode(bin[0], bin[1], bin[2], bin[3]) === 'RIFF' && String.fromCharCode(bin[8], bin[9], bin[10], bin[11]) === 'WEBP';
  if ((m[1] === 'jpeg' && !jpeg) || (m[1] === 'webp' && !webp)) throw new ErroApi('foto-invalida', 400);
  return 'data:image/' + m[1] + ';base64,' + m[2];
}
// senha atual (com limite por conta, para não virar força bruta numa sessão roubada)
async function exigirSenha(db, cli, senha) {
  const k = 'csenha:' + cli.id;
  if (await ver(db, k) >= LIM_SENHA_CONTA) throw new ErroApi('auth/too-many-requests', 429);
  const s = String(senha || '');
  const ok = s.length > 0 && s.length <= 128 && await conferirHash(s, cli.senha_hash);
  if (!ok) { await contar(db, k, JANELA_LOGIN); throw new ErroApi('senha-atual', 403); }
  await zerar(db, k);
}
async function limitar(db, chave, max, janela) { if (await contar(db, chave, janela) > max) throw new ErroApi('limite', 429); }

/* ---------- roteador ---------- */
/* partes = ['cliente', ...]; achaLoja(slug) devolve a loja (ou null) */
export async function rotaCliente(env, request, url, partes, achaLoja, situacaoEfetiva) {
  const db = env.DB, metodo = request.method, ip = ipDe(request), acao = partes[1];

  /* --- retorno do Google / Apple (POST do provedor, form-urlencoded; a loja vem do state de uso único) --- */
  if ((acao === 'apple' || acao === 'google') && partes[2] === 'retorno' && metodo === 'POST') {
    const google = acao === 'google';
    if (google ? !googleLigado(env) : !appleLigado(env)) return erro(acao + '-off', 404);
    const f = await request.formData();
    const state = String(f.get('state') || '');
    const m = /^([a-z0-9-]{3,40})\.([0-9a-f]{32})$/.exec(state);
    if (!m || (await ver(db, acao + ':st:' + state)) < 1) return erro(acao + '-state', 400);
    await zerar(db, acao + ':st:' + state);                                     // uso único
    const loja = await achaLoja(m[1]);
    if (!loja) return erro('loja-nao-encontrada', 404);
    const volta = (q) => new Response(null, { status: 303, headers: { Location: '/b/' + loja.slug + '/' + q, 'Cache-Control': 'no-store' } });
    if (situacaoEfetiva(loja) === 'analise') return volta('');
    if (f.get('error')) return volta('?login=cancelado');
    let dados;
    try {
      if (google) dados = await verificarIdTokenGoogle(env, f.get('id_token'), await sha256(state));
      else {
        const ap = await verificarIdTokenApple(env, f.get('id_token'), await sha256(state));
        let nome = '';
        try { const u = JSON.parse(String(f.get('user') || '{}')); nome = txt([u.name && u.name.firstName, u.name && u.name.lastName].filter(Boolean).join(' '), 60); } catch (e) {}
        dados = { sub: ap.sub, email: ap.email, nome };
      }
    } catch (e) { if (e instanceof ErroApi) return volta('?login=erro'); throw e; }
    const c = await vincularSocial(db, loja, acao, dados);
    const ck = await abrirSessao(env, request, loja, c);
    return new Response(null, { status: 303, headers: { Location: '/b/' + loja.slug + '/conta.html', 'Set-Cookie': ck, 'Cache-Control': 'no-store' } });
  }

  const slug = url.searchParams.get('slug') || request.headers.get('X-Loja') || '';
  const loja = await achaLoja(slug);
  if (!loja) return erro('loja-nao-encontrada', 404);
  if (situacaoEfetiva(loja) === 'analise') return erro('analise', 423);

  if (acao === 'config' && metodo === 'GET') {
    const g = googleLigado(env);
    return json({ ok: true, r: { apple: appleLigado(env), google: g, googleClientId: g ? String(env.GOOGLE_CLIENT_ID) : '', googleGis: g && env.GOOGLE_GIS === '1' } });
  }

  /* --- Google / Apple: início (redireciona para o provedor) --- */
  if ((acao === 'apple' || acao === 'google') && partes[2] === 'iniciar' && metodo === 'GET') {
    const google = acao === 'google';
    if (google ? !googleLigado(env) : !appleLigado(env)) return erro(acao + '-off', 404);
    if (await contar(db, acao + ':ip:' + ip, 600) > LIM_SOCIAL_IP) return erro('limite', 429);
    const state = loja.slug + '.' + hex(aleatorio(16));
    await contar(db, acao + ':st:' + state, 600);                              // vale 10 min, uso único
    const nonce = await sha256(state);
    if (google) {
      const q = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectGoogle(env, url), response_type: 'id_token',
        response_mode: 'form_post', scope: 'openid email profile', state, nonce, prompt: 'select_account' });
      return Response.redirect(GOOGLE_AUTH + '?' + q.toString(), 302);
    }
    const q = new URLSearchParams({ client_id: env.APPLE_CLIENT_ID, redirect_uri: env.APPLE_REDIRECT_URI, response_type: 'code id_token',
      response_mode: 'form_post', scope: 'name email', state, nonce });
    return Response.redirect(APPLE_ISS + '/auth/authorize?' + q.toString(), 302);
  }

  /* --- Google Identity Services (botão do Google na página; o id_token chega por aqui) --- */
  if (acao === 'google' && !partes[2] && metodo === 'POST') {
    if (!googleLigado(env)) return erro('google-off', 404);
    if (await contar(db, 'google:ip:' + ip, 600) > LIM_SOCIAL_IP) return erro('limite', 429);
    const c = await corpoJSON(request, 6000);
    const dados = await verificarIdTokenGoogle(env, c.credential, '');
    const cli = await vincularSocial(db, loja, 'google', dados);
    return json({ ok: true, r: publico(cli, loja) }, 200, { 'Set-Cookie': await abrirSessao(env, request, loja, cli) });
  }

  if (acao === 'cadastro' && metodo === 'POST') {
    const c = await corpoJSON(request);
    if (c.hp) return erro('invalido', 400);                                    // honeypot
    const nome = txt(c.nome, 60), email = String(c.email || '').trim().toLowerCase(), tel = soDigitos(c.telefone).slice(0, 20);
    if (nome.length < 2) return erro('invalido', 400, 'nome');
    if (!emailOk(email)) return erro('invalido', 400, 'email');
    if (!telOk(tel)) return erro('invalido', 400, 'telefone');
    if (!senhaClienteOk(c.senha)) return erro('senha-fraca', 400);
    if (await ver(db, 'ccad:ip:' + ip) >= LIM_CAD_IP_HORA) return erro('auth/too-many-requests', 429);
    await contar(db, 'ccad:ip:' + ip, 3600);
    if (await db.prepare('SELECT 1 FROM clientes WHERE loja_id = ? AND email = ?').bind(loja.id, email).first()) return erro('email-em-uso', 409);
    const cli = { id: 'c' + idNovo(), nome, email, telefone: tel, senha_hash: 'x', apple_sub: null, google_sub: null };
    try {
      await db.prepare('INSERT INTO clientes (id, loja_id, nome, email, telefone, senha_hash, apple_sub, criado_em) VALUES (?,?,?,?,?,?,NULL,?)')
        .bind(cli.id, loja.id, nome, email, tel, await gerarHash(c.senha), Date.now()).run();
    } catch (e) { if (/UNIQUE/i.test(String(e && e.message))) return erro('email-em-uso', 409); throw e; }
    return json({ ok: true, r: publico(cli, loja) }, 200, { 'Set-Cookie': await abrirSessao(env, request, loja, cli) });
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
    return json({ ok: true, r: publico(cli, loja) }, 200, { 'Set-Cookie': await abrirSessao(env, request, loja, cli) });
  }

  if (acao === 'sair' && metodo === 'POST') {
    const tk = lerCookie(request, COOKIE_CLI);
    if (tk) await db.prepare(`DELETE FROM sessoes WHERE token_hash = ? AND papel = 'cliente'`).bind(await sha256(tk)).run();
    return json({ ok: true }, 200, { 'Set-Cookie': cookieCli('', 0, https(request)) });
  }

  /* --- Web Push (lembrete do horário) --- */
  if (acao === 'push' && metodo === 'POST') {
    if (!pushLigado(env)) return erro('push-off', 404);
    if (await contar(db, 'push:ip:' + ip, 3600) > 30) return erro('limite', 429);
    const c = await corpoJSON(request, 4000);
    if (partes[2] === 'remover' && !partes[3]) {
      await db.prepare('DELETE FROM push_inscricoes WHERE loja_id = ? AND barbeiro = 0 AND endpoint = ?').bind(loja.id, String(c.endpoint || '').slice(0, 1000)).run();
      return json({ ok: true });
    }
    if (partes[2]) return erro('rota', 404);
    const logado = await clienteDaSessao(env, request, loja);
    let dono;
    if (logado) dono = { clienteId: logado.id };
    else {
      // sem conta: precisa do id do horário E do WhatsApp usado nele (só quem marcou sabe os dois)
      const ag = await db.prepare(`SELECT id, telefone, cliente_id, status, data FROM agendamentos WHERE loja_id = ? AND id = ?`).bind(loja.id, String(c.agendamentoId || '').slice(0, 60)).first();
      if (!ag || ag.cliente_id || ag.status !== 'marcado' || !ag.telefone || ag.telefone !== soDigitos(c.telefone) || ag.data < agoraLocal().toISOString().slice(0, 10))
        return erro('permission-denied', 403);
      dono = { agendamentoId: ag.id };
    }
    if (!(await salvarInscricao(db, loja.id, dono, c.sub))) return erro('invalido', 400, 'inscricao');
    return json({ ok: true, r: { conta: !!logado } });
  }

  /* ===== daqui para baixo: só o cliente logado NESTA loja, e só os dados dele ===== */
  const cli = await clienteDaSessao(env, request, loja);
  if (acao === 'eu' && metodo === 'GET') return json({ ok: true, r: publico(cli, loja) });
  if (!cli) return erro('permission-denied', 401);

  if (acao === 'agendamentos' && !partes[2] && metodo === 'GET') {
    const r = await db.prepare('SELECT * FROM agendamentos WHERE loja_id = ? AND cliente_id = ? ORDER BY data DESC, inicio DESC LIMIT 100').bind(loja.id, cli.id).all();
    return json({ ok: true, r: { lista: r.results.map(paraCliente), regraMin: CANCELA_ATE_MIN } });
  }
  if (acao === 'agendamentos' && partes[2] && partes[3] === 'cancelar' && !partes[4] && metodo === 'POST') {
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

  if (acao === 'perfil' && !partes[2] && metodo === 'POST') {
    const c = await corpoJSON(request);
    await limitar(db, 'cedit:' + cli.id, LIM_EDITAR_HORA, 3600);
    const nome = txt(c.nome, 60), tel = soDigitos(c.telefone).slice(0, 20), email = String(c.email || '').trim().toLowerCase();
    if (nome.length < 2) return erro('invalido', 400, 'nome');
    if (!telOk(tel)) return erro('invalido', 400, 'telefone');
    if (!emailOk(email)) return erro('invalido', 400, 'email');
    const mudouEmail = email !== String(cli.email || '');
    if (mudouEmail) {
      if (cli.senha_hash) await exigirSenha(db, cli, c.senhaAtual);
      if (await db.prepare('SELECT 1 FROM clientes WHERE loja_id = ? AND email = ? AND id <> ?').bind(loja.id, email, cli.id).first()) return erro('email-em-uso', 409);
    }
    try {
      await db.prepare('UPDATE clientes SET nome = ?, telefone = ?, email = ?, atualizado_em = ? WHERE loja_id = ? AND id = ?')
        .bind(nome, tel, email, Date.now(), loja.id, cli.id).run();
    } catch (e) { if (/UNIQUE/i.test(String(e && e.message))) return erro('email-em-uso', 409); throw e; }
    return json({ ok: true, r: publico(Object.assign({}, cli, { nome, telefone: tel, email }), loja) });
  }

  if (acao === 'senha' && !partes[2] && metodo === 'POST') {
    const c = await corpoJSON(request);
    if (cli.senha_hash) await exigirSenha(db, cli, c.atual);
    if (!senhaClienteOk(c.nova)) return erro('senha-fraca', 400);
    const h = await gerarHash(c.nova);
    await db.prepare('UPDATE clientes SET senha_hash = ?, atualizado_em = ? WHERE loja_id = ? AND id = ?').bind(h, Date.now(), loja.id, cli.id).run();
    await fecharSessoes(env, request, loja, cli, false);                        // os outros aparelhos saem; este continua
    return json({ ok: true, r: publico(Object.assign({}, cli, { senha_hash: h }), loja) });
  }

  if (acao === 'foto' && !partes[2] && metodo === 'GET') {
    const m = /^data:(image\/(?:jpeg|webp));base64,(.+)$/.exec(cli.foto || '');
    if (!m) return erro('nao-encontrado', 404);
    const bin = Uint8Array.from(atob(m[2]), (x) => x.charCodeAt(0));
    return new Response(bin, { headers: Object.assign({}, CABECALHOS_SEG, { 'Content-Type': m[1], 'Cache-Control': 'private, max-age=86400', 'Content-Security-Policy': "default-src 'none'" }) });
  }
  if (acao === 'foto' && !partes[2] && metodo === 'POST') {
    const c = await corpoJSON(request, Math.ceil(FOTO_MAX / 3) * 4 + 200);
    await limitar(db, 'cfoto:' + cli.id, LIM_FOTO_HORA, 3600);
    const foto = c.foto ? validarFoto(c.foto) : null, em = foto ? Date.now() : null;
    await db.prepare('UPDATE clientes SET foto = ?, foto_em = ?, atualizado_em = ? WHERE loja_id = ? AND id = ?').bind(foto, em, Date.now(), loja.id, cli.id).run();
    return json({ ok: true, r: publico(Object.assign({}, cli, { foto, foto_em: em }), loja) });
  }

  if (acao === 'excluir' && !partes[2] && metodo === 'POST') {
    const c = await corpoJSON(request);
    if (c.confirmar !== true) return erro('invalido', 400, 'confirmar');
    if (cli.senha_hash) await exigirSenha(db, cli, c.senha);
    // os agendamentos continuam na agenda da barbearia (são dela), só deixam de apontar para a conta
    await db.batch([
      db.prepare('UPDATE agendamentos SET cliente_id = NULL WHERE loja_id = ? AND cliente_id = ?').bind(loja.id, cli.id),
      db.prepare('DELETE FROM avaliacoes WHERE loja_id = ? AND cliente_id = ?').bind(loja.id, cli.id),
      db.prepare(`DELETE FROM sessoes WHERE papel = 'cliente' AND loja_id = ? AND email = ?`).bind(loja.id, 'cli:' + cli.id),
      db.prepare('DELETE FROM push_inscricoes WHERE loja_id = ? AND cliente_id = ?').bind(loja.id, cli.id),
      db.prepare('DELETE FROM clientes WHERE loja_id = ? AND id = ?').bind(loja.id, cli.id)
    ]);
    return json({ ok: true }, 200, { 'Set-Cookie': cookieCli('', 0, https(request)) });
  }
  return erro('rota', 404);
}
