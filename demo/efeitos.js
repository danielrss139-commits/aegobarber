/* AEGO Barber · v56 · efeitos premium, sem dependências (CSP script-src 'self'). Estilos em /demo/efeitos.css.
   - Texto: títulos em Cormorant/serifados revelam letra por letra (desfoque → nítido + subida) quando aparecem.
   - Antigravidade: flutuação leve (3–5 px, 5,5–6 s) em elementos decorativos; parallax sutil da foto da capa.
   - Cartões de planos: tilt 3D só com mouse (no toque fica desligado: pesa e atrapalha o deslize do carrossel);
     brilho passando no plano em destaque.
   - Botões principais: brilho passando de tempos em tempos.
   - Números: preço dos planos conta de 0 ao aparecer (planos.js); KPIs do painel já contam (painel-pro.js).
   Tudo com transform/opacity; will-change só durante a entrada. "Reduzir movimento" desliga tudo. Não usa html.lite. */
(function (w, d) {
  'use strict';
  var reduz = !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var EF = { reduz: reduz, txt: 0, brilho: 0, flutua: 0, tilt: 0 };
  w.__aegoEfeitos = EF;
  if (reduz) return;

  /* ---------- 1. texto letra por letra ---------- */
  function dividir(el) {
    if (el.__ef) return; el.__ef = 1;
    var rotulo = el.textContent.replace(/\s+/g, ' ').trim(); if (!rotulo) return;
    var n = 0;
    function trata(no) {
      if (no.nodeType === 3) {
        var frag = d.createDocumentFragment();
        no.nodeValue.split(/(\s+)/).forEach(function (parte) {
          if (!parte) return;
          if (/^\s+$/.test(parte)) { frag.appendChild(d.createTextNode(' ')); return; }
          var p = d.createElement('span'); p.className = 'ef-p'; p.setAttribute('aria-hidden', 'true');
          Array.from(parte).forEach(function (c) {
            var l = d.createElement('span'); l.className = 'ef-l'; l.textContent = c; l.style.setProperty('--n', String(Math.min(n++, 40)));
            p.appendChild(l);
          });
          frag.appendChild(p);
        });
        no.parentNode.replaceChild(frag, no);
      } else if (no.nodeType === 1 && no.tagName !== 'BR') {
        Array.from(no.childNodes).forEach(trata);
      }
    }
    Array.from(el.childNodes).forEach(trata);
    el.setAttribute('aria-label', rotulo);
    el.classList.add('ef-txt'); EF.txt++;
    var g = el.querySelector('em'); if (g && /text/.test(getComputedStyle(g).webkitBackgroundClip || getComputedStyle(g).backgroundClip || '')) g.classList.add('ef-grad');
  }
  function ligar(el) {
    if (el.classList.contains('ef-on')) return;
    el.classList.add('ef-on');
    var qtd = el.querySelectorAll('.ef-l').length;
    var atraso = parseFloat(getComputedStyle(el).getPropertyValue('--ef-d')) || 0;
    el.style.willChange = 'opacity';
    setTimeout(function () { el.classList.add('ef-fim'); el.classList.remove('ef-on'); el.style.willChange = ''; }, atraso + 820 + Math.min(qtd, 40) * 24 + 80);
  }
  var ioTxt = 'IntersectionObserver' in w ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { ioTxt.unobserve(e.target); ligar(e.target); } });
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.2 }) : null;
  function revelar(el, atrasoMs) {
    if (!el || el.__ef) return;
    dividir(el);
    if (!el.classList.contains('ef-txt')) return;
    if (atrasoMs) el.style.setProperty('--ef-d', atrasoMs + 'ms');
    if (ioTxt) ioTxt.observe(el); else ligar(el);
    // rede de segurança: nunca fica escondido
    setTimeout(function () { if (!el.classList.contains('ef-on') && !el.classList.contains('ef-fim')) ligar(el); }, 4000);
  }

  /* ---------- 2. brilho passando ---------- */
  function brilho(el, opt) {
    if (!el || el.querySelector(':scope > .ef-brilho')) return;
    opt = opt || {};
    var cs = getComputedStyle(el);
    if (cs.position === 'static') el.classList.add('ef-brilho-pai');
    var s = d.createElement('span'); s.className = 'ef-brilho' + (opt.escuro ? ' ef-escuro' : ''); s.setAttribute('aria-hidden', 'true');
    if (opt.dur) s.style.setProperty('--ef-sd', opt.dur);
    if (opt.atraso) s.style.setProperty('--ef-sa', opt.atraso);
    s.appendChild(d.createElement('i'));
    el.appendChild(s); EF.brilho++;
  }
  function claro(el) {   // fundo claro? (então o brilho branco não aparece: usa a versão discreta)
    var m = getComputedStyle(el).backgroundColor.match(/\d+(\.\d+)?/g); if (!m) return false;
    return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) > 170;
  }

  /* ---------- 3. tilt 3D (só mouse) ---------- */
  function tilt(card) {
    if (!card || card.__tilt) return; card.__tilt = 1;
    card.classList.add('ef-tilt'); EF.tilt++;
    // a entrada (subir, fill both) prenderia o transform em "none": depois que ela termina, sai do caminho
    card.addEventListener('animationend', function (e) { if (e.target === card && /subir/.test(e.animationName)) card.style.animation = 'none'; });
    var raf = 0, ev = null;
    function aplica() {
      raf = 0; if (!ev) return;
      var r = card.getBoundingClientRect();
      var x = (ev.clientX - r.left) / r.width - .5, y = (ev.clientY - r.top) / r.height - .5;
      card.style.setProperty('--ef-ry', (x * 6).toFixed(2) + 'deg');
      card.style.setProperty('--ef-rx', (-y * 5).toFixed(2) + 'deg');
    }
    card.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      ev = e; card.classList.add('ef-tilt-on'); if (!raf) raf = requestAnimationFrame(aplica);
    });
    card.addEventListener('pointerleave', function () { ev = null; card.classList.remove('ef-tilt-on'); card.style.removeProperty('--ef-rx'); card.style.removeProperty('--ef-ry'); });
  }

  function flutua(el, atraso, leve) {
    if (!el || el.__fl) return; el.__fl = 1;
    el.classList.add(leve ? 'ef-flutua-s' : 'ef-flutua'); el.style.setProperty('--ef-fd', (atraso || 0) + 's'); EF.flutua++;
  }

  /* ---------- 4. parallax da foto da capa (cliente) ---------- */
  function parallaxCapa() {
    var img = d.querySelector('#cpPapel .cp-img'), papel = d.getElementById('cpPapel');
    if (!img || !papel || papel.classList.contains('cp-estatico')) return;
    var pend = false, ult = -1;
    img.style.transformOrigin = '50% 30%';
    function aplica() {
      pend = false;
      var h = w.innerHeight || 800, y = Math.min(w.pageYOffset || 0, h * 1.2);
      var v = Math.round(y * 0.16 * 10) / 10;
      if (v === ult) return; ult = v;
      // sobe mais devagar que a página e cresce 4% (a borda de baixo nunca aparece)
      img.style.transform = 'translate3d(0,' + (-v) + 'px,0) scale(' + (1.04 + Math.min(y / h, 1) * .03).toFixed(3) + ')';
    }
    function pede() { if (!pend) { pend = true; requestAnimationFrame(aplica); } }
    w.addEventListener('scroll', pede, { passive: true });
    w.addEventListener('resize', pede, { passive: true });
    aplica(); EF.parallax = 1;
  }

  function iniciar() {
    var b = d.body, cli = b.classList.contains('pg-cliente'), pain = b.classList.contains('pg-painel');
    /* vitrines (/, /planos, /cadastro/) */
    var h1i = d.querySelector('.topo-i h1'); if (h1i) revelar(h1i, 120);
    var q1 = d.querySelector('.quiz .passo[data-passo="plano"] h1'); if (q1) revelar(q1, 80);
    d.querySelectorAll('.nav-pl .m img, .marca img').forEach(function (im, i) { flutua(im, i * .7, true); });
    /* cartões de planos / vitrine: tilt (mouse) + brilho no destaque */
    function cartoes() {
      d.querySelectorAll('.cartao-pl').forEach(function (c) {
        tilt(c);
        if (c.classList.contains('forte')) brilho(c, { dur: '7s', atraso: '1.8s', escuro: true });
      });
      d.querySelectorAll('.cartao-pl.forte .selo-pl').forEach(function (s) { flutua(s, .4, true); });
      d.querySelectorAll('.cartao-pl.forte .pilula').forEach(function (p) { brilho(p, { dur: '6s', atraso: '2.6s' }); });
    }
    cartoes();
    var cbox = d.getElementById('planos');
    if (cbox && cbox.classList.contains('cartoes') && 'MutationObserver' in w) new MutationObserver(function () { cartoes(); }).observe(cbox, { childList: true });
    /* cliente: títulos de seção + capa */
    if (cli) {
      parallaxCapa();
      var vez = function () {
        d.querySelectorAll('.vt-stack-h h2, #fimT, .av-cab h2, #avaliacoes > h2').forEach(function (h) { revelar(h, 60); });
        var bt = d.querySelector('.hz-capa .hz-bt1'); if (bt) brilho(bt, { dur: '6.5s', atraso: '2.2s', escuro: claro(bt) });
        var cont = d.getElementById('continuar'); if (cont) brilho(cont, { dur: '6.5s', atraso: '3s' });
      };
      vez();
      // vitrine e avaliações chegam depois (dados): tenta de novo quando a página muda
      if ('MutationObserver' in w) {
        var t = 0, mo = new MutationObserver(function () { clearTimeout(t); t = setTimeout(vez, 120); });
        mo.observe(d.getElementById('fluxo') || b, { childList: true, subtree: true });
        setTimeout(function () { mo.disconnect(); }, 15000);
      }
    }
    if (pain) {
      var vp = function () { d.querySelectorAll('.pg-painel .hero-saud h1, .pg-painel .saud-t').forEach(function (h) { revelar(h, 80); }); };
      vp();
    }
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})(window, document);
