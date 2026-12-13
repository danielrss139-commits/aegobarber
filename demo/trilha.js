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
  /* v56 · etapas ainda fechadas empilhadas como cartas: a 1ª fechada fica na frente, inteira; as seguintes ficam atrás
     dela, um pouco menores, mostrando só a ponta (com número e título). Quando uma etapa libera, ela se desdobra da
     pilha e as cartas de baixo deslizam para o novo lugar (FLIP: só translate, sem animar altura/margem).
     Classes: .pl-frente (1ª fechada), .pl-carta (atrás; --pl-s escala, --pl-z ordem). */
  var pos = new Map(), mov = !reduz;
  // o que vem depois da trilha (vitrine, avaliações, fecho) também desliza, senão pula e abre um vão
  function depois() { var l = [], e = t.nextElementSibling; while (e && l.length < 4) { if (e.offsetHeight) l.push(e); e = e.nextElementSibling; } return l; }
  function alvos() { return passos.concat(depois()); }
  function topo(el) { var y = 0; while (el) { y += el.offsetTop; el = el.offsetParent; } return y; }   // posição de layout (sem transform)
  function guardar() { alvos().forEach(function (s) { pos.set(s, topo(s)); }); }
  function empilhar() {
    var prof = -1;
    passos.forEach(function (s) {
      var oculto = s.classList.contains('hidden');
      var fechado = s.classList.contains('is-locked') && !oculto;
      if (!fechado) { s.classList.remove('pl-frente', 'pl-carta'); s.style.removeProperty('--pl-s'); s.style.removeProperty('--pl-z'); if (!oculto) prof = -1; return; }
      prof++;
      s.classList.toggle('pl-frente', prof === 0);
      s.classList.toggle('pl-carta', prof > 0);
      s.style.setProperty('--pl-s', String(Math.max(.88, 1 - prof * .035)));
      s.style.setProperty('--pl-z', String(20 - prof));
    });
  }
  function flip() {
    if (!mov) { guardar(); return; }
    alvos().forEach(function (s) {
      if (!pos.has(s) || s.classList.contains('hidden')) return;
      if (s.classList.contains('rv') || s.classList.contains('rv-in')) return;   // ainda entrando ao rolar (movimento.js)
      var antes = pos.get(s), agora = topo(s), dy = antes - agora;
      if (Math.abs(dy) < 2 || Math.abs(dy) > 900) return;
      s.style.transition = 'none'; s.style.translate = '0 ' + dy + 'px';
      void s.offsetWidth;
      s.style.transition = 'translate .5s cubic-bezier(.22,1,.36,1), scale .45s cubic-bezier(.22,1,.36,1)';
      s.style.translate = '0 0';
      clearTimeout(s._flT); s._flT = setTimeout(function () { s.style.removeProperty('translate'); s.style.removeProperty('transition'); }, 560);
    });
    guardar();
  }
  var raf = 0;
  function atualizar() {
    raf = 0;
    empilhar(); flip();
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
  // mudanças de tamanho que não vêm de classe (lista de serviços, horários): só atualiza as posições guardadas
  if ('ResizeObserver' in window) { var ro = new ResizeObserver(function () { if (!raf) guardar(); }); ro.observe(t); }
  window.addEventListener('resize', function () { guardar(); }, { passive: true });
  // v54: a entrada das etapas (abrir a folha, cascata, etapa nova deslizando) fica em anima.js
  pedir(); setTimeout(pedir, 600);
})();
