/* AEGO Barber · utilidades do servidor (Cloudflare Pages Functions)
   Senhas: PBKDF2-SHA256 (WebCrypto, 100.000 iterações, sal aleatório de 16 bytes).
   Sessão: token aleatório de 32 bytes no cookie httpOnly; no banco fica só o SHA-256 do token. */

export const ITER = 100000;               // máximo aceito pelo WebCrypto do Cloudflare
export const SESSAO_DIAS = 30;
export const COOKIE = 'aego_s';
export const FUSO_MIN = -180;             // America/Bahia (UTC-3, sem horário de verão)

const enc = new TextEncoder();

export function b64(buf) {
  let s = ''; const a = new Uint8Array(buf);
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s);
}
export function hex(buf) { return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join(''); }
export function aleatorio(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return a; }
export function idNovo() { return Date.now().toString(36) + hex(aleatorio(5)); }

export async function hashSenha(senha, salB64, iter = ITER) {
  const sal = salB64 ? Uint8Array.from(atob(salB64), (c) => c.charCodeAt(0)) : aleatorio(16);
  const chave = await crypto.subtle.importKey('raw', enc.encode(String(senha)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iter }, chave, 256);
  return { hash: b64(bits), sal: b64(sal), iter };
}
// comparação em tempo constante
export function iguais(a, b) {
  a = String(a); b = String(b);
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
export async function sha256(txt) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(String(txt)))); }

// senha forte: 10+ caracteres, com minúscula, maiúscula, número e símbolo
export function senhaForte(s) {
  s = String(s || '');
  return s.length >= 10 && s.length <= 128 && /[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s) && /[^A-Za-z0-9]/.test(s);
}
export function gerarSenha() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ', a = 'abcdefghijkmnpqrstuvwxyz', n = '23456789', s = '!@#$%&*?';
  const todos = A + a + n + s, r = aleatorio(18);
  let out = [A[r[0] % A.length], a[r[1] % a.length], n[r[2] % n.length], s[r[3] % s.length]];
  for (let i = 4; i < 16; i++) out.push(todos[r[i] % todos.length]);
  // embaralha
  const r2 = aleatorio(16);
  for (let i = out.length - 1; i > 0; i--) { const j = r2[i] % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join('');
}

/* ---------- datas no fuso da barbearia ---------- */
export function agoraLocal() { return new Date(Date.now() + FUSO_MIN * 60000); }
export function hoje() { return agoraLocal().toISOString().slice(0, 10); }
export function minutoAgora() { const d = agoraLocal(); return d.getUTCHours() * 60 + d.getUTCMinutes(); }
export function addDias(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export function diaSemana(iso) { return new Date(iso + 'T12:00:00Z').getUTCDay(); }
export function dataOk(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T12:00:00Z')) && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s; }
export function hhmm(m) { return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }

/* ---------- textos ---------- */
// tira caracteres de controle e < > (o front também escapa tudo ao mostrar)
export function txt(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 200); }
export function soDigitos(v) { return String(v || '').replace(/\D/g, ''); }
export function emailOk(e) { return typeof e === 'string' && e.length <= 120 && /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(e); }
export function slugOk(s) { return typeof s === 'string' && /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(s); }
export function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

/* ---------- respostas ---------- */
export const CABECALHOS_SEG = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Cross-Origin-Opener-Policy': 'same-origin'
};
export const CSP_APP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-src 'none'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'";

export function json(corpo, status = 200, extra = {}) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, CABECALHOS_SEG, extra)
  });
}
export function erro(code, status = 400, msg) { return json({ ok: false, erro: code, msg: msg || undefined }, status); }
export class ErroApi extends Error { constructor(code, status = 400, msg) { super(msg || code); this.code = code; this.status = status; } }

export function ipDe(request) { return request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '0.0.0.0'; }

export function lerCookie(request, nome) {
  const c = request.headers.get('Cookie') || '';
  const m = c.split(/;\s*/).find((p) => p.startsWith(nome + '='));
  return m ? decodeURIComponent(m.slice(nome.length + 1)) : '';
}
export function cookieSessao(token, maxAge, https) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}` + (https ? '; Secure' : '');
}

/* ---------- limite de tentativas (tabela limites) ----------
   Soma 1 na chave e devolve o total dentro da janela. Atômico (um só comando). */
export async function contar(db, chave, janelaSeg) {
  const agora = Date.now(), ate = agora + janelaSeg * 1000;
  const r = await db.prepare(
    `INSERT INTO limites (chave, n, ate) VALUES (?1, 1, ?2)
     ON CONFLICT(chave) DO UPDATE SET n = CASE WHEN limites.ate < ?3 THEN 1 ELSE limites.n + 1 END,
                                      ate = CASE WHEN limites.ate < ?3 THEN ?2 ELSE limites.ate END
     RETURNING n, ate`).bind(chave, ate, agora).first();
  return r ? r.n : 1;
}
export async function ver(db, chave) {
  const r = await db.prepare('SELECT n, ate FROM limites WHERE chave = ?').bind(chave).first();
  return r && r.ate >= Date.now() ? r.n : 0;
}
export async function zerar(db, chave) { await db.prepare('DELETE FROM limites WHERE chave = ?').bind(chave).run(); }
