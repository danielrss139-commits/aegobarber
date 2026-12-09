/* AEGO Barber · Web Push (notificações com o app fechado), só WebCrypto: roda no Pages Functions e no Worker de lembretes.
   - Criptografia do conteúdo: RFC 8291 (aes128gcm) + RFC 8188.
   - Autorização: VAPID (RFC 8292), JWT ES256 assinado com VAPID_PRIVATE_KEY (segredo; só o "d" em base64url).
   - Tabela push_inscricoes (migration 0008): uma linha por aparelho e por papel, SEMPRE com loja_id.
       barbeiro = 1           -> aparelho do barbeiro da loja (recebe "novo horário")
       cliente_id             -> cliente logado da loja (lembrete 30 min antes de cada horário dele)
       agendamento_id         -> cliente sem conta: vale só para aquele horário
   - Lembretes: o Worker workers/lembretes (cron a cada 5 min) chama enviarLembretes(env).
   Variáveis: VAPID_PUBLIC (wrangler.toml [vars]), VAPID_PRIVATE_KEY (secret), VAPID_SUBJECT (opcional). */
import { FUSO_MIN } from './util.js';

const enc = new TextEncoder();
const HOSTS_PUSH = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/;
const LEMBRETE_DE = 25, LEMBRETE_ATE = 35;     // minutos antes do horário

/* ---------- base64url ---------- */
export function b64u(buf) {
  const a = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function deB64u(s) {
  s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
function junta(...partes) {
  const n = partes.reduce((t, p) => t + p.length, 0), r = new Uint8Array(n);
  let o = 0; for (const p of partes) { r.set(p, o); o += p.length; }
  return r;
}
async function hmac(chave, dados) {
  const k = await crypto.subtle.importKey('raw', chave, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, dados));
}
// HKDF com um bloco só (todas as saídas aqui têm ≤ 32 bytes)
async function hkdf(sal, ikm, info, n) {
  const prk = await hmac(sal, ikm);
  return (await hmac(prk, junta(info, new Uint8Array([1])))).slice(0, n);
}

/* ---------- inscrição ---------- */
// valida o objeto PushSubscription.toJSON() vindo do navegador
export function inscricaoOk(s) {
  if (!s || typeof s !== 'object') return null;
  const endpoint = String(s.endpoint || '');
  if (endpoint.length > 1000) return null;
  let u; try { u = new URL(endpoint); } catch (e) { return null; }
  if (u.protocol !== 'https:' || !HOSTS_PUSH.test(u.hostname)) return null;
  const k = s.keys || {}, p256dh = String(k.p256dh || ''), auth = String(k.auth || '');
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(p256dh) || !/^[A-Za-z0-9_-]{16,32}$/.test(auth)) return null;
  try { if (deB64u(p256dh).length !== 65 || deB64u(p256dh)[0] !== 4 || deB64u(auth).length !== 16) return null; } catch (e) { return null; }
  return { endpoint, p256dh, auth };
}

/* ---------- criptografia (RFC 8291) ---------- */
// teste: opts.chaveEfemera ({ publica: Uint8Array(65), privadaJwk }) e opts.sal (Uint8Array(16)) fixos
export async function cifrar(texto, p256dhB64, authB64, opts = {}) {
  const uaPub = deB64u(p256dhB64), auth = deB64u(authB64);
  let asPub, asPriv;
  if (opts.chaveEfemera) {
    asPub = opts.chaveEfemera.publica;
    asPriv = await crypto.subtle.importKey('jwk', opts.chaveEfemera.privadaJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  } else {
    const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    asPub = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey)); asPriv = par.privateKey;
  }
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPriv, 256));
  const ikm = await hkdf(auth, ecdh, junta(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const sal = opts.sal || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sal, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sal, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const claro = junta(enc.encode(texto), new Uint8Array([2]));          // 0x02 = último registro, sem preenchimento
  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cif = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, claro));
  const rs = new Uint8Array([0, 0, 16, 0]);                               // 4096
  return junta(sal, rs, new Uint8Array([asPub.length]), asPub, cif);
}

/* ---------- VAPID (RFC 8292) ---------- */
const chavesVapid = new Map();
async function chaveVapid(pubB64, privB64) {
  const id = pubB64 + '.' + privB64.length;
  if (chavesVapid.has(id)) return chavesVapid.get(id);
  const pub = deB64u(pubB64);
  const jwk = { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), d: privB64, ext: false };
  const k = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  chavesVapid.set(id, k);
  return k;
}
export async function jwtVapid(env, endpoint, agoraMs = Date.now()) {
  const aud = new URL(endpoint).origin;
  const cab = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const corpo = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(agoraMs / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT || 'mailto:danielrss139@gmail.com' })));
  const k = await chaveVapid(env.VAPID_PUBLIC, env.VAPID_PRIVATE_KEY);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, enc.encode(cab + '.' + corpo)));
  return cab + '.' + corpo + '.' + b64u(sig);
}
export function pushLigado(env) { return !!(env && env.VAPID_PUBLIC && env.VAPID_PRIVATE_KEY); }

// envia uma mensagem; devolve o status HTTP do serviço de push (0 = erro de rede)
export async function enviarPush(env, ins, msg, opts = {}) {
  const corpo = await cifrar(JSON.stringify(msg), ins.p256dh, ins.auth);
  const jwt = await jwtVapid(env, ins.endpoint);
  const f = opts.fetch || fetch;
  try {
    const r = await f(ins.endpoint, {
      method: 'POST', body: corpo,
      headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(opts.ttl || 3600),
        Urgency: 'high', Authorization: 'vapid t=' + jwt + ', k=' + env.VAPID_PUBLIC, ...(msg.tag ? { Topic: String(msg.tag).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) } : {}) }
    });
    return r.status;
  } catch (e) { return 0; }
}
// envia para várias inscrições e apaga as que o serviço diz que não existem mais (404/410)
export async function enviarPara(env, lista, msg, opts = {}) {
  let enviados = 0;
  for (const ins of lista) {
    const s = await enviarPush(env, ins, msg, opts);
    if (s >= 200 && s < 300) enviados++;
    else if (s === 404 || s === 410) await env.DB.prepare('DELETE FROM push_inscricoes WHERE id = ? AND loja_id = ?').bind(ins.id, ins.loja_id).run();
  }
  return enviados;
}

/* ---------- guardar / remover inscrições ---------- */
const MAX_POR_DONO = 10;
// dono = { barbeiro: true } | { clienteId } | { agendamentoId }
export async function salvarInscricao(db, lojaId, dono, sub) {
  const s = inscricaoOk(sub);
  if (!s || !lojaId) return false;
  const barb = dono.barbeiro ? 1 : 0, cli = dono.clienteId || null, ag = dono.agendamentoId || null;
  if (!barb && !cli && !ag) return false;
  await db.prepare(`DELETE FROM push_inscricoes WHERE loja_id = ? AND endpoint = ? AND barbeiro = ? AND IFNULL(cliente_id, '') = ? AND IFNULL(agendamento_id, '') = ?`)
    .bind(lojaId, s.endpoint, barb, cli || '', ag || '').run();
  await db.prepare(`INSERT INTO push_inscricoes (loja_id, barbeiro, cliente_id, agendamento_id, endpoint, p256dh, auth, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(lojaId, barb, cli, ag, s.endpoint, s.p256dh, s.auth, Date.now()).run();
  // limite por dono: fica com as mais novas
  await db.prepare(`DELETE FROM push_inscricoes WHERE loja_id = ? AND barbeiro = ? AND IFNULL(cliente_id, '') = ? AND IFNULL(agendamento_id, '') = ?
    AND id NOT IN (SELECT id FROM push_inscricoes WHERE loja_id = ? AND barbeiro = ? AND IFNULL(cliente_id, '') = ? AND IFNULL(agendamento_id, '') = ? ORDER BY id DESC LIMIT ${MAX_POR_DONO})`)
    .bind(lojaId, barb, cli || '', ag || '', lojaId, barb, cli || '', ag || '').run();
  return true;
}
export async function removerInscricao(db, lojaId, endpoint) {
  await db.prepare('DELETE FROM push_inscricoes WHERE loja_id = ? AND endpoint = ?').bind(lojaId, String(endpoint || '').slice(0, 1000)).run();
}

/* ---------- avisos ---------- */
function hm(m) { return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
const DIAS3 = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

// barbeiro: novo agendamento online (chamado pelo POST /api/l/<slug>/agendar)
export async function avisarBarbeiro(env, loja, ag) {
  if (!pushLigado(env)) return 0;
  const r = await env.DB.prepare('SELECT * FROM push_inscricoes WHERE loja_id = ? AND barbeiro = 1').bind(loja.id).all();
  if (!r.results.length) return 0;
  const dia = DIAS3[new Date(ag.data + 'T12:00:00Z').getUTCDay()];
  return enviarPara(env, r.results, {
    title: 'Novo horário', body: `${ag.nome} · ${ag.servicoNome || ''} · ${dia} ${hm(ag.inicio)}`.replace(/ · {2}/, ' · '),
    url: '/b/' + loja.slug + '/painel.html', tag: 'ag-' + ag.id
  });
}

// janela de minutos locais (America/Bahia, como o banco guarda) dos horários que recebem lembrete agora
export function janelaLembrete(agoraMs = Date.now()) {
  const local = Math.floor((agoraMs + FUSO_MIN * 60000) / 60000);       // minutos desde 1970, no horário local
  const faixa = (m) => ({ data: new Date(m * 60000).toISOString().slice(0, 10), min: ((m % 1440) + 1440) % 1440 });
  const de = faixa(local + LEMBRETE_DE), ate = faixa(local + LEMBRETE_ATE);
  if (de.data === ate.data) return [{ data: de.data, de: de.min, ate: ate.min }];
  return [{ data: de.data, de: de.min, ate: 1439 }, { data: ate.data, de: 0, ate: ate.min }];   // virada do dia
}

// horários que precisam de lembrete agora: 25–35 min à frente, não avisados, não cancelados, de loja ativa, com cliente inscrito
export async function lembretesPendentes(db, agoraMs = Date.now()) {
  const fx = janelaLembrete(agoraMs);
  const cond = fx.map(() => '(a.data = ? AND a.inicio BETWEEN ? AND ?)').join(' OR ');
  const args = []; fx.forEach((f) => args.push(f.data, f.de, f.ate));
  const r = await db.prepare(`SELECT a.loja_id, a.id, a.data, a.inicio, a.cliente_id, l.nome AS loja_nome, l.slug
    FROM agendamentos a JOIN lojas l ON l.id = a.loja_id
    WHERE (${cond}) AND a.lembrete_enviado IS NULL AND a.status NOT IN ('cancelado', 'faltou')
      AND IFNULL(l.em_analise, 0) = 0 AND l.situacao <> 'pausada'
      AND EXISTS (SELECT 1 FROM push_inscricoes p WHERE p.loja_id = a.loja_id AND p.barbeiro = 0
        AND ((a.cliente_id IS NOT NULL AND p.cliente_id = a.cliente_id) OR p.agendamento_id = a.id))
    ORDER BY a.data, a.inicio LIMIT 500`).bind(...args).all();
  return r.results;
}

// roda no cron: manda "Seu horário na <loja> é às HH:MM" e marca lembrete_enviado (antes de enviar: nunca duplica)
export async function enviarLembretes(env, agoraMs = Date.now(), opts = {}) {
  if (!pushLigado(env)) return { pendentes: 0, enviados: 0 };
  const lista = await lembretesPendentes(env.DB, agoraMs);
  let enviados = 0;
  for (const a of lista) {
    const m = await env.DB.prepare('UPDATE agendamentos SET lembrete_enviado = ? WHERE loja_id = ? AND id = ? AND lembrete_enviado IS NULL')
      .bind(agoraMs, a.loja_id, a.id).run();
    if (!m.meta || m.meta.changes !== 1) continue;
    const subs = await env.DB.prepare(`SELECT * FROM push_inscricoes WHERE loja_id = ? AND barbeiro = 0
      AND ((? IS NOT NULL AND cliente_id = ?) OR agendamento_id = ?)`).bind(a.loja_id, a.cliente_id, a.cliente_id, a.id).all();
    enviados += await enviarPara(env, subs.results, {
      title: a.loja_nome, body: `Seu horário na ${a.loja_nome} é às ${hm(a.inicio)}`,
      url: '/b/' + a.slug + '/' + (a.cliente_id ? 'conta.html' : ''), tag: 'lembrete-' + a.id
    }, { ttl: 1800, ...opts });
  }
  // inscrições de cliente sem conta de horários que já passaram não servem mais
  await env.DB.prepare(`DELETE FROM push_inscricoes WHERE agendamento_id IS NOT NULL AND NOT EXISTS
    (SELECT 1 FROM agendamentos a WHERE a.loja_id = push_inscricoes.loja_id AND a.id = push_inscricoes.agendamento_id AND a.data >= ?)`)
    .bind(new Date(agoraMs + FUSO_MIN * 60000 - 86400000).toISOString().slice(0, 10)).run();
  return { pendentes: lista.length, enviados };
}
