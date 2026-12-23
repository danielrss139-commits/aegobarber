/* AEGO · v81 · menu de 3 traços (gaveta com as seções) e 3 pontinhos (opções avançadas) */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var P = window.PAINEL, gav = $('gaveta'), pop = $('maisPop');
  if (!P || !gav || !pop) return;

  function abrirGaveta() {
    fecharPop();
    marcar();
    gav.classList.add('is-on'); gav.setAttribute('aria-hidden', 'false'); $('gavetaScrim').classList.add('is-on');
    document.body.classList.add('com-gaveta');
    var f = gav.querySelector('.menu-i.is-on') || gav.querySelector('.menu-i'); if (f) setTimeout(function () { f.focus({ preventScroll: true }); }, 220);
  }
  function fecharGaveta() {
    gav.classList.remove('is-on'); gav.setAttribute('aria-hidden', 'true'); $('gavetaScrim').classList.remove('is-on');
    document.body.classList.remove('com-gaveta');
  }
  function marcar() { gav.querySelectorAll('.menu-i[data-v]').forEach(function (b) { b.classList.toggle('is-on', b.dataset.v === P.st.view); }); }

  function abrirPop(bt) {
    $('maisDemo').classList.toggle('hidden', $('restaurarDemo').classList.contains('hidden'));
    var r = bt.getBoundingClientRect();
    pop.style.top = Math.round(r.bottom + 8) + 'px';
    pop.style.right = Math.max(10, Math.round(window.innerWidth - r.right)) + 'px';
    pop.hidden = false; requestAnimationFrame(function () { pop.classList.add('is-on'); });
  }
  function fecharPop() { pop.classList.remove('is-on'); pop.hidden = true; }

  function sistema() {
    P.irPara('conf');
    setTimeout(function () { var m = $('manut'); if (m) { m.open = true; m.scrollIntoView({ behavior: P.reduz() ? 'auto' : 'smooth', block: 'start' }); } }, 380);
  }

  document.addEventListener('click', function (e) {
    var t;
    if (e.target.closest('[data-menu]')) return gav.classList.contains('is-on') ? fecharGaveta() : abrirGaveta();
    if (e.target.closest('[data-gaveta-fechar]')) return fecharGaveta();
    if (e.target.closest('.gaveta .menu-i')) { setTimeout(fecharGaveta, 60); }
    if ((t = e.target.closest('[data-mais]'))) { e.stopPropagation(); return pop.hidden ? abrirPop(t) : fecharPop(); }
    if ((t = e.target.closest('[data-mais-acao]'))) {
      fecharPop();
      var a = t.dataset.maisAcao;
      if (a === 'csv') $('exportCsv').click();
      else if (a === 'aviso') $('testeBtn').click();
      else if (a === 'demo') $('restaurarDemo').click();
      else sistema();
      return;
    }
    if (!pop.hidden && !e.target.closest('#maisPop')) fecharPop();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { fecharGaveta(); fecharPop(); } });
  window.addEventListener('resize', fecharPop);

  // arrastar para a esquerda fecha a gaveta
  var x0 = null;
  gav.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
  gav.addEventListener('touchend', function (e) { if (x0 != null && e.changedTouches[0].clientX - x0 < -60) fecharGaveta(); x0 = null; }, { passive: true });

  var antes = P.sempre;
  P.sempre = function () { if (antes) antes.apply(this, arguments); marcar(); };
})();
