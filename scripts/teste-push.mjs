// AEGO Barber · teste do Web Push (Node 22+, sem dependências): criptografia RFC 8291 contra o vetor do RFC,
// ida e volta (cifra -> decifra com a chave do "navegador"), JWT VAPID (assinatura ES256 conferida) e janela do lembrete.
// Uso: node scripts/teste-push.mjs
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const P = await import(join(RAIZ, 'server/push.js'));
const { cifrar, b64u, deB64u, jwtVapid, janelaLembrete, inscricaoOk } = P;
const enc = new TextEncoder(), dec = new TextDecoder();
let ok = 0, falhas = 0;
function checa(c, nome, extra) { if (c) ok++; else { falhas++; console.log('  FALHOU:', nome, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); } }

/* ---------- decifrar (lado do navegador), para a ida e volta ---------- */
async function hmac(k, d) { const c = await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return new Uint8Array(await crypto.subtle.sign('HMAC', c, d)); }
async function hkdf(s, ikm, info, n) { const prk = await hmac(s, ikm); const i = new Uint8Array(info.length + 1); i.set(info); i[info.length] = 1; return (await hmac(prk, i)).slice(0, n); }
const junta = (...p) => { const r = new Uint8Array(p.reduce((t, x) => t + x.length, 0)); let o = 0; for (const x of p) { r.set(x, o); o += x.length; } return r; };
async function decifrar(corpo, uaPriv, uaPub, auth) {
  const sal = corpo.slice(0, 16), rs = new DataView(corpo.buffer, corpo.byteOffset + 16, 4).getUint32(0), n = corpo[20];
  const asPub = corpo.slice(21, 21 + n), cif = corpo.slice(21 + n);
  const asKey = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, uaPriv, 256));
  const ikm = await hkdf(auth, ecdh, junta(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const cek = await hkdf(sal, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sal, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const claro = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, k, cif));
  let fim = claro.length - 1; while (fim >= 0 && claro[fim] === 0) fim--;
  return { rs, delim: claro[fim], texto: dec.decode(claro.slice(0, fim)) };
}

console.log('# RFC 8291, apêndice A (vetor oficial)');
{
  const V = {
    texto: 'When I grow up, I want to be a watermelon',
    asPub: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
    asPriv: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg',
    uaPub: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    uaPriv: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
    sal: 'DGv6ra1nlYgDCS1FRnbzlw',
    saida: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
  };
  const ap = deB64u(V.asPub);
  const out = await cifrar(V.texto, V.uaPub, V.auth, { sal: deB64u(V.sal),
    chaveEfemera: { publica: ap, privadaJwk: { kty: 'EC', crv: 'P-256', x: b64u(ap.slice(1, 33)), y: b64u(ap.slice(33)), d: V.asPriv } } });
  checa(b64u(out) === V.saida, 'cifra igual ao vetor do RFC 8291', b64u(out));
  const up = deB64u(V.uaPub);
  const uaPriv = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64u(up.slice(1, 33)), y: b64u(up.slice(33)), d: V.uaPriv }, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const d = await decifrar(deB64u(V.saida), uaPriv, up, deB64u(V.auth));
  checa(d.texto === V.texto && d.rs === 4096 && d.delim === 2, 'vetor do RFC decifra', d);
}

console.log('# ida e volta com chaves novas');
{
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const uaPub = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey)), auth = crypto.getRandomValues(new Uint8Array(16));
  const msg = JSON.stringify({ title: 'Barbearia Ação', body: 'Seu horário na Barbearia Ação é às 15:30', url: '/b/x/conta.html' });
  const c1 = await cifrar(msg, b64u(uaPub), b64u(auth)), c2 = await cifrar(msg, b64u(uaPub), b64u(auth));
  const d = await decifrar(c1, ua.privateKey, uaPub, auth);
  checa(d.texto === msg && d.delim === 2, 'decifra a mensagem (acentos inclusive)', d);
  checa(b64u(c1) !== b64u(c2), 'sal e chave efêmera mudam a cada envio');
  const errado = crypto.getRandomValues(new Uint8Array(16));
  let falhou = false; try { await decifrar(c1, ua.privateKey, uaPub, errado); } catch (e) { falhou = true; }
  checa(falhou, 'auth errado não decifra');
  checa(inscricaoOk({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: b64u(uaPub), auth: b64u(auth) } }) !== null, 'inscrição válida aceita');
  checa(inscricaoOk({ endpoint: 'https://evil.example.com/x', keys: { p256dh: b64u(uaPub), auth: b64u(auth) } }) === null, 'endpoint fora dos serviços de push recusado');
  checa(inscricaoOk({ endpoint: 'http://fcm.googleapis.com/x', keys: { p256dh: b64u(uaPub), auth: b64u(auth) } }) === null, 'endpoint sem https recusado');
  checa(inscricaoOk({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'abc', auth: b64u(auth) } }) === null, 'chave p256dh inválida recusada');
}

console.log('# JWT VAPID (ES256)');
{
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey)), jwk = await crypto.subtle.exportKey('jwk', par.privateKey);
  const env = { VAPID_PUBLIC: b64u(pub), VAPID_PRIVATE_KEY: jwk.d };
  const t = await jwtVapid(env, 'https://fcm.googleapis.com/fcm/send/abc', 1700000000000);
  const [h, c, s] = t.split('.');
  const corpo = JSON.parse(dec.decode(deB64u(c)));
  checa(JSON.parse(dec.decode(deB64u(h))).alg === 'ES256' && corpo.aud === 'https://fcm.googleapis.com' && corpo.exp === 1700000000 + 43200 && /^mailto:/.test(corpo.sub), 'cabeçalho e corpo do JWT', corpo);
  checa(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, par.publicKey, deB64u(s), enc.encode(h + '.' + c)) && deB64u(s).length === 64, 'assinatura ES256 confere com a chave pública');
}

console.log('# janela do lembrete (horário da Bahia, UTC-3)');
{
  const em = (iso) => Date.parse(iso);   // instante UTC
  let j = janelaLembrete(em('2026-12-10T17:00:00Z'));   // 14:00 local
  checa(j.length === 1 && j[0].data === '2026-12-10' && j[0].de === 14 * 60 + 25 && j[0].ate === 14 * 60 + 35, '14:00 -> 14:25..14:35', j);
  j = janelaLembrete(em('2026-12-11T02:40:00Z'));        // 23:40 local do dia 10
  checa(j.length === 1 && j[0].data === '2026-12-11' && j[0].de === 5 && j[0].ate === 15, '23:40 -> dia seguinte 00:05..00:15', j);
  j = janelaLembrete(em('2026-12-11T02:30:00Z'));        // 23:30 local
  checa(j.length === 2 && j[0].data === '2026-12-10' && j[0].de === 23 * 60 + 55 && j[0].ate === 1439 && j[1].data === '2026-12-11' && j[1].de === 0 && j[1].ate === 5, 'virada do dia: 23:55..23:59 + 00:00..00:05', j);
}
console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
