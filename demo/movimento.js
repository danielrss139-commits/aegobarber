/* AEGO Barber · v53 · movimento leve
   Entrada em cascata dos cartões (v54: fade + subida de 20 px, 420 ms, 60 ms entre um e outro) quando aparecem na tela.
   Vale para os produtos da vitrine e os cartões do painel; serviços, horários, barbeiros (tilt-in) e etapas já têm a sua (mesmo ritmo no CSS).
   Só transform/opacity · nunca atrasa o clique (o cartão já está no lugar, só fica transparente) · respeita "reduzir movimento". */
(function (w, d) {
  'use strict';
  if (!('IntersectionObserver' in w) || !('MutationObserver' in w)) return;
  if (w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var ALVOS = '.pg-cliente .vt-card, .pg-painel .kpi, .pg-painel main .sec';
  var vistos = typeof WeakSet === 'function' ? new WeakSet() : null, paisFeitos = vistos ? new WeakSet() : null;
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      var el = e.target;
      requestAnimationFrame(function () { el.classList.add('mv-in'); });
      // limpa as classes quando termina (não deixa transform preso no cartão)
      setTimeout(function () { el.classList.remove('mv', 'mv-in'); el.style.removeProperty('--mv-i'); }, 520 + (parseInt(el.style.getPropertyValue('--mv-i'), 10) || 0) * 60);
    });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });

  function preparar(raiz) {
    var grupos = new Map();
    (raiz.querySelectorAll ? raiz.querySelectorAll(ALVOS) : []).forEach(function (el) {
      if (vistos && vistos.has(el)) return;
      if (vistos) vistos.add(el);
      var pai = el.parentNode;
      // só a primeira vez em cada lista: ao re-renderizar (ex.: escolher um barbeiro) nada pisca de novo
      if (paisFeitos && paisFeitos.has(pai) && !grupos.has(pai)) return;
      if (paisFeitos) paisFeitos.add(pai);
      var n = grupos.get(pai) || 0;
      grupos.set(pai, n + 1);
      el.style.setProperty('--mv-i', String(Math.min(n, 8)));
      el.classList.add('mv');
      io.observe(el);
    });
  }
  var pend = false;
  function agendar() { if (pend) return; pend = true; requestAnimationFrame(function () { pend = false; preparar(d); }); }
  function iniciar() {
    preparar(d);
    new MutationObserver(agendar).observe(d.body, { childList: true, subtree: true });
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})(window, document);
