/* AEGO Barber · v80 · "Sua barbearia" (configurações do site que o barbeiro edita no painel).
   Fica em lojas.dados:
     whatsapp, endereco, bairroCidade (já existiam)
     site: { frase, anoFundacao, clientes, album: [{ n, legenda, v }] }
   As fotos do álbum ficam numa tabela própria (loja_fotos) para não pesar a linha da loja,
   e saem por /b/<slug>/album-<n>.img?v=<v>. A tabela é criada sozinha na 1ª vez (e também está em migrations/0009). */
import { ErroApi, txt, soDigitos } from './util.js';

export const ALBUM_MAX = 6;
const FOTO_MAX = 420000;   // ~300 KB de imagem (o painel reduz para 1280 px antes de enviar)
let tabelaOk = false;

function parse(s, d) { try { const v = JSON.parse(s); return v == null ? d : v; } catch (e) { return d; } }
function inval(m) { return new ErroApi('invalido', 400, m); }
export async function garantirTabela(db) {
  if (tabelaOk) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS loja_fotos (loja_id TEXT NOT NULL, n INTEGER NOT NULL, foto TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (loja_id, n))').run();
  tabelaOk = true;
}
function anoAtual() { return new Date(Date.now() - 3 * 3600000).getUTCFullYear(); }

/* o que conta no progresso (mesma lista do painel) */
export function progresso(d) {
  const s = d.site || {};
  const itens = {
    frase: !!s.frase,
    album: Array.isArray(s.album) && s.album.length > 0,
    endereco: !!(d.endereco && d.bairroCidade),
    whatsapp: !!d.whatsapp,
    ano: !!s.anoFundacao,
    clientes: !!s.clientes
  };
  const feitos = Object.values(itens).filter(Boolean).length;
  return { itens, feitos, total: Object.keys(itens).length };
}

export function barbeariaDe(loja) {
  const d = parse(loja.dados, {}), s = d.site || {};
  return {
    nome: loja.nome, whatsapp: d.whatsapp || '', endereco: d.endereco || '', bairroCidade: d.bairroCidade || '',
    frase: s.frase || '', anoFundacao: s.anoFundacao || '', clientes: s.clientes || '',
    album: (s.album || []).map((a) => ({ n: a.n, legenda: a.legenda || '', foto: 'album-' + a.n + '.img?v=' + (a.v || 1) })),
    albumMax: ALBUM_MAX, progresso: progresso(d), pulou: !!s.pulou
  };
}

/* bloco "site" que vai para o loja.config.js (só o que a barbearia preencheu) */
export function siteParaConfig(d) {
  const s = d.site || {}, o = {};
  if (s.frase) o.frase = s.frase;
  if (s.anoFundacao) o.anos = Math.max(1, anoAtual() - s.anoFundacao);
  if (s.anoFundacao) o.anoFundacao = s.anoFundacao;
  if (s.clientes) o.clientes = s.clientes;
  if (Array.isArray(s.album) && s.album.length) o.album = s.album.map((a) => ({ foto: 'album-' + a.n + '.img?v=' + (a.v || 1), legenda: a.legenda || '' }));
  return o;
}

async function gravar(env, loja, d) {
  await env.DB.prepare('UPDATE lojas SET dados = ?, versao = versao + 1 WHERE id = ?').bind(JSON.stringify(d), loja.id).run();
  loja.dados = JSON.stringify(d);
  return barbeariaDe(loja);
}

export const PAINEL_BARB = {
  async barbearia(env, loja) { return barbeariaDe(loja); },

  // salva só os campos enviados ('' apaga o campo)
  async salvarBarbearia(env, loja, [c]) {
    c = c || {};
    const d = parse(loja.dados, {}), s = Object.assign({}, d.site || {});
    if (c.frase != null) s.frase = txt(c.frase, 90);
    if (c.anoFundacao != null) {
      if (c.anoFundacao === '' || c.anoFundacao === 0) delete s.anoFundacao;
      else { const a = parseInt(c.anoFundacao, 10); if (!(a >= 1900 && a <= anoAtual())) throw inval('ano'); s.anoFundacao = a; }
    }
    if (c.clientes != null) {
      if (c.clientes === '' || c.clientes === 0) delete s.clientes;
      else { const n = parseInt(soDigitos(c.clientes), 10); if (!(n >= 1 && n <= 10000000)) throw inval('clientes'); s.clientes = n; }
    }
    if (c.legendas && typeof c.legendas === 'object') (s.album || []).forEach((a) => { if (c.legendas[a.n] != null) a.legenda = txt(c.legendas[a.n], 40); });
    if (c.pulou != null) s.pulou = !!c.pulou;
    if (c.whatsapp != null) {
      let z = soDigitos(c.whatsapp);
      if (z && z.length <= 11) z = '55' + z;
      if (z && (z.length < 12 || z.length > 13)) throw inval('whatsapp');
      d.whatsapp = z;
    }
    if (c.endereco != null) d.endereco = txt(c.endereco, 120);
    if (c.bairroCidade != null) d.bairroCidade = txt(c.bairroCidade, 60);
    d.site = s;
    return gravar(env, loja, d);
  },

  async salvarFotoAlbum(env, loja, [foto, legenda, n]) {
    if (typeof foto !== 'string' || foto.length > FOTO_MAX || !/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(foto)) throw inval('foto');
    await garantirTabela(env.DB);
    const d = parse(loja.dados, {}), s = Object.assign({}, d.site || {}), album = (s.album || []).slice();
    let item = n != null ? album.find((a) => a.n === parseInt(n, 10)) : null;
    if (!item) {
      if (album.length >= ALBUM_MAX) throw new ErroApi('album-cheio', 400, 'O álbum já tem ' + ALBUM_MAX + ' fotos.');
      const usados = album.map((a) => a.n);
      let livre = 0; while (usados.indexOf(livre) >= 0) livre++;
      item = { n: livre, legenda: '', v: 0 };
      album.push(item);
    }
    item.v = (item.v || 0) + 1;
    if (legenda != null) item.legenda = txt(legenda, 40);
    await env.DB.prepare('INSERT OR REPLACE INTO loja_fotos (loja_id, n, foto, em) VALUES (?, ?, ?, ?)').bind(loja.id, item.n, foto, Date.now()).run();
    s.album = album; d.site = s;
    return gravar(env, loja, d);
  },

  async removerFotoAlbum(env, loja, [n]) {
    n = parseInt(n, 10);
    await garantirTabela(env.DB);
    const d = parse(loja.dados, {}), s = Object.assign({}, d.site || {});
    s.album = (s.album || []).filter((a) => a.n !== n);
    await env.DB.prepare('DELETE FROM loja_fotos WHERE loja_id = ? AND n = ?').bind(loja.id, n).run();
    d.site = s;
    return gravar(env, loja, d);
  }
};

/* /b/<slug>/album-<n>.img */
export async function fotoAlbum(env, loja, n) {
  await garantirTabela(env.DB);
  const r = await env.DB.prepare('SELECT foto FROM loja_fotos WHERE loja_id = ? AND n = ?').bind(loja.id, n).first();
  const m = r && /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(r.foto);
  if (!m) return null;
  return { tipo: m[1], bin: Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)) };
}
