/* Decisões antes de pintar (único script síncrono no <head>; o resto é defer). Carregar DEPOIS de loja.config.js.
   - html.lite: aparelho fraco (≤4 núcleos ou ≤4 GB, ou sem backdrop-filter) -> mesmo vidro translúcido com desfoque menor
     (10px), fundo parado, sem tilt 3D. Nunca vira cartão sólido.
     Forçar no celular: ?lite=1 (liga) ou ?lite=0 (desliga) — fica salvo no aparelho; ?lite=auto volta ao automático.
   - v54: abertura animada = entrada.js (site e app). boot.js não cria mais splash nem html.intro.
   - html.pausado: aba escondida -> animações contínuas param.
   - Aplica cedo a cor de destaque e a imagem de fundo do loja.config.js (sem "piscar" a cor padrão). */
(function (w, d) {
  'use strict';
  var html = d.documentElement, n = w.navigator || {}, lite = false, forca = null, L = w.LOJA || {};
  try {
    var q = /(?:^|[?&])lite=(0|1|auto)(?:&|$)/.exec(w.location.search.slice(1));
    if (q) { if (q[1] === 'auto') localStorage.removeItem('bt_lite'); else localStorage.setItem('bt_lite', q[1]); }
    forca = localStorage.getItem('bt_lite');
  } catch (e) {}
  var temBlur = !!(w.CSS && CSS.supports && (CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)')));
  if (forca === '1') lite = true;
  else if (forca !== '0') lite = !temBlur || (n.hardwareConcurrency > 0 && n.hardwareConcurrency <= 4) || (n.deviceMemory > 0 && n.deviceMemory <= 4);
  if (lite) html.classList.add('lite');

  // cor de destaque e fundo (valores validados: nada de CSS arbitrário vindo do arquivo)
  var cor = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(L.corDestaque || '') ? L.corDestaque : '#d9b77e';
  html.style.setProperty('--ac', cor);
  var f = L.fundo || {};
  if (f.imagem && /^[\w\-./]+\.(webp|jpe?g|png|avif)$/i.test(f.imagem) && f.imagem.indexOf('..') < 0) {
    html.style.setProperty('--fundo-img', 'url("' + f.imagem + '")');
    var k = Math.max(0, Math.min(.9, Number(f.escurecer)));
    html.style.setProperty('--fundo-esc', String(isFinite(k) ? k : .55));
    html.classList.add('com-fundo');
  }

  var reduz = !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var chave = 'bt_intro_' + (html.getAttribute('data-intro') || '');

  /* ---------- v54: abertura ----------
     A tela de entrada (site e app instalado) agora é a de entrada.js, carregado logo depois deste arquivo
     (mesma coreografia da abertura do AEGO Patrimônio). Aqui não há mais splash nem html.intro. */
  var app = (w.matchMedia && w.matchMedia('(display-mode: standalone)').matches) || n.standalone === true;
  var splash = false;

  /* ---------- v53: entrada sem pulos ----------
     - Topo do cliente: o texto espera as fontes (Hanken/Cormorant) para não trocar de fonte e pular na frente do cliente.
       Teto de 900 ms: rede lenta mostra com a fonte reserva e nunca deixa a página escondida.
     - Foto de capa: aparece com fade quando terminou de baixar (nunca meio carregada/cortada sobre o cinza). */
  if (html.getAttribute('data-intro') === 'cliente') {
    html.classList.add('esp-fontes');
    var soltaF = function () { html.classList.remove('esp-fontes'); };
    setTimeout(soltaF, 900);
    try {
      if (d.fonts && d.fonts.load) Promise.all([d.fonts.load('500 16px "Hanken Grotesk"'), d.fonts.load('italic 500 16px "Cormorant Garamond"')])
        .then(function () { if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', soltaF); else soltaF(); }, soltaF);
      else soltaF();
    } catch (e) { soltaF(); }
    var capa = function () {
      var im = d.querySelector('.cp-img'); if (!im) return;
      var ok = function () { im.classList.add('cp-ok'); };
      if (im.complete && im.naturalWidth) { (im.decode ? im.decode().catch(function () {}) : Promise.resolve()).then(ok); }
      else { im.addEventListener('load', ok); im.addEventListener('error', ok); }
      setTimeout(ok, 8000);
    };
    html.classList.add('esp-capa');
    if (d.readyState !== 'loading') capa(); else d.addEventListener('DOMContentLoaded', capa);
  }

  function vis() { html.classList.toggle('pausado', d.visibilityState === 'hidden'); }
  d.addEventListener('visibilitychange', vis); vis();

  w.JC_BOOT = { lite: lite, reduz: reduz, chaveIntro: chave, app: app, splash: splash };
})(window, document);
