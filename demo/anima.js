/* AEGO Barber · v54/v55 · movimento do agendamento (cliente) e do painel
   Antes: "Agendar horário" pulava direto para os serviços (o modo leve desligava a rolagem suave e as entradas)
   e as etapas abriam com 6 px de deslocamento, imperceptível. Agora (300–450 ms, só transform/opacity):
   - Agendar horário: rolagem suave e a folha do agendamento SOBE (fade + 64 px + scale .96), os serviços entram em
     cascata (fade + subida, 60 ms entre um e outro) e as outras etapas logo atrás.
   - Etapa que libera (serviço → dia → horário → barbeiro → seus dados): conteúdo desliza de lado + fade; dias e
     barbeiros entram em cascata. Horários em cascata vêm do agendar.js (.tilt-in, estilo em anima.css).
   - Painel: cartões em cascata (movimento.js) com mais presença (anima.css).
   Classes: #trilha.ag-pre (escondido enquanto rola) → #trilha.ag-abre; .step.ag-lado. Nada disso bloqueia toque.
   Só "reduzir movimento" desliga (o modo leve não). window.__aegoAnima fica para os testes. */
(function (w, d) {
  'use strict';
  var reduz = !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var log = { abre: 0, lado: [], ch: 0 };
  w.__aegoAnima = { reduz: reduz, log: log };
  if (reduz) return;
  function $(id) { return d.getElementById(id); }
  function idx(lista, max) { [].forEach.call(lista, function (el, i) { el.style.setProperty('--k', String(Math.min(i, max || 10))); }); }

  /* ---------- cliente: abrir a folha do agendamento ---------- */
  var trilha = $('trilha'), tAbre = 0, tPre = 0, abriu = false;
  function abrir() {
    if (!trilha) return;
    clearTimeout(tAbre); clearTimeout(tPre);
    // v55: só os cartões que existem na abertura entram em cascata (ao escolher um serviço a lista é redesenhada e não pode piscar)
    [].forEach.call(trilha.querySelectorAll('#servicos > li'), function (li) { li.classList.add('ag-cas'); });
    idx(trilha.querySelectorAll('#servicos > li'), 8);
    idx([].filter.call(trilha.querySelectorAll('.step'), function (s) { return s.id !== 's1' && !s.classList.contains('hidden'); }), 6);
    // v55: só as etapas que já tinham entrado (rv-ok) e estavam escondidas pela folha fechada voltam junto com ela
    var pre = trilha.classList.contains('ag-pre');
    [].forEach.call(trilha.querySelectorAll('.step'), function (s) { s.classList.toggle('ag-volta', pre && s.classList.contains('rv-ok')); });
    trilha.classList.remove('ag-pre', 'ag-abre', 'ag-espera'); void trilha.offsetWidth;
    trilha.classList.add('ag-abre'); abriu = true; log.abre++;
    if (w.__aegoRevela) w.__aegoRevela.solta(trilha, 240);   // v55: etapas ainda não reveladas entram depois da folha
    tAbre = setTimeout(function () { trilha.classList.remove('ag-abre'); [].forEach.call(trilha.querySelectorAll('#servicos > li.ag-cas'), function (li) { li.classList.remove('ag-cas'); }); [].forEach.call(trilha.querySelectorAll('.ag-volta'), function (s) { s.classList.remove('ag-volta'); }); }, 1500);
  }
  if (trilha) {
    // toque em "Agendar horário": esconde a folha enquanto a página rola até ela e abre quando chega
    d.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-ir="trilha"]'); if (!a) return;
      var r = trilha.getBoundingClientRect(), longe = r.top > w.innerHeight * .35 || r.top < -40;
      if (!longe) { abrir(); return; }
      trilha.classList.remove('ag-abre'); trilha.classList.add('ag-pre');
      var foi = false;
      var go = function () { if (foi) return; foi = true; w.removeEventListener('scrollend', go); abrir(); };
      w.addEventListener('scrollend', go, { once: true });
      tPre = setTimeout(go, 650);   // navegador sem scrollend (ou rolagem instantânea)
    }, true);
    // chegou rolando com o dedo: abre uma vez quando a folha aparece
    if ('IntersectionObserver' in w) {
      // v55: a ponta da folha que aparece embaixo antes da hora fica guardada (sem piscar parada e depois sumir)
      var ioVivo = false, r0 = trilha.getBoundingClientRect();
      if (r0.top > w.innerHeight * .8) trilha.classList.add('ag-espera');
      setTimeout(function () { if (!ioVivo) { trilha.classList.remove('ag-espera'); abrir(); } }, 1500);   // observer mudo: mostra
      var io = new IntersectionObserver(function (es) {
        ioVivo = true;
        if (es[0].isIntersecting && !abriu && !trilha.classList.contains('ag-pre')) { abrir(); }
        if (abriu) io.disconnect();
      }, { rootMargin: '0px 0px -18% 0px', threshold: 0 });   // v55: abre já dentro da tela (antes abria na borda, sem ser vista)
      io.observe(trilha);
    }
    // etapa que libera: desliza de lado; dias e barbeiros em cascata
    var mo = new MutationObserver(function (ms) {
      ms.forEach(function (m) {
        var s = m.target, era = String(m.oldValue || '');
        if (era.indexOf('is-locked') < 0 || s.classList.contains('is-locked')) return;
        idx(s.querySelectorAll('.chips > .chip, .equipe > .eq'), 10);
        s.classList.remove('ag-lado', 'ag-fim'); void s.offsetWidth; s.classList.add('ag-lado');
        log.lado.push(s.id);
        clearTimeout(s._agT); s._agT = setTimeout(function () { s.classList.add('ag-fim'); s.classList.remove('ag-lado'); }, 1100);   // v55: ag-fim impede a animação antiga (abre) de recomeçar e piscar
      });
    });
    [].forEach.call(trilha.querySelectorAll('.step'), function (s) { mo.observe(s, { attributes: true, attributeFilter: ['class'], attributeOldValue: true }); });
  }

  /* ---------- confirmação: o check anima sempre (agendar.js monta #sucesso com .suc-anim) ---------- */
})(window, document);

/* v74 · frases da capa passando sozinhas */
(function () {
  function vai() {
    var box = document.getElementById('hzFrase'); if (!box) return;
    var fr = box.querySelectorAll('.hz-fr'), i = 0; if (fr.length < 2) return;
    setInterval(function () { fr[i].classList.remove('on'); i = (i + 1) % fr.length; fr[i].classList.add('on'); }, 3200);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', vai); else vai();
})();
