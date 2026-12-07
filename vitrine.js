/* AEGO Barber · efeitos da vitrine de planos (usado em /planos e no passo 1 do quiz)
   1) palavra gigante: letras entram uma a uma, depois brilho passando e leve parallax ao rolar
   2) carrossel de cartões no celular: indicador de pontos (pílulas) sincronizado com o deslize
   Sem dependências; respeita "reduzir movimento". */
(function () {
  'use strict';
  var calmo = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 1. palavra ---------- */
  document.querySelectorAll('.palavra[data-anim]').forEach(function (h) {
    var txt = h.textContent.trim();
    h.setAttribute('aria-label', txt); h.setAttribute('data-t', txt); h.textContent = '';
    var miolo = document.createElement('span'); miolo.className = 'p-miolo'; miolo.setAttribute('aria-hidden', 'true');
    txt.split('').forEach(function (c, i) {
      var s = document.createElement('span'); s.className = 'letra'; s.textContent = c; s.style.setProperty('--n', String(i));
      miolo.appendChild(s);
    });
    h.appendChild(miolo);
    h.classList.add('pronta');
    if (calmo || window.matchMedia('(hover: none)').matches) return;
    /* parallax: a palavra sobe mais devagar que a página (só transform, um rAF por quadro) */
    var pend = false;
    function mover() { pend = false; var y = Math.min(window.scrollY || 0, 600); h.style.setProperty('--py', (y * 0.22).toFixed(1)); }
    window.addEventListener('scroll', function () { if (!pend) { pend = true; requestAnimationFrame(mover); } }, { passive: true });
  });

  /* ---------- 2. pontos do carrossel ---------- */
  function pontos(box) {
    if (!box || box.dataset.pontos) return; box.dataset.pontos = '1';
    var nav = document.createElement('div'); nav.className = 'pontos-pl'; nav.setAttribute('aria-hidden', 'true');
    box.parentNode.insertBefore(nav, box.nextSibling);
    var cards = [], pills = [];
    function montar() {
      cards = Array.prototype.slice.call(box.children).filter(function (c) { return c.classList.contains('cartao-pl'); })
        .sort(function (a, b) { return a.offsetLeft - b.offsetLeft; });
      nav.textContent = ''; pills = cards.map(function (c) {
        var p = document.createElement('span'); p.className = 'pt';
        p.addEventListener('click', function () { box.scrollTo({ left: c.offsetLeft - inicio(), behavior: calmo ? 'auto' : 'smooth' }); });
        nav.appendChild(p); return p;
      });
      marcar();
    }
    function inicio() { return parseFloat(getComputedStyle(box).scrollPaddingLeft) || 0; }
    function marcar() {
      var x = box.scrollLeft + inicio(), melhor = 0, d = Infinity;
      cards.forEach(function (c, i) { var dd = Math.abs(c.offsetLeft - x); if (dd < d) { d = dd; melhor = i; } });
      pills.forEach(function (p, i) { p.classList.toggle('on', i === melhor); });
      nav.classList.toggle('mostra', box.scrollWidth > box.clientWidth + 4);
    }
    var pend = false;
    box.addEventListener('scroll', function () { if (!pend) { pend = true; requestAnimationFrame(function () { pend = false; marcar(); }); } }, { passive: true });
    window.addEventListener('resize', marcar);
    if (box.children.length) montar();
    else new MutationObserver(function (m, o) { if (box.children.length) { o.disconnect(); setTimeout(montar, 0); } }).observe(box, { childList: true });
    box.addEventListener('pl:mudou', marcar);
  }
  function iniciar() { document.querySelectorAll('.cartoes').forEach(pontos); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
