/* AEGO Barber · mensalidade das barbearias por Pix (sem gateway).
   - Pix "copia e cola" estático (BR Code EMV + CRC16) com o valor do plano e um txid por fatura.
   - Faturas na tabela faturas (migrations/0005_cobranca.sql), criadas sob demanda (não há cron no Pages).
   - Só vale para loja "ativa" (teste, pausada e em análise não são cobradas) e só se PIX_CHAVE existir.
   - 3 dias depois do vencimento sem confirmação: a loja fica bloqueada (agenda fora do ar, painel só com o pagamento).
     O dono confirma o pagamento no /dono/ e a loja volta na hora. */
import { hoje, addDias, aleatorio, hex, idNovo } from './util.js';
import { qrSvg } from './qr.js';

export const AVISO_DIAS = 5;          // banner a partir de 5 dias antes do vencimento
export const TOLERANCIA_DIAS = 3;     // bloqueia depois de 3 dias vencida
const PERIODOS = { semanal: { dias: 7 }, quinzenal: { dias: 14 }, mensal: { meses: 1 }, anual: { meses: 12 } };

export function cobrancaLigada(env) { return !!(env && env.PIX_CHAVE && String(env.PIX_CHAVE).trim()); }
export function cobravel(loja) { return !!loja && !loja.em_analise && loja.situacao === 'ativa'; }

/* ---------- Pix BR Code ---------- */
function semAcento(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 .\-]/g, '').replace(/\s+/g, ' ').trim().toUpperCase(); }
function campo(id, v) { v = String(v); return id + String(v.length).padStart(2, '0') + v; }
export function crc16(s) {
  let c = 0xffff;
  const b = new TextEncoder().encode(s);
  for (const x of b) { c ^= x << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
export function pixCopiaECola({ chave, nome, cidade, valor, txid }) {
  const p = campo('00', '01') +
    campo('26', campo('00', 'br.gov.bcb.pix') + campo('01', String(chave).trim())) +
    campo('52', '0000') + campo('53', '986') +
    (valor > 0 ? campo('54', Number(valor).toFixed(2)) : '') +
    campo('58', 'BR') + campo('59', semAcento(nome).slice(0, 25) || 'AEGO') + campo('60', semAcento(cidade || 'SALVADOR').slice(0, 15) || 'SALVADOR') +
    campo('62', campo('05', String(txid || '***').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***')) + '6304';
  return p + crc16(p);
}
function pixDaFatura(env, f) {
  return pixCopiaECola({ chave: env.PIX_CHAVE, nome: env.PIX_NOME || 'AEGO', cidade: env.PIX_CIDADE || 'SALVADOR', valor: f.valor, txid: f.txid });
}

/* ---------- datas ---------- */
function ultimoDia(a, m) { return new Date(Date.UTC(a, m, 0)).getUTCDate(); }        // m = 1..12
function addMeses(iso, n, diaBase) {
  const [a, m] = iso.split('-').map(Number), t = a * 12 + (m - 1) + n, na = Math.floor(t / 12), nm = t % 12 + 1;
  return na + '-' + String(nm).padStart(2, '0') + '-' + String(Math.min(diaBase, ultimoDia(na, nm))).padStart(2, '0');
}
export function proximoVencimento(iso, periodo, diaBase) {
  const p = PERIODOS[periodo] || PERIODOS.mensal;
  return p.dias ? addDias(iso, p.dias) : addMeses(iso, p.meses, diaBase || Number(iso.slice(8, 10)));
}
function valorDoPlano(precos, loja) {
  const pl = precos.planos[loja.plano] || precos.planos.basico, per = PERIODOS[loja.periodo] ? loja.periodo : 'mensal';
  return Math.round(Number(pl.valores[per] || 0) * 100) / 100;
}
function txidNovo() { return 'AEGO' + hex(aleatorio(9)).toUpperCase(); }               // 22 caracteres, alfanumérico

/* ---------- faturas (criadas sob demanda) ----------
   1ª fatura: criada no 1º acesso como loja ativa, vence um período depois.
   Próximas: a seguinte é criada quando faltam AVISO_DIAS para o vencimento dela.
   Não cria fatura retroativa de mais de 31 dias (ex.: loja que ficou pausada um tempo). */
export async function garantirFaturas(env, loja, precos) {
  if (!cobrancaLigada(env) || !cobravel(loja)) return;
  const db = env.DB, h = hoje(), periodo = PERIODOS[loja.periodo] ? loja.periodo : 'mensal';
  const nova = (venc) => db.prepare(`INSERT OR IGNORE INTO faturas (id, loja_id, competencia, vencimento, valor, plano, periodo, status, txid, criada_em)
                                     VALUES (?, ?, ?, ?, ?, ?, ?, 'aberta', ?, ?)`)
    .bind('f' + idNovo(), loja.id, venc.slice(0, 7), venc, valorDoPlano(precos, loja), loja.plano, periodo, txidNovo(), Date.now()).run();
  // uma leitura só no caso comum (nada a criar nem a marcar); escreve só quando precisa
  const r = await db.prepare(`SELECT MIN(vencimento) AS pri, MAX(vencimento) AS ult,
      SUM(CASE WHEN status = 'aberta' AND vencimento < ?2 THEN 1 ELSE 0 END) AS venceram FROM faturas WHERE loja_id = ?1`).bind(loja.id, h).first();
  if (!r || !r.pri) await nova(proximoVencimento(h, periodo));
  else {
    const diaBase = Number(r.pri.slice(8, 10));
    let prox = proximoVencimento(r.ult, periodo, diaBase);
    for (let i = 0; i < 60 && addDias(prox, -AVISO_DIAS) <= h; i++) {
      if (prox >= addDias(h, -31)) await nova(prox);
      prox = proximoVencimento(prox, periodo, diaBase);
    }
  }
  if (r && r.venceram) await db.prepare(`UPDATE faturas SET status = 'vencida' WHERE loja_id = ? AND status = 'aberta' AND vencimento < ?`).bind(loja.id, h).run();
}

// bloqueada = cobrança ligada, loja ativa e alguma fatura não paga vencida há mais de TOLERANCIA_DIAS
export async function lojaBloqueada(env, loja, precos) {
  if (!cobrancaLigada(env) || !cobravel(loja)) return false;
  await garantirFaturas(env, loja, precos);
  const r = await env.DB.prepare(`SELECT 1 FROM faturas WHERE loja_id = ? AND status <> 'paga' AND vencimento < ? LIMIT 1`)
    .bind(loja.id, addDias(hoje(), -TOLERANCIA_DIAS)).first();
  return !!r;
}

/* ---------- o que o painel do barbeiro recebe ---------- */
export async function cobrancaDoPainel(env, loja, precos) {
  if (!cobrancaLigada(env) || !cobravel(loja)) return { ligada: false };
  await garantirFaturas(env, loja, precos);
  const h = hoje();
  // a fatura em aberto mais antiga (é a que precisa ser paga primeiro)
  const f = await env.DB.prepare(`SELECT * FROM faturas WHERE loja_id = ? AND status <> 'paga' ORDER BY vencimento ASC LIMIT 1`).bind(loja.id).first();
  if (!f) return { ligada: true, fatura: null, mostrar: false, bloqueada: false };
  const mostrar = addDias(f.vencimento, -AVISO_DIAS) <= h;
  const bloqueada = f.vencimento < addDias(h, -TOLERANCIA_DIAS);
  const abertas = await env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(valor), 0) AS total FROM faturas WHERE loja_id = ? AND status <> 'paga' AND vencimento <= ?`)
    .bind(loja.id, addDias(h, AVISO_DIAS)).first();
  const out = { ligada: true, mostrar, bloqueada, hoje: h, bloqueiaEm: addDias(f.vencimento, TOLERANCIA_DIAS + 1),
    fatura: { id: f.id, competencia: f.competencia, vencimento: f.vencimento, valor: f.valor, status: f.vencimento < h ? 'vencida' : 'aberta', txid: f.txid },
    emAberto: { n: abertas ? abertas.n : 1, total: abertas ? abertas.total : f.valor } };
  if (mostrar) {
    out.pix = { copiaECola: pixDaFatura(env, f), nome: env.PIX_NOME || '', chave: env.PIX_CHAVE };
    out.qrSvg = qrSvg(out.pix.copiaECola);
    const lp = precos.pagamento && precos.pagamento[f.plano];
    if (lp && lp[f.periodo]) out.linkPagamento = lp[f.periodo];   // Asaas: cartão de crédito ou boleto
  }
  return out;
}

/* ---------- dono ---------- */
export function deFatura(f) {
  const h = hoje();
  return { id: f.id, lojaId: f.loja_id, competencia: f.competencia, vencimento: f.vencimento, valor: f.valor, plano: f.plano, periodo: f.periodo,
    status: f.status === 'paga' ? 'paga' : (f.vencimento < h ? 'vencida' : 'aberta'), pagoEm: f.pago_em || null, txid: f.txid,
    bloqueando: f.status !== 'paga' && f.vencimento < addDias(h, -TOLERANCIA_DIAS) };
}
