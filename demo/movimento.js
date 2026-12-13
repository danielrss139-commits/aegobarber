/* AEGO Barber · v55 · REVELAR AO ROLAR (cliente e painel)
   Cada card entra quando aparece na tela rolando para baixo: fade + subida de 28 px + scale .97→1, 520 ms,
   ease-out forte, 70 ms entre cards vizinhos. IntersectionObserver (threshold .15, margem -12% embaixo).
   - Cliente (/demo/ e /b/<slug>/): etapas Dia, Horário, Barbeiro, Seus dados; vitrine (título e cartões);
     avaliações (bloco e cada avaliação); fecho e rodapé. A etapa Serviço e os cartões de serviço entram com a
     abertura da folha (anima.js), que continua como na v54.
   - Painel: KPIs, cartões, seções e itens da agenda.
   Estados (anima.css): .rv (escondido) → .rv-in (anima) → .rv-ok (fim; trava as animações antigas do card
   para nada piscar de novo). Anima só propriedades próprias (--rv-o/--rv-y/--rv-s → opacity/translate/scale),
   então nenhuma regra antiga com !important consegue "matar" a entrada.
   Nunca some: sem IntersectionObserver nada é escondido; se o observer não responder em 1,5 s tudo aparece;
   card que está na tela há 1,5 s sem ter entrado aparece. Folha fechada (#trilha.ag-pre) segura as etapas
   até a folha abrir (anima.js chama __aegoRevela.solta). Só "reduzir movimento" desliga (o modo leve não). */
(function (w, d) {
  'use strict';
  var reduz = !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var API = { reduz: reduz, log: { prep: 0, in: 0, fb: 0 }, solta: function () {} };
  w.__aegoRevela = API;
  if (reduz || !('IntersectionObserver' in w) || !('MutationObserver' in w)) return;

  var ALVOS = [
    // v56: as etapas saíram daqui (viraram uma pilha de cartas que entra com a folha, anima.css) e os títulos
    // .vt-stack-h h2 / .fim-t revelam letra por letra (efeitos.js)
    '.pg-cliente #works', '.pg-cliente .vt-stack-h .eyebrow', '.pg-cliente .vt-card',
    '.pg-cliente #avaliacoes', '.pg-cliente .av-lista > li',
    '.pg-cliente .fim-sub', '.pg-cliente .fim-img', '.pg-cliente #rodape > *',
    '.pg-painel .kpi', '.pg-painel main .sec', '.pg-painel .view .card', '.pg-painel .ag'
  ].join(', ');
  var DUR = 520, PASSO = 70, MAXD = 420;
  var vistos = new WeakSet(), paisFeitos = new WeakSet(), pend = new Set(), noTela = new Map();
  var vivo = false, livre = 0;

  function segurar(el) { var t = el.closest && el.closest('#trilha'); return !!(t && t.classList.contains('ag-pre')); }
  function fim(el) { el.classList.remove('rv', 'rv-in'); el.classList.add('rv-ok'); el.style.removeProperty('--rv-d'); }
  function entra(el, extra) {
    if (!pend.has(el)) return;
    pend.delete(el); noTela.delete(el); io.unobserve(el);
    var agora = performance.now(); livre = Math.max(livre, agora);
    var atraso = Math.min(MAXD, livre - agora) + (extra || 0); livre += PASSO;
    el.style.setProperty('--rv-d', Math.round(atraso) + 'ms');
    el.classList.add('rv-in'); API.log.in++;
    setTimeout(function () { fim(el); }, DUR + atraso + 80);
  }
  function emOrdem(lista) {
    return lista.sort(function (a, b) { var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return (ra.top - rb.top) || (ra.left - rb.left); });
  }
  var io = new IntersectionObserver(function (es) {
    vivo = true;
    var ok = [];
    es.forEach(function (e) {
      var el = e.target; if (!pend.has(el)) return;
      var rb = e.rootBounds, alto = rb ? rb.height : w.innerHeight;
      var visivel = e.isIntersecting && (e.intersectionRatio >= 0.15 || e.intersectionRect.height >= alto * 0.25);
      if (!visivel) { if (!e.isIntersecting) noTela.delete(el); return; }
      if (segurar(el)) { noTela.set(el, performance.now()); return; }
      ok.push(el);
    });
    emOrdem(ok).forEach(function (el) { entra(el); });
  }, { rootMargin: '0px 0px -12% 0px', threshold: [0, 0.15, 0.3] });

  function preparar(raiz) {
    var grupos = new Map(), hy = w.innerHeight;
    [].forEach.call(raiz.querySelectorAll(ALVOS), function (el) {
      if (vistos.has(el)) return;
      vistos.add(el);
      var pai = el.parentNode;
      // re-renderização da mesma lista (ex.: agenda do painel atualizou): não pisca de novo
      if (paisFeitos.has(pai) && !grupos.has(pai)) return;
      paisFeitos.add(pai); grupos.set(pai, 1);
      var r = el.getBoundingClientRect();
      if (r.height > 0 && r.bottom < 0) return;          // já passou (voltou com a página rolada): fica visível
      el.classList.add('rv'); pend.add(el); API.log.prep++;
      io.observe(el);
    });
  }
  // folha abriu (anima.js): etapas seguradas e as que já estão na tela entram em cascata, depois da folha
  API.solta = function (raiz, base) {
    var hy = w.innerHeight, lista = [];
    pend.forEach(function (el) {
      if (raiz && !raiz.contains(el)) return;
      var r = el.getBoundingClientRect();
      if (r.height > 0 && r.top < hy * 0.95 && r.bottom > 0) lista.push(el);
    });
    livre = performance.now();
    emOrdem(lista).forEach(function (el) { entra(el, base || 0); });
  };
  // rede de segurança: observer mudo em 1,5 s → mostra tudo; card na tela há 1,5 s sem entrar → entra
  function vigia() {
    if (!pend.size) return;
    var agora = performance.now(), hy = w.innerHeight, hx = w.innerWidth;
    if (!vivo && agora - t0 > 1500) { pend.forEach(function (el) { API.log.fb++; entra(el); }); return; }
    pend.forEach(function (el) {
      if (segurar(el)) return;
      var r = el.getBoundingClientRect();
      var naTela = r.height > 0 && r.top < hy && r.bottom > 0 && r.left < hx && r.right > 0;
      if (!naTela) { noTela.delete(el); return; }
      if (!noTela.has(el)) noTela.set(el, agora);
      else if (agora - noTela.get(el) >= 1500) { API.log.fb++; entra(el); }
    });
  }
  var t0 = performance.now(), agPend = false;
  function agendar() { if (agPend) return; agPend = true; requestAnimationFrame(function () { agPend = false; preparar(d); }); }
  function iniciar() {
    t0 = performance.now();
    preparar(d);
    new MutationObserver(agendar).observe(d.body, { childList: true, subtree: true });
    setInterval(vigia, 500);
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})(window, document);
