/* Etapas do agendamento (v23, minimalista): cada etapa tem o número dentro de um anel
   que se completa quando a etapa é concluída. Sem linha lateral. Só transform/opacity/stroke. */
(function () {
  var t = document.getElementById('trilha'); if (!t) return;
  var ids = ['s1', 's2', 's3', 'sB', 's4'];
  var passos = ids.map(function (id) { return document.getElementById(id); }).filter(Boolean);
  var reduz = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var C = 2 * Math.PI * 17;
  passos.forEach(function (s, i) {
    var head = s.querySelector('.step-head'); if (!head) return;
    var n = document.createElement('span'); n.className = 'tn'; n.setAttribute('aria-hidden', 'true');
    n.innerHTML = '<svg viewBox="0 0 40 40"><circle class="tn-base" cx="20" cy="20" r="17"/>' +
      '<circle class="tn-arco" cx="20" cy="20" r="17" style="stroke-dasharray:' + C.toFixed(2) + ';stroke-dashoffset:' + C.toFixed(2) + '"/></svg>' +
      '<b class="num">' + (i + 1) + '</b>';
    head.insertBefore(n, head.firstChild);
  });
  var raf = 0;
  function atualizar() {
    raf = 0;
    var atual = -1;
    for (var i = 0; i < passos.length; i++) { if (!passos[i].classList.contains('is-done') && !passos[i].classList.contains('is-locked')) { atual = i; break; } }
    passos.forEach(function (s, i) {
      var feito = s.classList.contains('is-done');
      s.classList.toggle('is-atual', i === atual);
      var arco = s.querySelector('.tn-arco');
      if (arco) arco.style.strokeDashoffset = feito ? 0 : (i === atual ? (C * .72).toFixed(2) : C.toFixed(2));
    });
  }
  function pedir() { if (!raf) raf = requestAnimationFrame(atualizar); }
  var mo = new MutationObserver(pedir);
  passos.forEach(function (s) { mo.observe(s, { attributes: true, attributeFilter: ['class'] }); });
  // entrada suave dos cartões ao rolar (uma vez só)
  if (!reduz && 'IntersectionObserver' in window) {
    passos.forEach(function (s) { s.classList.add('tr-esconde'); });
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('tr-entra'); e.target.classList.remove('tr-esconde'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -10% 0px', threshold: .05 });
    passos.forEach(function (s) { io.observe(s); });
  }
  pedir(); setTimeout(pedir, 600);
})();
