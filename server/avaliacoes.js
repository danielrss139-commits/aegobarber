/* AEGO Barber · avaliações reais da barbearia
   GET  /api/l/<slug>/avaliacoes   { lista (só visíveis), media, total, minha?, podeAvaliar }
   POST /api/l/<slug>/avaliar      { estrelas, texto }  conta de cliente DESTA loja + atendimento passado
   Painel: avaliacoes() e ocultarAvaliacao(id, oculta), sempre filtrando pela loja da sessão. */
import { json, erro, ErroApi, ipDe, txt, contar, hoje, minutoAgora, idNovo } from './util.js';
import { clienteDaSessao } from './clientes.js';

const LIM_CLI_HORA = 10, LIM_IP_HORA = 30;

export function nomeCurto(n) {
  const p = txt(n, 80).split(' ').filter(Boolean);
  if (!p.length) return 'Cliente';
  const prim = p[0].slice(0, 20);
  return p.length > 1 ? prim + ' ' + p[p.length - 1].charAt(0).toUpperCase() + '.' : prim;
}
function deAv(r, painel) {
  const o = { id: r.id, nome: r.nome, estrelas: r.estrelas, texto: r.texto, data: new Date(r.criado_em - 3 * 3600000).toISOString().slice(0, 10) };
  if (painel) o.oculta = !!r.oculta;
  return o;
}
// atendimento passado (não cancelado nem falta) deste cliente nesta loja
async function jaFoiAtendido(db, lojaId, cliId) {
  const r = await db.prepare(`SELECT 1 AS x FROM agendamentos WHERE loja_id = ? AND cliente_id = ? AND status NOT IN ('cancelado', 'faltou')
    AND (data < ? OR (data = ? AND inicio <= ?)) LIMIT 1`).bind(lojaId, cliId, hoje(), hoje(), minutoAgora()).first();
  return !!r;
}
async function resumo(db, lojaId) {
  const r = await db.prepare('SELECT COUNT(*) AS n, AVG(estrelas) AS m FROM avaliacoes WHERE loja_id = ? AND oculta = 0').bind(lojaId).first();
  return { total: r ? r.n : 0, media: r && r.n ? Math.round(r.m * 10) / 10 : 0 };
}

export async function rotaAvaliacoes(env, request, loja, fn, metodo, lerJSON) {
  const db = env.DB;
  if (fn === 'avaliacoes' && metodo === 'GET') {
    const cli = await clienteDaSessao(env, request, loja);
    const l = await db.prepare('SELECT * FROM avaliacoes WHERE loja_id = ? AND oculta = 0 ORDER BY criado_em DESC LIMIT 30').bind(loja.id).all();
    const out = Object.assign({ lista: l.results.map((r) => deAv(r)) }, await resumo(db, loja.id), { logado: !!cli, podeAvaliar: false, minha: null });
    if (cli) {
      out.podeAvaliar = await jaFoiAtendido(db, loja.id, cli.id);
      const m = await db.prepare('SELECT * FROM avaliacoes WHERE loja_id = ? AND cliente_id = ?').bind(loja.id, cli.id).first();
      if (m) out.minha = deAv(m);
    }
    return json({ ok: true, r: out });
  }
  if (fn === 'avaliar' && metodo === 'POST') {
    const c = await lerJSON(request, 4000);
    const cli = await clienteDaSessao(env, request, loja);
    if (!cli) return erro('login', 401, 'Entre na sua conta para avaliar.');
    if (await contar(db, 'av:ip:' + ipDe(request), 3600) > LIM_IP_HORA || await contar(db, 'av:cli:' + loja.id + ':' + cli.id, 3600) > LIM_CLI_HORA) return erro('limite', 429);
    const e = parseInt(c && c.estrelas, 10);
    if (!(e >= 1 && e <= 5)) return erro('invalido', 400, 'Escolha de 1 a 5 estrelas.');
    if (!(await jaFoiAtendido(db, loja.id, cli.id))) return erro('sem-atendimento', 403, 'Só quem já foi atendido aqui pode avaliar.');
    const texto = txt(c.texto, 500);
    await db.prepare(`INSERT INTO avaliacoes (id, loja_id, cliente_id, nome, estrelas, texto, criado_em, oculta) VALUES (?, ?, ?, ?, ?, ?, ?, 0)
      ON CONFLICT(loja_id, cliente_id) DO UPDATE SET nome = excluded.nome, estrelas = excluded.estrelas, texto = excluded.texto, criado_em = excluded.criado_em`)
      .bind('av_' + idNovo(), loja.id, cli.id, nomeCurto(cli.nome), e, texto, Date.now()).run();
    const m = await db.prepare('SELECT * FROM avaliacoes WHERE loja_id = ? AND cliente_id = ?').bind(loja.id, cli.id).first();
    return json({ ok: true, r: Object.assign({ minha: deAv(m), oculta: !!m.oculta }, await resumo(db, loja.id)) });
  }
  return null;
}

export const PAINEL_AV = {
  async avaliacoes(env, loja) {
    const l = await env.DB.prepare('SELECT * FROM avaliacoes WHERE loja_id = ? ORDER BY criado_em DESC LIMIT 200').bind(loja.id).all();
    return l.results.map((r) => deAv(r, true));
  },
  async ocultarAvaliacao(env, loja, [id, oculta]) {
    const r = await env.DB.prepare('UPDATE avaliacoes SET oculta = ? WHERE loja_id = ? AND id = ?').bind(oculta ? 1 : 0, loja.id, String(id)).run();
    if (!r.meta || !r.meta.changes) throw new ErroApi('nao-encontrado', 404);
    return { id: String(id), oculta: !!oculta };
  }
};
