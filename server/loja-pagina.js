/* AEGO Barber · páginas de cada barbearia: /b/<slug>/...
   Usa os MESMOS arquivos do app (pasta /demo/), trocando só:
     loja.config.js  -> gerado a partir do cadastro da loja no banco
     manifest*.json  -> nome da loja (start_url/scope relativos: ficam dentro de /b/<slug>/)
     logo-loja.png   -> logo enviado no cadastro
   e tirando dos HTML os scripts da demonstração/Firebase (a loja usa db-api.js).
   Loja pausada (ou teste vencido): o cliente vê "temporariamente indisponível"; o painel abre e mostra o aviso do plano. */
import { lojaPorSlug, situacaoEfetiva, PRECOS } from './api.js';
import { lojaBloqueada } from './cobranca.js';
import { CABECALHOS_SEG, CSP_APP, esc } from './util.js';
import { siteParaConfig, fotoAlbum } from './barbearia.js';

const SUPORTE_ZAP = '5571983901535';
const HTML = { '': '/demo/', 'index.html': '/demo/', 'agendar.html': '/demo/', 'painel.html': '/demo/painel', 'conta.html': '/demo/conta', 'site.html': '/demo/site', 'site': '/demo/site' };
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];

function hm(m) { return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
function parse(s, d) { try { const v = JSON.parse(s); return v == null ? d : v; } catch (e) { return d; } }
// nome curto automático (ícone do app, título no iPhone): tira o genérico "Barbearia/Studio…" e corta em palavra inteira
export function nomeCurtoDe(nome, max) {
  let n = String(nome || '').trim().replace(/\s+/g, ' ');
  const sem = n.replace(/^(barbearia|barber\s*shop|barbershop|barber|studio|est[uú]dio|sal[aã]o)\s+(d[aeo]s?\s+)?/i, '');
  if (n.length > max && sem.length >= 3) n = sem;
  if (n.length <= max) return n;
  const corte = n.slice(0, max + 1), i = corte.lastIndexOf(' ');
  return (i >= 3 ? corte.slice(0, i) : n.slice(0, max)).trim();
}
function cab(extra) { return Object.assign({}, CABECALHOS_SEG, extra || {}); }

function configJS(l, env) {
  const d = parse(l.dados, {}), cfg = parse(l.config, null), horario = {};
  DIAS.forEach((k, i) => { const f = cfg && cfg.horarios && cfg.horarios[i]; horario[k] = f ? [hm(f[0]), hm(f[1])] : null; });
  const LOJA = {
    nomeLoja: l.nome, nomeCurto: d.nomeCurto || nomeCurtoDe(l.nome, 20), slogan: d.slogan || 'Marque seu horário em um minuto.',
    logo: l.logo ? 'logo-loja.png' : 'img/aego-escudo.png', monograma: '', corDestaque: d.cor || '#151515',
    fundo: { imagem: '', escurecer: 0.55 }, whatsapp: d.whatsapp || '', instagram: d.instagram || '', email: '',
    endereco: d.endereco || '', bairroCidade: d.bairroCidade || '', mapa: '', avaliacao: null,
    servicos: parse(l.servicos, []).filter((s) => s.ativo !== false).map((s) => ({ id: s.id, nome: s.nome, preco: s.preco, minutos: s.duracao, icone: s.icone, foto: s.foto, descricao: s.descricao })),
    horario, almoco: cfg && cfg.almoco ? [hm(cfg.almoco[0]), hm(cfg.almoco[1])] : null,
    intervaloMinutos: cfg && cfg.intervalo ? Math.max(15, Math.round(cfg.intervalo / 15) * 15) : 15,
    diasAntecedencia: d.diasAntecedencia || 60, galeria: [], equipe: d.equipe || [], site: siteParaConfig(d),
    demo: false, api: true, slug: l.slug, situacao: situacaoEfetiva(l), plano: l.plano, periodo: l.periodo || 'mensal', testeAte: l.teste_ate || '', suporteZap: SUPORTE_ZAP,
    vapid: (env && env.VAPID_PUBLIC && env.VAPID_PRIVATE_KEY) ? String(env.VAPID_PUBLIC) : ''
  };
  return '/* gerado pelo servidor para ' + l.slug + ' */\nwindow.LOJA = ' + JSON.stringify(LOJA).replace(/</g, '\\u003c') + ';\n';
}

function manifesto(l, painel) {
  return JSON.stringify({
    name: painel ? l.nome + ' · Painel' : l.nome, short_name: (painel ? 'Painel ' : '') + nomeCurtoDe(parse(l.dados, {}).nomeCurto || l.nome, 12),
    description: painel ? 'Agenda, atendimentos e caixa da barbearia.' : 'Marque seu horário em um minuto.',
    lang: 'pt-BR', id: './' + (painel ? 'painel.html' : ''), start_url: painel ? 'painel.html' : './', scope: './', display: 'standalone', orientation: 'portrait',
    background_color: '#acaaa6', theme_color: '#acaaa6',   // = cor da tela de abertura (boot.js), sem salto de cor
    icons: [
      // v53: logo sem fundo (any) para o splash do Android; maskable separado, logo na zona segura sobre o cinza do tema
      { src: 'icons/aego-any-192.png?v=53', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icons/aego-any-512.png?v=53', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icons/aego-maskable-192.png?v=53', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: 'icons/aego-maskable-512.png?v=53', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  });
}

export function paginaSimples(titulo, corpo, status = 200) {
  const h = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)}</title><link rel="stylesheet" href="/legal.css"></head><body><main class="simples">${corpo}</main></body></html>`;
  return new Response(h, { status, headers: cab({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': CSP_APP }) });
}

function indisponivel(l) {
  const d = parse(l.dados, {});
  return paginaSimples(l.nome + ' · indisponível',
    `<h1>${esc(l.nome)}</h1><p>A agenda online está <b>temporariamente indisponível</b>.</p>
     <p>Para marcar seu horário, fale direto com a barbearia.</p>
     ${d.whatsapp ? `<p><a class="botao" href="https://wa.me/${esc(d.whatsapp)}" rel="noopener noreferrer" target="_blank">Falar no WhatsApp</a></p>` : ''}
     <p class="mini">Agenda por AEGO Barber</p>`, 503);
}

// mensalidade vencida há mais de 3 dias: mensagem neutra para o cliente (sem falar de cobrança)
function agendaIndisponivel(l) {
  const d = parse(l.dados, {});
  return paginaSimples(l.nome + ' · agenda indisponível',
    `<h1>${esc(l.nome)}</h1><p><b>Agenda indisponível no momento.</b></p>
     <p>Para marcar seu horário, fale direto com a barbearia.</p>
     ${d.whatsapp ? `<p><a class="botao" href="https://wa.me/${esc(d.whatsapp)}" rel="noopener noreferrer" target="_blank">Falar no WhatsApp</a></p>` : ''}
     <p class="mini">Agenda por AEGO Barber</p>`, 503);
}

function emAnalise(l, painel) {
  return paginaSimples(l.nome + ' · em análise',
    `<h1>Loja em análise</h1><p>Recebemos o cadastro da <b>${esc(l.nome)}</b>. A equipe AEGO está conferindo os dados.</p>
     <p>${painel ? 'O painel libera assim que o cadastro for aprovado. Vamos avisar pelo WhatsApp.' : 'A agenda online desta barbearia abre em breve.'}</p>
     ${painel ? `<p><a class="botao" href="https://wa.me/${SUPORTE_ZAP}?text=${encodeURIComponent('Olá, AEGO! Quero saber do cadastro da ' + l.nome + '.')}" rel="noopener noreferrer" target="_blank">Falar com a AEGO</a></p>` : ''}
     <p class="mini">AEGO Barber</p>`, 503);
}

export async function onRequest(ctx) {
  const { request, env, params } = ctx;
  const url = new URL(request.url);
  const slug = String(params.slug || '').toLowerCase();
  const partes = Array.isArray(params.arquivo) ? params.arquivo : (params.arquivo ? [params.arquivo] : []);
  const arquivo = partes.join('/');
  if (!env.DB) return paginaSimples('Em configuração', '<h1>Em configuração</h1><p>O sistema está sendo preparado. Volte em alguns minutos.</p>', 503);
  if (!partes.length && !url.pathname.endsWith('/')) return Response.redirect(url.origin + url.pathname + '/' + url.search, 301);

  const loja = await lojaPorSlug(env.DB, slug);
  if (!loja) return paginaSimples('Barbearia não encontrada', '<h1>Barbearia não encontrada</h1><p>Confira o endereço do link.</p><p><a class="botao" href="/">Conhecer a AEGO Barber</a></p>', 404);
  const sit = situacaoEfetiva(loja);

  if (arquivo === 'loja.config.js') return new Response(configJS(loja, env), { headers: cab({ 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' }) });
  if (arquivo === 'manifest.json' || arquivo === 'manifest-cliente.json')
    return new Response(manifesto(loja, arquivo === 'manifest.json'), { headers: cab({ 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-cache' }) });
  if (arquivo === 'logo-loja.png') {
    const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(loja.logo || '');
    if (!m) return env.ASSETS.fetch(new Request(new URL('/demo/img/aego-escudo.png', url)));
    const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    return new Response(bin, { headers: cab({ 'Content-Type': m[1], 'Cache-Control': 'public, max-age=300' }) });
  }

  // v81: imagem da prévia do link (WhatsApp, Instagram): 1ª foto do álbum da loja; sem álbum, a imagem padrão
  if (arquivo === 'og.img') {
    const p1 = await env.DB.prepare('SELECT MIN(n) AS n FROM loja_fotos WHERE loja_id = ?').bind(loja.id).first().catch(() => null);
    const f = p1 && p1.n != null ? await fotoAlbum(env, loja, p1.n).catch(() => null) : null;
    if (!f) return env.ASSETS.fetch(new Request(new URL('/demo/img/og.png', url)));
    return new Response(f.bin, { headers: cab({ 'Content-Type': f.tipo, 'Cache-Control': 'public, max-age=3600' }) });
  }

  const mAlb = /^album-(\d)\.img$/.exec(arquivo);
  if (mAlb) {
    const f = await fotoAlbum(env, loja, +mAlb[1]);
    if (!f) return new Response('Não encontrado', { status: 404 });
    return new Response(f.bin, { headers: cab({ 'Content-Type': f.tipo, 'Cache-Control': 'public, max-age=31536000, immutable' }) });
  }

  if (Object.prototype.hasOwnProperty.call(HTML, arquivo)) {
    if (sit === 'analise') return emAnalise(loja, arquivo === 'painel.html');
    if (sit === 'pausada' && arquivo !== 'painel.html') return indisponivel(loja);
    if (arquivo !== 'painel.html' && await lojaBloqueada(env, loja, PRECOS)) return agendaIndisponivel(loja);
    const r = await env.ASSETS.fetch(new Request(new URL(HTML[arquivo], url)));
    if (!r.ok) return r;
    const tirar = { 'firebase-config.js': 1, 'db-firebase.js': 1, 'db-demo.js': 1 };
    // nome da loja já no HTML (título da aba, prévia do link no WhatsApp, nome do app no iPhone): nunca "Sua Barbearia"
    const dd = parse(loja.dados, {}), nome = String(loja.nome || '').trim() || 'Barbearia';
    const pag = arquivo === 'painel.html' ? 'Painel' : arquivo === 'conta.html' ? 'Minha conta' : /^site/.test(arquivo) ? 'Conheça' : 'Agendar';
    const desc = 'Agende seu horário na ' + nome + (dd.bairroCidade ? ', ' + dd.bairroCidade : '') + '.';
    const novo = new HTMLRewriter()
      .on('title', { element(e) { e.setInnerContent(pag + ' · ' + nome); } })
      .on('meta[name="description"]', { element(e) { e.setAttribute('content', desc); } })
      .on('meta[name="apple-mobile-web-app-title"]', { element(e) { e.setAttribute('content', dd.nomeCurto || nomeCurtoDe(nome, 20)); } })
      .on('meta[property="og:title"]', { element(e) { e.setAttribute('content', nome); } })
      .on('meta[property="og:description"]', { element(e) { e.setAttribute('content', desc); } })
      .on('meta[property="og:image"]', { element(e) { e.setAttribute('content', url.origin + '/b/' + slug + '/og.img'); } })
      .on('meta[property="og:url"]', { element(e) { e.setAttribute('content', url.origin + url.pathname); } })
      .on('link[rel="icon"]', { element(e) { if (loja.logo) e.setAttribute('href', 'logo-loja.png'); } })
      .on('link[rel="apple-touch-icon"]', { element(e) { if (loja.logo) e.setAttribute('href', 'logo-loja.png'); } })
      // textos do topo já vêm preenchidos do servidor (sem espaço vazio enquanto o JS carrega); comum.js reescreve igual
      .on('[data-loja]', { element(e) {
        const k = e.getAttribute('data-loja');
        const v = k === 'nome' ? nome : k === 'nomeCurto' ? (dd.nomeCurto || nomeCurtoDe(nome, 20)) : k === 'slogan' ? (dd.slogan || 'Marque seu horário em um minuto.') : k === 'bairroCidade' ? (dd.bairroCidade || '') : k === 'endereco' ? (dd.endereco || '') : null;
        // v53: a demo vem com o texto de exemplo no HTML (sem pulo enquanto o JS carrega); aqui sempre troca, até por vazio
        if (v !== null) e.setInnerContent(String(v).slice(0, 120));
      } })
      .on('meta[http-equiv="Content-Security-Policy"]', { element(e) { e.remove(); } })
      .on('link[rel="preconnect"]', { element(e) { e.remove(); } })
      .on('script[src]', { element(e) { if (tirar[e.getAttribute('src')]) e.remove(); } })
      .transform(r);
    return new Response(novo.body, { status: 200, headers: cab({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': CSP_APP }) });
  }

  if (arquivo === 'sw.js') {
    const r = await env.ASSETS.fetch(new Request(new URL('/demo/sw.js', url)));
    let t = await r.text();
    t = t.replace(/'db-firebase\.js', 'db-demo\.js', 'firebase-config\.js', /, '');
    return new Response(t, { headers: cab({ 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' }) });
  }

  if (!/^[\w\-./]+$/.test(arquivo) || arquivo.indexOf('..') >= 0 || /^(db-demo|db-firebase|firebase-config)\.js$/.test(arquivo))
    return new Response('Não encontrado', { status: 404 });
  const r = await env.ASSETS.fetch(new Request(new URL('/demo/' + arquivo, url)));
  const h = new Headers(r.headers);
  Object.entries(CABECALHOS_SEG).forEach(([k, v]) => h.set(k, v));
  return new Response(r.body, { status: r.status, headers: h });
}
