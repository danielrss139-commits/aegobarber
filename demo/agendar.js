/* Página do cliente (index.html / agendar.html). Lê a loja de loja.config.js (JC.loja) e os dados do Firebase (ou da demo).
   Todo texto vindo do banco ou do cliente é escapado (JC.esc) ou posto com textContent. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var html = document.documentElement;

  if (!window.JC || !JC.configOk() || !window.DB) { if (window.JC) JC.pendente(false); return; }

  var U = DB.util, esc = JC.esc;
  var LJ = JC.loja;
  var trustCfg = null;
  var ZAP = LJ.whatsapp, MAPS = LJ.mapa, INSTA = LJ.instagram ? 'https://www.instagram.com/' + LJ.instagram : '';
  var reduz = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var lite = html.classList.contains('lite');   // aparelho fraco (boot.js): sem entradas animadas
  var calmo = reduz;   // v54: modo leve (lite) não desliga mais a rolagem suave nem as entradas: só "reduzir movimento" desliga

  var st = { servicos: [], cfg: null, servico: null, data: null, inicio: null, livres: [], enviando: false };

  /* ================= marca, cabeçalho e abertura ================= */
  JC.aplicarHead('Agendar');
  JC.preencher();
  JC.abertura();
  var ICO_PIN = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 14.5s-4.6-4-4.6-7.8a4.6 4.6 0 0 1 9.2 0C12.6 10.5 8 14.5 8 14.5z"/><circle cx="8" cy="6.7" r="1.6"/></svg>';
  var ICO_REL = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/><path d="M8 4.6V8l2.3 1.5"/></svg>';
  var ICO_EST = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.2 4.4 13.1l.7-4L2.2 6.3l4-.6z"/></svg>';
  // resumo do horário a partir da configuração: ['Seg a sex · 9h às 19h', 'Sáb · 9h às 17h']
  function resumoHorario(cfg) {
    var D3 = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'], grupos = [], ordem = [1, 2, 3, 4, 5, 6, 0];
    if (!cfg) return [];
    ordem.forEach(function (k) {
      var f = cfg.horarios[k]; if (!f) { grupos.push(null); return; }
      var g = grupos[grupos.length - 1];
      if (g && g.f[0] === f[0] && g.f[1] === f[1]) g.fim = k; else grupos.push({ ini: k, fim: k, f: f });
    });
    return grupos.filter(Boolean).slice(0, 3).map(function (g) {
      return cap(g.ini === g.fim ? D3[g.ini] : D3[g.ini] + ' a ' + D3[g.fim]) + ' · ' + U.horaCurta(g.f[0]) + ' às ' + U.horaCurta(g.f[1]);
    });
  }
  function hm2(v) { if (typeof v === 'string') return v; v = v | 0; return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'); }
  // horário do rodapé: ['Seg–Sáb: 09:00–19:30', 'Dom: fechado' omitido]
  function horasRodape(cfg) {
    var D3 = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'], grupos = [], ordem = [1, 2, 3, 4, 5, 6, 0];
    if (!cfg || !cfg.horarios) return [];
    ordem.forEach(function (k) {
      var f = cfg.horarios[k]; if (!f) { grupos.push(null); return; }
      var g = grupos[grupos.length - 1];
      if (g && g.f[0] === f[0] && g.f[1] === f[1]) g.fim = k; else grupos.push({ ini: k, fim: k, f: f });
    });
    return grupos.filter(Boolean).map(function (g) {
      return (g.ini === g.fim ? D3[g.ini] : D3[g.ini] + '–' + D3[g.fim]) + ': ' + hm2(g.f[0]) + '–' + hm2(g.f[1]);
    });
  }
  // linha discreta do topo: nota real (≥1 avaliação) · endereço
  function renderTrust(cfg) {
    if (cfg) trustCfg = cfg;
    var li = [];
    var av = LJ.avaliacao;   // só avaliações reais (avaliacoes.js); sem nenhuma, não mostra nota
    if (av && av.total >= 1) li.push('<span>★ ' + esc(String(av.media.toFixed(1)).replace('.', ',')) + ' · ' + esc(av.total) + (av.total === 1 ? ' avaliação' : ' avaliações') + '</span>');
    // v51: endereço numa linha discreta com pin, alinhada ao texto; abre no mapa
    if (LJ.endereco) li.push('<a class="hz-end" href="https://www.google.com/maps/search/?api=1&amp;query=' + esc(encodeURIComponent(LJ.endereco + (LJ.bairroCidade ? ', ' + LJ.bairroCidade.replace(/\s*·\s*/g, ', ') : ''))) +
      '" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 14.5s4.6-4.2 4.6-7.8A4.6 4.6 0 0 0 3.4 6.7C3.4 10.3 8 14.5 8 14.5z"/><circle cx="8" cy="6.7" r="1.7"/></svg><span>' + esc(LJ.endereco) + '</span></a>');
    $('trust').innerHTML = li.join('');
    $('trust').classList.toggle('hidden', !li.length);
  }
  function renderRodape(cfg) {
    var col = [];
    if (LJ.endereco) col.push('<div class="rp-bl"><h3>Endereço</h3><p>' + esc(LJ.endereco) + (LJ.bairroCidade ? '<br>' + esc(LJ.bairroCidade) : '') + '</p>' +
      '<a href="https://www.google.com/maps/search/?api=1&amp;query=' + esc(encodeURIComponent(LJ.endereco + (LJ.bairroCidade ? ', ' + LJ.bairroCidade : ''))) + '" target="_blank" rel="noopener noreferrer">Abrir no Google Maps</a></div>');
    var hs = horasRodape(cfg || LJ.config || st.cfg);
    if (hs.length) col.push('<div class="rp-bl"><h3>Horário de funcionamento</h3><p>' + hs.map(esc).join('<br>') + '</p></div>');
    var ct = [];
    if (ZAP) ct.push('<a href="https://wa.me/' + esc(ZAP) + '" target="_blank" rel="noopener noreferrer">WhatsApp</a>');
    if (INSTA) ct.push('<a href="' + esc(INSTA) + '" target="_blank" rel="noopener noreferrer">Instagram @' + esc(LJ.instagram) + '</a>');
    if (LJ.email) ct.push('<a href="mailto:' + esc(LJ.email) + '">' + esc(LJ.email) + '</a>');
    if (ct.length) col.push('<div class="rp-bl"><h3>Contato</h3><p>' + ct.join('<br>') + '</p></div>');
    // v51: só os links numa linha (o endereço fica no topo; horários e contato não aparecem mais aqui)
    void col;
    var lk = ['<li><a href="/privacidade.html">Privacidade</a></li>', '<li><a href="/termos.html">Termos</a></li>',
      ZAP ? '<li><a href="https://wa.me/' + esc(ZAP) + '" target="_blank" rel="noopener noreferrer">WhatsApp</a></li>' : '<li><a href="/ajuda.html">Ajuda</a></li>'];
    if (INSTA) lk.push('<li><a href="' + esc(INSTA) + '" target="_blank" rel="noopener noreferrer">Instagram</a></li>');
    $('rodape').innerHTML = '<div class="rp-in"><ul class="rp-links" aria-label="Links">' + lk.join('') + '</ul>' +
      '<p class="rp-cred">Desenvolvido por AEGO</p></div>';
  }
  // botões do topo: rolagem suave até o fluxo / serviços
  document.querySelectorAll('.hz-bt[data-ir]').forEach(function (a) {
    a.addEventListener('click', function (e) { var alvo = $(a.getAttribute('data-ir')); if (!alvo) return; e.preventDefault(); alvo.scrollIntoView({ behavior: calmo ? 'auto' : 'smooth', block: 'start' }); });
  });
  renderTrust(); renderRodape();
  // v51: papel de parede do topo some aos poucos ao rolar (rAF, passivo; sem efeito com movimento reduzido)
  (function () {
    var pp = $('cpPapel'); if (!pp) return;
    if (reduz || !window.requestAnimationFrame) { pp.classList.add('cp-estatico'); return; }
    var pend = false, ult = -1;
    function aplica() {
      pend = false;
      var h = window.innerHeight || 800, y = window.pageYOffset || 0;
      var t = Math.min(1, Math.max(0, y / (h * 1.1)));
      var o = 1 - t * t * (3 - 2 * t);
      o = Math.round(o * 100) / 100;
      if (o !== ult) { ult = o; pp.style.opacity = o; pp.style.visibility = o <= 0 ? 'hidden' : ''; }
    }
    function pede() { if (!pend) { pend = true; requestAnimationFrame(aplica); } }
    window.addEventListener('scroll', pede, { passive: true });
    window.addEventListener('resize', pede, { passive: true });
    aplica();
  })();
  // v51: só na DEMO, botão flutuante para falar com a AEGO pelo WhatsApp
  if (LJ.demo) (function () {
    var a = document.createElement('a');
    a.className = 'demo-zap'; a.id = 'demoZap';
    a.href = 'https://wa.me/5571983901535?text=' + encodeURIComponent('Olá, AEGO! Vi a demonstração e quero a agenda online na minha barbearia.');
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.setAttribute('aria-label', 'Falar com a AEGO no WhatsApp');
    a.title = 'Quero na minha barbearia';
    a.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M16.04 3C9.06 3 3.4 8.6 3.4 15.52c0 2.37.67 4.6 1.84 6.5L3.3 29l7.2-1.88a12.7 12.7 0 0 0 5.54 1.27c6.98 0 12.64-5.6 12.64-12.52C28.68 8.6 23.02 3 16.04 3zm0 22.95c-1.84 0-3.62-.5-5.17-1.42l-.37-.22-4.27 1.11 1.14-4.12-.24-.39a10.3 10.3 0 0 1-1.6-5.4c0-5.73 4.7-10.4 10.5-10.4s10.5 4.67 10.5 10.4c0 5.74-4.7 10.44-10.5 10.44zm5.76-7.8c-.32-.16-1.88-.92-2.17-1.03-.29-.1-.5-.16-.71.16-.21.31-.82 1.03-1 1.24-.19.2-.37.23-.69.08-.32-.16-1.34-.49-2.55-1.56a9.5 9.5 0 0 1-1.77-2.18c-.18-.31-.02-.48.14-.64.14-.14.32-.37.48-.55.16-.18.21-.31.32-.52.1-.2.05-.39-.03-.54-.08-.16-.71-1.7-.97-2.33-.26-.6-.52-.52-.71-.53h-.61c-.21 0-.55.08-.84.39-.29.31-1.1 1.07-1.1 2.6 0 1.54 1.13 3.02 1.29 3.23.16.2 2.22 3.36 5.37 4.71.75.32 1.34.51 1.8.66.75.23 1.44.2 1.98.12.6-.09 1.88-.76 2.14-1.5.27-.74.27-1.37.19-1.5-.08-.13-.29-.21-.6-.37z"/></svg>';
    document.body.appendChild(a);
    // some quando os links do fim da página aparecem (não cobre o rodapé)
    var rp = $('rodape');
    if (rp && 'IntersectionObserver' in window) new IntersectionObserver(function (es) { a.classList.toggle('is-fora', es[0].isIntersecting); }).observe(rp);
  })();
  window.AEGO_AV_RESUMO = function (r) { LJ.avaliacao = r && r.total >= 1 ? { media: Number(r.media) || 0, total: r.total | 0 } : null; renderTrust(trustCfg || undefined); };
  // foto final: entra uma vez quando aparece (sem recalcular a cada quadro de rolagem)
  (function () {
    var f = document.getElementById('final'); if (!f) return;
    if (!('IntersectionObserver' in window)) { f.classList.add('is-in'); return; }
    var io = new IntersectionObserver(function (ents) { if (ents[0].isIntersecting) { f.classList.add('is-in'); io.disconnect(); } }, { rootMargin: '0px 0px -15% 0px' });
    io.observe(f);
  })();
  // durante a rolagem, pausa o letreiro para sobrar fôlego
  (function () {
    var h = document.documentElement, t = 0;
    window.addEventListener('scroll', function () { if (!t) h.classList.add('rolando'); clearTimeout(t); t = setTimeout(function () { h.classList.remove('rolando'); t = 0; }, 160); }, { passive: true });
  })();
  if (LJ.ddd) $('zap').placeholder = '(' + LJ.ddd + ') 9 0000-0000';

  /* descrição e foto opcional (loja.config.js) ou cartão com ícone */
  function extra(s) { return JC.extraServico(s); }

  function dur(min) { min = Number(min) || 0; return min >= 60 ? (Math.floor(min / 60) + 'h' + (min % 60 ? (' ' + (min % 60) + ' min') : '')) : min + ' min'; }
  function agoraMin() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function diaLongo(iso) {
    var d = U.parseISO(iso), h = U.hoje();
    if (iso === h) return 'hoje, ' + d.getDate() + ' ' + U.MESES3[d.getMonth()];
    if (iso === U.addDias(h, 1)) return 'amanhã, ' + d.getDate() + ' ' + U.MESES3[d.getMonth()];
    return U.DIAS[d.getDay()] + ', ' + d.getDate() + ' ' + U.MESES3[d.getMonth()];
  }
  function diaZap(iso) {
    var d = U.parseISO(iso), h = U.hoje(), dm = pad(d.getDate()) + '/' + pad(d.getMonth() + 1);
    if (iso === h) return 'hoje (' + dm + ')';
    if (iso === U.addDias(h, 1)) return 'amanhã (' + dm + ')';
    return U.DIAS[d.getDay()] + ', ' + dm + ',';
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  var toastT;
  function toast(msg, ms) {
    var t = $('toast'); t.textContent = msg; t.classList.add('is-on');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('is-on'); }, ms || 3200);
  }
  function msgHorario(txt) {
    var m = $('msg-horario');
    if (!txt) { m.classList.add('hidden'); m.textContent = ''; return; }
    m.textContent = txt; m.classList.remove('hidden');
  }
  // "mola" ao escolher: Web Animations (sem void offsetWidth = sem layout forçado); desligada em lite/reduzir movimento
  function pop(el) {
    if (calmo || !el || !el.animate) return;
    el.animate([{ transform: 'scale(.92)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.34,1.56,.64,1)' });
  }

  /* ---------- serviços ---------- */
  var revelados = false;
  function fotoHTML(s, anim) {
    var x = extra(s);
    var vis = x.foto
      ? '<figure class="foto-fig"><img src="' + esc(x.foto) + '" width="720" height="560" decoding="async" alt="' + esc(s.nome) + '"></figure>'
      : '<div class="foto-ico" aria-hidden="true">' + JC.icone(s, 'ico-xl') + '</div>';
    return '<div class="foto gl2' + (anim ? ' is-anim' : '') + '">' + vis +
      '<div class="foto-cap"><span class="foto-cap-n">' + esc(s.nome) + '</span>' +
      (x.descricao ? '<span class="foto-cap-t">' + esc(x.descricao) + '</span>' : '') +
      '<span class="foto-cap-m"><span class="foto-pill num">' + esc(U.brlCurto(s.preco)) + '</span><span class="foto-pill">' + esc(dur(s.duracao)) + '</span></span></div>' +
      (st.data ? '' : '<button type="button" class="btn btn-ghost btn-block" data-ir="s2">Escolher o dia</button>') +
      '</div>';
  }
  // vários serviços juntos (ex.: pigmentação + sobrancelha): somam preço e tempo num agendamento só
  function combinar() {
    var l = (st.sel || []).map(function (id) { return st.servicos.filter(function (s) { return s.id === id; })[0]; }).filter(Boolean);
    if (!l.length) return null;
    if (l.length === 1) return l[0];
    return { id: l[0].id, ids: l.map(function (s) { return s.id; }), nome: l.map(function (s) { return s.nome; }).join(' + '),
      preco: l.reduce(function (t, s) { return t + Number(s.preco || 0); }, 0),
      duracao: l.reduce(function (t, s) { return t + Number(s.duracao || 0); }, 0), icone: l[0].icone, descricao: '' };
  }
  function renderServicos(anim) {
    var sx = $('servicos').scrollLeft;
    $('servicos').innerHTML = st.servicos.map(function (s, i) {
      var on = (st.sel || []).indexOf(s.id) >= 0, x = extra(s);
      var th = '<span class="thumb" aria-hidden="true">' + (x.foto ? '<img src="' + esc(x.foto) + '" alt="" width="52" height="52" decoding="async"' + (i ? ' loading="lazy"' : '') + '>' : JC.icone(s)) + '</span>';
      return '<li class="reveal is-in" style="--i:' + i + '"><button type="button" class="row svc sc opt' + (on ? ' is-on' : '') + '" role="checkbox" aria-checked="' + !!on + '" data-id="' + esc(s.id) + '">' +
        '<span class="sc-n num" aria-hidden="true">' + pad(i + 1) + '</span>' + th +
        '<span class="sc-nome">' + esc(s.nome) + '</span>' +
        '<span class="sc-pe"><span class="sc-dur">' + esc(dur(s.duracao)) + '</span><span class="sc-preco num">' + esc(U.brlCurto(s.preco)) + '</span></span>' +
        '<span class="row-mark" aria-hidden="true"></span></button></li>';
    }).join('');
    $('servicos').scrollLeft = sx;
    revelados = true;
  }
  // v56: escolher/desmarcar um serviço só troca a marcação dos cartões (antes a lista era redesenhada e as fotos
  // sumiam por um quadro: piscava ao tocar)
  function marcarServicos() {
    var rows = $('servicos').querySelectorAll('.row[data-id]');
    if (rows.length !== st.servicos.length) { renderServicos(false); return; }
    rows.forEach(function (b) {
      var on = (st.sel || []).indexOf(b.dataset.id) >= 0;
      b.classList.toggle('is-on', on); b.setAttribute('aria-checked', String(on));
    });
  }
  function observarLinhas() {
    var lis = $('servicos').querySelectorAll('.reveal');
    if (calmo || !('IntersectionObserver' in window)) { lis.forEach(function (l) { l.classList.add('is-in'); }); revelados = true; return; }
    var io = new IntersectionObserver(function (ents) {
      ents.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
      if (!$('servicos').querySelector('.reveal:not(.is-in)')) { revelados = true; io.disconnect(); }
    }, { rootMargin: '0px 0px -8% 0px', threshold: .15 });
    lis.forEach(function (l) { io.observe(l); });
  }
  $('servicos').addEventListener('click', function (e) {
    if (e.target.closest('[data-recarregar]')) { iniciar(); return; }
    var ir = e.target.closest('[data-ir]');
    if (ir) { rolarPara(ir.dataset.ir); return; }
    var b = e.target.closest('.row'); if (!b || st.feito) return;
    var id = b.dataset.id;
    if (!st.servicos.some(function (s) { return s.id === id; })) return;
    st.sel = st.sel || [];
    var k = st.sel.indexOf(id), mesmo = false;
    if (k >= 0) { st.sel.splice(k, 1); if (st.ultimo === id) st.ultimo = st.sel[st.sel.length - 1] || null; }
    else { st.sel.push(id); st.ultimo = id; }
    st.servico = combinar();
    revelados = true;
    if (!st.servico) {
      msgHorario(''); marcarServicos();
      ['s2', 's3', 'sB', 's4'].forEach(function (x) { $(x).classList.add('is-locked'); });
      st.inicio = null; atualizarBarra(); return;
    }
    st.inicio = null;
    if (!mesmo) {
      msgHorario('');
      marcarServicos();
      var nb = $('servicos').querySelector('.row[data-id="' + st.ultimo + '"]');
      if (nb) pop(nb);
    }
    $('s2').classList.remove('is-locked');
    renderDias();
    if (st.data) carregarHorarios();
    atualizarBarra();
  });

  /* ---------- faixa "Trabalhos da casa" (galeria do loja.config.js; vazia = escondida) ---------- */
  function renderFaixa() {
    var g = LJ.galeria; if (!g.length) return;
    $('works').classList.remove('hidden');
    function fig(x, i, rep) {
      return '<figure' + (rep ? ' aria-hidden="true"' : '') + '><img src="' + esc(x.foto) + '" width="112" height="140" decoding="async" alt="' + (rep ? '' : esc(x.legenda || 'Trabalho da casa')) + '"' + (i || rep ? ' loading="lazy"' : '') + '>' +
        (x.legenda ? '<figcaption>' + esc(x.legenda) + '</figcaption>' : '') + '</figure>';
    }
    $('mtrack').innerHTML = g.map(function (x, i) { return fig(x, i); }).join('') + (reduz ? '' : g.map(function (x, i) { return fig(x, i, true); }).join(''));
    var m = $('marquee');
    var pausa = function () { m.classList.add('is-paused'); };
    var segue = function () { m.classList.remove('is-paused'); };
    m.addEventListener('pointerdown', pausa); m.addEventListener('pointerup', segue);
    m.addEventListener('pointercancel', segue); m.addEventListener('pointerleave', segue);
    m.addEventListener('touchstart', pausa, { passive: true }); m.addEventListener('touchend', segue);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (ents) { m.classList.toggle('is-fora', !ents[0].isIntersecting); }).observe(m);
    }
  }
  renderFaixa();

  /* ---------- dias (rápidos + calendário do mês) ---------- */
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var JANELA = LJ.diasAntecedencia;   // loja.config.js (máx. 60 = limite das regras)
  function diaMax() { return U.addDias(U.hoje(), JANELA); }
  function rotuloAcess(iso) { var d = U.parseISO(iso); return U.DIAS[d.getDay()] + ', ' + d.getDate() + ' de ' + MESES[d.getMonth()]; }
  function diaDisponivel(iso) { return iso >= U.hoje() && iso <= diaMax() && !U.diaFechado(iso, st.cfg); }
  var RAPIDOS = 14;
  function renderDias() {
    var h = U.hoje(), out = '', meses = {};
    for (var i = 0; i < RAPIDOS; i++) {
      var iso = U.addDias(h, i), d = U.parseISO(iso);
      var fechado = U.diaFechado(iso, st.cfg);
      var on = st.data === iso;
      meses[U.MESES3[d.getMonth()]] = 1;
      var rot = i === 0 ? 'hoje' : i === 1 ? 'amanhã' : U.DIAS3[d.getDay()];
      out += '<button type="button" class="chip day opt' + (on ? ' is-on' : '') + '" role="radio" aria-checked="' + on + '" data-d="' + iso + '"' +
        (fechado ? ' disabled aria-label="' + esc(rotuloAcess(iso)) + ', fechado"' : ' aria-label="' + esc(rotuloAcess(iso)) + '"') + '>' +
        '<span class="day-dow">' + rot + '</span><span class="day-n">' + d.getDate() + '</span><span class="day-m">' + (fechado ? 'fechado' : U.MESES3[d.getMonth()]) + '</span></button>';
    }
    $('dias').innerHTML = out;
    $('mes').textContent = Object.keys(meses).join(' / ');
    $('calAbrir').classList.remove('hidden');
    // dia escolhido no calendário fora dos dias rápidos: o botão mostra a data, destacado
    var fora = st.data && st.data >= U.addDias(h, RAPIDOS);
    $('calAbrir').classList.toggle('is-on', !!fora);
    $('calAbrirT').textContent = fora ? cap(rotuloAcess(st.data)) + ' · trocar' : 'Ver calendário';
  }
  function escolherDia(iso) {
    if (st.feito || !diaDisponivel(iso)) return;
    var mudou = st.data !== iso;
    st.data = iso;
    if (mudou) { st.inicio = null; msgHorario(''); }
    renderDias();
    var b = $('dias').querySelector('.day[data-d="' + iso + '"]');
    if (b) pop(b); else pop($('calAbrir'));
    $('s3').classList.remove('is-locked');
    carregarHorarios().then(function () { setTimeout(function () { rolarPara('s3'); }, 120); });
    atualizarBarra();
  }
  $('dias').addEventListener('click', function (e) {
    var b = e.target.closest('.day'); if (!b || b.disabled) return;
    escolherDia(b.dataset.d);
  });

  /* calendário do mês: abre de baixo; domingos/folgas fechados, passado e além de 60 dias desabilitados */
  var cal = { ano: 0, mes: 0, aberto: false, foco: null };
  function mesIdx(a, m) { return a * 12 + m; }
  function limitesMes() {
    var h = U.parseISO(U.hoje()), mx = U.parseISO(diaMax());
    return { min: mesIdx(h.getFullYear(), h.getMonth()), max: mesIdx(mx.getFullYear(), mx.getMonth()) };
  }
  function renderCal(dir) {
    var lim = limitesMes(), at = mesIdx(cal.ano, cal.mes);
    $('calT').textContent = cap(MESES[cal.mes]) + ' de ' + cal.ano;
    $('calAnt').disabled = at <= lim.min; $('calProx').disabled = at >= lim.max;
    var primeiro = new Date(cal.ano, cal.mes, 1), dias = new Date(cal.ano, cal.mes + 1, 0).getDate(), h = U.hoje();
    var out = '';
    for (var v = 0; v < primeiro.getDay(); v++) out += '<span class="cal-v" aria-hidden="true"></span>';
    for (var n = 1; n <= dias; n++) {
      var iso = U.iso(new Date(cal.ano, cal.mes, n));
      var pode = diaDisponivel(iso), on = st.data === iso, hoje = iso === h;
      var lbl = rotuloAcess(iso) + (hoje ? ', hoje' : '') + (on ? ', escolhido' : '') +
        (pode ? '' : (iso < h || iso > diaMax()) ? ', indisponível' : ', fechado');
      out += '<button type="button" class="cal-d opt' + (on ? ' is-on' : '') + (hoje ? ' is-hoje' : '') + '" data-d="' + iso + '"' +
        ' aria-label="' + esc(lbl) + '"' + (on ? ' aria-pressed="true"' : '') + (pode ? '' : ' disabled') +
        ' style="--i:' + n + '"><span class="cal-n">' + n + '</span></button>';
    }
    var g = $('calGrade');
    g.innerHTML = out;
    g.classList.remove('is-de-tras', 'is-da-frente', 'is-abrindo');
    if (!calmo) { void g.offsetWidth; g.classList.add(dir < 0 ? 'is-de-tras' : dir > 0 ? 'is-da-frente' : 'is-abrindo'); }
  }
  function abrirCal() {
    if (st.feito) return;
    var base = U.parseISO(st.data || U.hoje());
    cal.ano = base.getFullYear(); cal.mes = base.getMonth(); cal.aberto = true;
    cal.foco = document.activeElement;
    renderCal(0);
    $('calScrim').classList.add('is-on'); $('cal').classList.add('is-on'); $('cal').setAttribute('aria-hidden', 'false');
    $('calAbrir').setAttribute('aria-expanded', 'true');
    setTimeout(function () {
      var alvo = $('calGrade').querySelector('.cal-d.is-on') || $('calGrade').querySelector('.cal-d:not([disabled])') || $('calFechar');
      alvo.focus({ preventScroll: true });
    }, reduz ? 0 : 320);
  }
  function fecharCal() {
    if (!cal.aberto) return;
    cal.aberto = false;
    $('calScrim').classList.remove('is-on'); $('cal').classList.remove('is-on'); $('cal').setAttribute('aria-hidden', 'true');
    $('calAbrir').setAttribute('aria-expanded', 'false');
    if (cal.foco && cal.foco.focus) cal.foco.focus({ preventScroll: true });
  }
  function mudarMes(d) {
    var lim = limitesMes(), alvo = mesIdx(cal.ano, cal.mes) + d;
    if (alvo < lim.min || alvo > lim.max) return;
    cal.ano = Math.floor(alvo / 12); cal.mes = alvo % 12;
    renderCal(d);
  }
  $('calAbrir').addEventListener('click', abrirCal);
  $('calFechar').addEventListener('click', fecharCal);
  $('calScrim').addEventListener('click', fecharCal);
  $('calAnt').addEventListener('click', function () { mudarMes(-1); });
  $('calProx').addEventListener('click', function () { mudarMes(1); });
  $('calGrade').addEventListener('click', function (e) {
    var b = e.target.closest('.cal-d'); if (!b || b.disabled) return;
    var iso = b.dataset.d;
    $('calGrade').querySelectorAll('.cal-d.is-on').forEach(function (x) { x.classList.remove('is-on'); x.removeAttribute('aria-pressed'); });
    b.classList.add('is-on'); b.setAttribute('aria-pressed', 'true');
    // deixa ver o dia marcado por um instante e fecha mostrando os horários
    setTimeout(function () { fecharCal(); escolherDia(iso); }, reduz ? 0 : 220);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && cal.aberto) { e.stopImmediatePropagation(); fecharCal(); } }, true);

  /* ---------- horários ---------- */
  function carregarHorarios() {
    if (st.feito || !st.servico || !st.data) return Promise.resolve();
    var data = st.data, servico = st.servico;
    return Promise.all([DB.config(), DB.ocupados(data)]).then(function (r) {
      if (st.feito || data !== st.data || servico !== st.servico) return;
      st.cfg = r[0];
      st.livres = U.horariosLivres(data, servico.duracao, r[0], r[1], data === U.hoje() ? agoraMin() : null);
      if (st.inicio != null && st.livres.indexOf(st.inicio) < 0 && !st.pend) {
        st.inicio = null;
        msgHorario('O horário que você escolheu acabou de ser ocupado. Escolha outro.');
      }
      renderHorarios();
      atualizarBarra();
    }, function (err) {
      if (data !== st.data) return;
      console.warn('[agendar] horários:', err && err.code);
      $('nlivres').textContent = '';
      $('horarios').innerHTML = '<div class="empty"><strong>Não foi possível carregar os horários.</strong>' + esc(JC.msgErro(err)) +
        '<button type="button" class="btn btn-ghost btn-block" data-recarregar-h style="margin-top:14px">Tentar de novo</button></div>';
    });
  }
  var ultimaGrade = '';
  function renderHorarios() {
    var box = $('horarios');
    if (!st.livres.length) {
      $('nlivres').textContent = '';
      box.innerHTML = '<div class="empty"><strong>Sem horários livres neste dia.</strong>Tente outro dia ou um serviço mais curto.</div>';
      return;
    }
    $('nlivres').textContent = st.livres.length + (st.livres.length === 1 ? ' livre' : ' livres');
    // entra com leve tilt só quando muda o dia/serviço (atualização ao vivo não anima de novo)
    var chave = st.data + '|' + (st.servico && st.servico.id + ':' + st.servico.duracao), anim = !reduz && chave !== ultimaGrade;
    ultimaGrade = chave;
    var PER = [['m', 'Manhã', 0, 720], ['t', 'Tarde', 720, 1080], ['n', 'Noite', 1080, 1441]];
    var grupos = PER.map(function (p) { return { id: p[0], nome: p[1], l: st.livres.filter(function (t) { return t >= p[2] && t < p[3]; }) }; }).filter(function (g) { return g.l.length; });
    var temSel = st.inicio != null && grupos.some(function (g) { return g.id === st.periodo && g.l.indexOf(st.inicio) >= 0; });
    if (!grupos.some(function (g) { return g.id === st.periodo; })) st.periodo = null;
    if (st.inicio != null && !temSel) grupos.forEach(function (g) { if (g.l.indexOf(st.inicio) >= 0) st.periodo = g.id; });
    if (!st.periodo) st.periodo = grupos[0].id;
    var g = grupos.filter(function (x) { return x.id === st.periodo; })[0];
    box.innerHTML = (grupos.length > 1 ? '<div class="per" role="tablist">' + grupos.map(function (x) {
        return '<button type="button" class="per-b' + (x.id === st.periodo ? ' is-on' : '') + '" role="tab" aria-selected="' + (x.id === st.periodo) + '" data-per="' + x.id + '">' + x.nome + '<small class="num">' + x.l.length + '</small></button>';
      }).join('') + '</div>' : '') +
      '<div class="slots slots-c" role="radiogroup" aria-labelledby="t3">' + g.l.map(function (t, i) {
      var on = st.inicio === t;
      return '<button type="button" class="slot opt' + (on ? ' is-on' : '') + (anim ? ' tilt-in' : '') + '" role="radio" aria-checked="' + on + '" data-t="' + Number(t) + '"' +
        (anim ? ' style="--i:' + Math.min(i, 12) + '"' : '') + '>' + U.hhmm(t) + '</button>';
    }).join('') + '</div>';
  }
  $('horarios').addEventListener('click', function (e) {
    if (e.target.closest('[data-recarregar-h]')) { carregarHorarios(); return; }
    var pb = e.target.closest('[data-per]');
    if (pb) { st.periodo = pb.dataset.per; ultimaGrade = ''; renderHorarios(); return; }
    var b = e.target.closest('.slot'); if (!b || st.feito) return;
    st.inicio = +b.dataset.t;
    msgHorario('');
    $('horarios').querySelectorAll('.slot').forEach(function (x) {
      var on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-checked', on);
    });
    pop(b);
    var primeira = $('sB').classList.contains('is-locked');
    $('sB').classList.remove('is-locked');
    if (barbeiroOk()) $('s4').classList.remove('is-locked');
    atualizarBarra();
    if (primeira) setTimeout(function () { rolarPara(escolhaBarbeiro() ? 'sB' : 's4'); }, 160);
  });

  /* ---------- barbeiro (equipe) ----------
     A equipe vem do painel (config.equipe). 2+ barbeiros: o cliente escolhe.
     1 barbeiro: já vem escolhido e a etapa some. Nenhum: agenda sem barbeiro. */
  var EQUIPE = [], equipeFeita = false, MOSTRA1 = false;
  function escolhaBarbeiro() { return EQUIPE.length > 1; }
  // 1 barbeiro: o dono escolhe no painel se ele aparece (já marcado, com a foto) ou se a etapa some
  function mostrarEtapa() { return escolhaBarbeiro() || (EQUIPE.length === 1 && MOSTRA1); }
  function barbeiroOk() { return !escolhaBarbeiro() || !!st.barbeiro; }
  function fotoBarbeiro(b) {
    return b.foto ? '<img src="' + esc(b.foto) + '" alt="" width="240" height="240" loading="lazy" decoding="async">'
      : '<span class="eq-ini" aria-hidden="true">' + esc(JC.iniciais(b.nome)) + '</span>';
  }
  function renderEquipe() {
    $('barbeiros').innerHTML = EQUIPE.map(function (b, i) {
      var on = st.barbeiro && st.barbeiro.id === b.id;
      if (!escolhaBarbeiro()) return '<div class="eq opt is-on eq-unico" style="--i:0">' +
        '<span class="eq-foto">' + fotoBarbeiro(b) + '</span><span class="eq-nome">' + esc(b.nome) + '</span></div>';
      return '<button type="button" class="eq opt' + (on ? ' is-on' : '') + '" role="radio" aria-checked="' + !!on + '" data-b="' + esc(b.id) + '" style="--i:' + i + '">' +
        '<span class="eq-foto">' + fotoBarbeiro(b) + '</span><span class="eq-nome">' + esc(b.nome) + '</span></button>';
    }).join('');
  }
  function aplicarEquipe(cfg) {
    var nova = JC.equipeDe(cfg), m1 = !!(cfg && cfg.mostrarUnico);
    if (equipeFeita && m1 === MOSTRA1 && JSON.stringify(nova) === JSON.stringify(EQUIPE)) return;
    equipeFeita = true; EQUIPE = nova; MOSTRA1 = m1;
    if (mostrarEtapa()) {
      // barbeiro escolhido saiu da equipe: limpa a escolha; com 1 só, ele já vem marcado
      if (st.barbeiro && !EQUIPE.some(function (b) { return b.id === st.barbeiro.id; })) st.barbeiro = null;
      if (!escolhaBarbeiro()) { st.barbeiro = EQUIPE[0]; if (st.inicio != null) $('s4').classList.remove('is-locked'); }
      $('sB').classList.remove('hidden');
      renderEquipe();
    } else {
      st.barbeiro = EQUIPE[0] || null;   // único barbeiro (ou nenhum): sem etapa de escolha
      $('sB').classList.add('hidden');
      $('barbeiros').innerHTML = '';
      if (st.inicio != null) $('s4').classList.remove('is-locked');
    }
    atualizarBarra();
  }
  $('barbeiros').addEventListener('click', function (e) {
    var b = e.target.closest('.eq'); if (!b || st.feito || !escolhaBarbeiro()) return;
    st.barbeiro = EQUIPE.filter(function (x) { return x.id === b.dataset.b; })[0] || null;
    $('barbeiros').querySelectorAll('.eq').forEach(function (x) { var on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-checked', on); });
    pop(b);
    var primeira = $('s4').classList.contains('is-locked');
    $('s4').classList.remove('is-locked');
    atualizarBarra();
    if (primeira) setTimeout(function () { rolarPara('s4'); }, 160);
  });

  /* ---------- seus dados (mesmas regras do servidor) ---------- */
  // nome: 2–60 caracteres depois de tirar espaços repetidos
  function nomeLimpo() { return $('nome').value.trim().replace(/\s+/g, ' '); }
  function nomeOk() { var n = nomeLimpo(); return n.length >= 2 && n.length <= 60; }
  // telefone: só dígitos, sem +55; DDD + 8 (fixo) ou DDD + 9 + 8 (celular) -> 10 ou 11 dígitos (servidor aceita 10–13)
  function telDigitos(v) {
    var d = U.soDigitos(v);
    if (d.length > 11 && d.indexOf('55') === 0) d = d.slice(2);
    if (d.length > 11 && d.charAt(0) === '0') d = d.replace(/^0+/, '');
    return d.slice(0, 11);
  }
  function telOk() { return /^[1-9]{2}(9\d{8}|[2-8]\d{7})$/.test(telDigitos($('zap').value)); }
  function mascara(v) {
    var d = telDigitos(v);
    if (!d.length) return '';
    if (d.length === 10 && d.charAt(2) !== '9') return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
    var o = '(' + d.slice(0, 2);
    if (d.length >= 2) o += ') ';
    if (d.length > 2) o += d.slice(2, 3);
    if (d.length > 3) o += ' ' + d.slice(3, 7);
    if (d.length > 7) o += '-' + d.slice(7, 11);
    return o;
  }
  var DICA_TEL = 'Só para a barbearia confirmar com você.';
  $('zap').addEventListener('input', function () {
    this.value = mascara(this.value);
    $('f-zap').classList.remove('is-error');
    $('f-zap').querySelector('.field-hint').textContent = DICA_TEL;
    atualizarBarra();
  });
  $('nome').addEventListener('input', function () {
    $('f-nome').classList.remove('is-error'); $('f-nome').querySelector('.field-hint').classList.add('hidden');
    atualizarBarra();
  });

  /* ---------- barra ---------- */
  function atualizarBarra() {
    var bar = $('bar');
    $('s1').classList.toggle('is-done', !!st.servico);
    $('s2').classList.toggle('is-done', !!st.data);
    $('s3').classList.toggle('is-done', st.inicio != null);
    $('sB').classList.toggle('is-done', barbeiroOk());
    $('s4').classList.toggle('is-done', nomeOk() && telOk());
    if (!st.servico) { bar.classList.remove('is-on'); return; }
    bar.classList.add('is-on');
    $('sum1').textContent = (st.servico.ids ? st.servico.ids.length + ' serviços' : st.servico.nome) + ' · ' + U.brlCurto(st.servico.preco) + (st.servico.ids ? ' · ' + dur(st.servico.duracao) : '');
    var p = [];
    if (st.data) p.push(cap(diaLongo(st.data)));
    $('sum2').textContent = st.inicio != null ? p.join(' ') + ' às ' + U.hhmm(st.inicio)
      : p.concat(st.data ? 'escolha o horário' : 'escolha o dia').join(' · ');
    var pronto = st.data && st.inicio != null && barbeiroOk() && nomeOk() && telOk();
    $('continuar').classList.toggle('is-ready', !!pronto);
    $('continuar').setAttribute('aria-disabled', pronto ? 'false' : 'true');
    $('continuar').style.opacity = pronto ? '' : '.5';
  }
  function rolarPara(id) {
    var el = $(id); if (!el) return;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 16, behavior: reduz ? 'auto' : 'smooth' });
  }

  $('continuar').addEventListener('click', function () {
    if (st.enviando) return;
    if (!st.data) { toast('Escolha o dia.'); rolarPara('s2'); return; }
    if (st.inicio == null) { toast('Escolha um horário.'); rolarPara('s3'); return; }
    if (!barbeiroOk()) { toast('Escolha o barbeiro.'); rolarPara('sB'); return; }
    if (!nomeOk()) {
      $('f-nome').classList.add('is-error'); $('f-nome').querySelector('.field-hint').classList.remove('hidden');
      rolarPara('s4'); $('nome').focus({ preventScroll: true }); return;
    }
    if (!telOk()) {
      $('f-zap').classList.add('is-error');
      $('f-zap').querySelector('.field-hint').textContent = 'Confira o número com DDD. Ex.: (' + (LJ.ddd || '11') + ') 9 9999-9999.';
      rolarPara('s4'); $('zap').focus({ preventScroll: true }); return;
    }
    abrirSheet();
  });

  /* ---------- confirmação ---------- */
  function kv(k, v, num) { return '<div class="kv-row"><span class="kv-k">' + esc(k) + '</span><span class="kv-v' + (num ? ' num' : '') + '">' + esc(v) + '</span></div>'; }
  function resumoKV() {
    return kv('Serviço', st.servico.nome) +
      (st.barbeiro ? kv('Barbeiro', st.barbeiro.nome) : '') +
      kv('Dia', cap(diaLongo(st.data))) +
      kv('Horário', U.hhmm(st.inicio) + ' – ' + U.hhmm(st.inicio + Number(st.servico.duracao)), true) +
      kv('Nome', nomeLimpo()) +
      kv('Valor', U.brlCurto(st.servico.preco), true);
  }
  function abrirSheet() {
    st.pend = { servico: st.servico, data: st.data, inicio: st.inicio, barbeiro: st.barbeiro };
    $('sheet-kv').innerHTML = resumoKV();
    $('sheet-msg').classList.add('hidden'); $('sheet-msg').classList.remove('sheet-lento');
    $('confirmar').disabled = false; $('confirmar').textContent = 'Confirmar agendamento';
    $('voltar').disabled = false;
    $('scrim').classList.add('is-on'); $('sheet').classList.add('is-on');
    if (document.activeElement) document.activeElement.blur();
  }
  function fecharSheet() {
    if (st.enviando) return;   // não fecha no meio do envio
    st.pend = null; $('scrim').classList.remove('is-on'); $('sheet').classList.remove('is-on');
  }
  $('scrim').addEventListener('click', fecharSheet);
  $('voltar').addEventListener('click', fecharSheet);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fecharSheet(); });

  function sheetMsg(txt, lento) {
    var m = $('sheet-msg'); m.textContent = txt; m.classList.toggle('sheet-lento', !!lento); m.classList.remove('hidden');
  }
  $('confirmar').addEventListener('click', function () {
    var b = this, p = st.pend;
    if (st.enviando || !p) return;   // trava duplo toque
    if (navigator.onLine === false) { sheetMsg('Sem internet. Confira a conexão e toque em Tentar de novo.'); b.textContent = 'Tentar de novo'; return; }
    st.enviando = true;
    b.disabled = true; b.textContent = 'Confirmando…'; $('voltar').disabled = true;
    $('sheet-msg').classList.add('hidden');
    var lento = setTimeout(function () { sheetMsg('A conexão está lenta. Aguarde, ainda estamos confirmando…', true); }, 12000);
    DB.criarAgendamento({
      nome: nomeLimpo(), telefone: telDigitos($('zap').value),
      servicoId: p.servico.id, servicoNome: p.servico.nome, preco: p.servico.preco, duracao: p.servico.duracao,
      data: p.data, inicio: p.inicio, barbeiroId: p.barbeiro && p.barbeiro.id, barbeiroNome: p.barbeiro && p.barbeiro.nome,
      servicoIds: p.servico.ids || [p.servico.id], hp: ($('hpSite') && $('hpSite').value) || ''
    }).then(function (ag) {
      if (p.barbeiro && !ag.barbeiroNome) ag = Object.assign({}, ag, { barbeiroNome: p.barbeiro.nome, barbeiroFoto: p.barbeiro.foto });
      clearTimeout(lento); st.enviando = false;
      fecharSheet(); sucesso(ag);
    }).catch(function (err) {
      clearTimeout(lento); st.enviando = false;
      $('voltar').disabled = false;
      b.disabled = false; b.textContent = 'Confirmar agendamento';
      if (err && err.code === 'ocupado') {
        fecharSheet();
        st.inicio = null;
        msgHorario('Esse horário acabou de ser ocupado. Escolha outro.');
        carregarHorarios().then(function () { rolarPara('s3'); });
        toast('Esse horário acabou de ser ocupado. Escolha outro.', 4200);
      } else {
        b.disabled = false; b.textContent = 'Tentar de novo';
        sheetMsg(err && err.code === 'invalido'
          ? 'Não foi possível confirmar esse horário. Atualize a página e tente de novo.'
          : JC.semRede(err) ? 'Sem conexão com a internet. Confira e toque em Tentar de novo.'
          : 'Não foi possível salvar agora. Tente de novo.');
        console.warn('[agendar] criar:', err && err.code);
      }
    });
  });

  /* ---------- sucesso ---------- */
  function sucesso(ag) {
    st.feito = true;
    var texto = 'Olá! Marquei ' + ag.servicoNome + (ag.barbeiroNome ? ' com ' + ag.barbeiroNome : '') + ' ' + diaZap(ag.data) + ' às ' + U.hhmm(ag.inicio) + ' na ' + LJ.nome + '. Nome: ' + ag.nome;
    var wa = ZAP ? 'https://wa.me/' + ZAP + '?text=' + encodeURIComponent(texto) : '';
    var primeiro = String(ag.nome).split(' ')[0];
    var links = '';
    var ic = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="' + d + '"/></svg>'; };
    var dt = function (min) { return ag.data.replace(/-/g, '') + 'T' + ('0' + Math.floor(min / 60)).slice(-2) + ('0' + (min % 60)).slice(-2) + '00'; };
    var titulo = ag.servicoNome + ' · ' + LJ.nome, local = LJ.endereco || '';
    var gcal = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(titulo) + '&dates=' + dt(ag.inicio) + '/' + dt(ag.fim) +
      '&ctz=America%2FBahia&location=' + encodeURIComponent(local) + '&details=' + encodeURIComponent(ag.barbeiroNome ? 'Com ' + ag.barbeiroNome : '');
    var circ = '';
    if (wa) circ += '<a class="suc-c" aria-label="Avisar no WhatsApp" target="_blank" rel="noopener noreferrer" href="' + esc(wa) + '"><span>' + ic('M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z') + '</span></a>';
    circ += '<a class="suc-c" aria-label="Salvar no Google Agenda" target="_blank" rel="noopener noreferrer" href="' + esc(gcal) + '"><span>' + ic('M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z') + '</span></a>';
    circ += '<button class="suc-c" type="button" id="suc-ics" aria-label="Salvar na agenda do iPhone"><span>' + ic('M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701') + '</span></button>';
    if (MAPS) links += '<a class="suc-l" target="_blank" rel="noopener noreferrer" href="' + esc(MAPS) + '">Como chegar</a>';
    if (INSTA) links += '<a class="suc-l" target="_blank" rel="noopener noreferrer" href="' + esc(INSTA) + '">@' + esc(LJ.instagram) + '</a>';
    $('sucesso').innerHTML =
      '<div class="suc-fundo" aria-hidden="true"><img src="img/capa.webp" alt="" decoding="async"></div>' +
      '<a class="logo-link rise" style="--i:0" href="index.html" aria-label="' + esc(LJ.nome) + ', início">' + JC.marca('marca-md') + '</a>' +
      '<div class="gl suc-card suc-vidro">' +
      '<div class="suc-ok" aria-hidden="true"><span class="suc-onda"></span><span class="suc-onda o2"></span><svg class="check suc-check" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30"/><path d="M20 33.5l8 8 16-18"/></svg></div>' +
      '<p class="eyebrow rise" style="--i:1">Horário marcado</p>' +
      '<h1 class="rise" style="--i:2;margin-top:8px" id="suc-t"></h1>' +
      '<p class="muted rise" style="--i:3;margin:6px 0 0">' + (wa ? 'Avise a barbearia no WhatsApp para confirmar.' : 'Até breve! Chegue alguns minutos antes.') + '</p>' +
      '<div class="kv suc-kv">' +
        kv('Serviço', ag.servicoNome) + (ag.barbeiroNome ? kv('Barbeiro', ag.barbeiroNome) : '') + kv('Dia', cap(diaLongo(ag.data))) +
        kv('Horário', U.hhmm(ag.inicio) + ' – ' + U.hhmm(ag.fim), true) + kv('Valor', U.brlCurto(ag.preco), true) +
      '</div></div>' +
      '<div class="suc-acoes rise" style="--i:5"><div class="suc-sep"><span>Confirmar e lembrar</span></div><div class="suc-circs">' + circ + '</div>' +
        '<button class="suc-outro" type="button" id="outro">Fazer outro agendamento</button>' +
        (links ? '<div class="suc-ls">' + links + '</div>' : '') + '</div>' +
      '<footer class="suc-pe rise" style="--i:6"><p class="suc-dev">Desenvolvido por</p><img class="suc-aego" src="img/aego-logo.png" alt="AEGO" width="44" height="44"><p class="suc-dir">© ' + new Date().getFullYear() + ' AEGO</p></footer>';
    $('suc-t').textContent = 'Até lá, ' + primeiro + '.';
    $('fluxo').classList.add('hidden');
    $('bar').classList.remove('is-on');
    $('sucesso').classList.remove('hidden');
    $('sucesso').classList.remove('suc-anim'); void $('sucesso').offsetWidth; $('sucesso').classList.add('suc-anim');
    window.scrollTo(0, 0);
    $('outro').addEventListener('click', reiniciar);
    // lembrete 30 min antes (Web Push): só pede permissão no toque
    if (window.AEGO_PUSH) {
      var circs = $('sucesso').querySelector('.suc-circs');
      window.AEGO_PUSH.botao($('sucesso').querySelector('.suc-acoes'), { papel: 'cliente', id: 'sucNotif', depoisDe: circs,
        extra: { agendamentoId: ag.id, telefone: String(ag.telefone || ag.whatsapp || $('zap').value || '').replace(/\D/g, ''), hora: U.hhmm(ag.inicio) } });
    }
    $('suc-ics').addEventListener('click', function () {
      var ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AEGO//Barber//PT', 'BEGIN:VEVENT', 'UID:' + Date.now() + '@aego', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z',
        'DTSTART:' + dt(ag.inicio), 'DTEND:' + dt(ag.fim), 'SUMMARY:' + titulo, 'LOCATION:' + local, 'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:' + titulo, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
      var u = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), l = document.createElement('a');
      l.href = u; l.download = 'agendamento.ics'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
    });
  }

  function reiniciar() {
    st.feito = false; st.servico = null; st.sel = []; st.ultimo = null; st.data = null; st.inicio = null; st.livres = []; st.barbeiro = null; equipeFeita = false; aplicarEquipe(st.cfg);
    $('nome').value = ''; $('zap').value = '';
    msgHorario('');
    ['s2', 's3', 'sB', 's4'].forEach(function (id) { $(id).classList.add('is-locked'); });
    $('horarios').innerHTML = '<p class="muted small">Escolha o serviço e o dia para ver os horários livres.</p>';
    $('nlivres').textContent = '';
    renderServicos(); renderDias(); atualizarBarra();
    $('sucesso').classList.add('hidden'); $('sucesso').innerHTML = '';
    $('fluxo').classList.remove('hidden');
    window.scrollTo(0, 0);
    // enquanto a tela de sucesso estava aberta o barbeiro pode ter mudado horário/serviços: relê
    Promise.all([DB.config(), DB.servicos()]).then(function (x) {
      aplicarCatalogo(x[1].filter(function (s) { return s.ativo !== false; }), x[0]);
    }).catch(function () {});
  }

  /* ---------- início ---------- */
  function erroCarga(err) {
    if (err && err.code === 'sem-config') { JC.pendente(false); return; }
    console.warn('[agendar] carregar:', err && (err.code || err.message));
    $('servicos').innerHTML = '<li><div class="empty"><strong>Não foi possível carregar os serviços.</strong>' +
      esc(JC.msgErro(err)) +
      '<button type="button" class="btn btn-ghost btn-block" data-recarregar style="margin-top:14px">Tentar de novo</button></div></li>';
  }
  // leitura funcionou, mas o barbeiro ainda não configurou serviços/horário: mensagem calma (a página atualiza sozinha)
  function emBreve() {
    $('servicos').innerHTML = '<li><div class="empty em-breve" id="emBreve"><strong>A agenda online abre em breve.</strong>' +
      (ZAP ? 'Enquanto isso, chame a barbearia no WhatsApp para marcar.' +
      '<a class="btn btn-ghost btn-block" style="margin-top:14px" href="https://wa.me/' + esc(ZAP) + '" target="_blank" rel="noopener noreferrer">Falar no WhatsApp</a>' : 'Volte daqui a pouco.') + '</div></li>';
    $('s2').classList.add('is-locked'); $('dias').innerHTML = ''; $('mes').textContent = ''; $('calAbrir').classList.add('hidden');
  }
  function pronto() { return st.servicos.length > 0 && st.cfg && st.cfg.existe !== false; }
  function aplicarCatalogo(lista, cfg) {
    var antes = pronto();
    st.cfg = cfg; aplicarEquipe(cfg); if (cfg && cfg.existe !== false) { renderTrust(cfg); renderRodape(cfg); }
    if (JSON.stringify(lista) !== JSON.stringify(st.servicos)) {   // catálogo mudou no painel
      st.servicos = lista;
      st.sel = (st.sel || []).filter(function (id) { return lista.some(function (s) { return s.id === id; }); }); st.servico = combinar();
      if (pronto()) { renderServicos(); atualizarBarra(); }
    }
    if (!pronto()) { emBreve(); return; }
    if (!antes) { revelados = false; renderServicos(); }
    renderDias();
    if (st.data && st.servico) carregarHorarios();
  }
  var ligado = false;
  function iniciar() {
    $('servicos').innerHTML = '<li class="muted small" style="padding:14px 0">Carregando serviços…</li>';
    DB.iniciar().then(function () {
      return Promise.all([DB.servicos(), DB.config()]);
    }).then(function (r) {
      if (!ligado) {
        ligado = true;
        DB.aoMudar(function () {
          if (st.feito) return;
          Promise.all([DB.config(), DB.servicos()]).then(function (x) {
            aplicarCatalogo(x[1].filter(function (s) { return s.ativo !== false; }), x[0]);
          }).catch(function () {});
        });
      }
      st.servicos = r[0].filter(function (s) { return s.ativo !== false; });
      st.cfg = r[1]; aplicarEquipe(st.cfg);
      if (st.cfg && st.cfg.existe !== false) { renderTrust(st.cfg); renderRodape(st.cfg); }
      if (!pronto()) { emBreve(); return; }
      renderServicos(); renderDias();
    }).catch(erroCarga);
  }
  iniciar();
})();
