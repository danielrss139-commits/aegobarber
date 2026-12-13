/* Página de planos: troca o período (Semanal/Quinzenal/Mensal/Anual), atualiza preços e o link do cadastro.
   Os preços vêm de /precos.js (tabela única). */
(function () {
  'use strict';
  var T = window.AEGO_PRECOS; if (!T) return;
  var per = 'mensal';
  var calmo = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function num(v) { return Number(v).toFixed(2).replace('.', ','); }
  function brl(v) { return 'R$ ' + num(v); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  /* número do preço: conta do valor antigo até o novo (só opacidade/transform no CSS) */
  function animarPreco(alvo, de, para, primeira) {
    if (calmo || de === para || !isFinite(de)) { alvo.textContent = num(para); return; }
    if (!primeira) { alvo.classList.remove('troca'); void alvo.offsetWidth; alvo.classList.add('troca'); }
    var t0 = performance.now() + (primeira ? 380 : 0), dur = primeira ? 1100 : 420;
    if (primeira) alvo.textContent = num(0);
    (function passo(t) {
      var k = Math.max(0, Math.min(1, (t - t0) / dur)), e = 1 - Math.pow(1 - k, 3);
      alvo.textContent = num(k < 1 ? de + (para - de) * e : para);
      if (k < 1) requestAnimationFrame(passo);
    })(t0);
  }
  var box = document.getElementById('periodos');
  T.ordem.forEach(function (k) {
    var b = el('button', '', T.periodos[k].nome); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.per = k;
    if (T.periodos[k].destaque) b.appendChild(el('span', 'eco', T.periodos[k].destaque));
    b.addEventListener('click', function () { per = k; render(); });
    box.appendChild(b);
  });
  var ultimo = {};
  function render() {
    box.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.per === per)); });
    box.style.setProperty('--i', String(T.ordem.indexOf(per)));
    var P = T.periodos[per];
    document.getElementById('perInfo').textContent = per === 'anual' ? 'Pagamento anual: o mais econômico.' : 'Cobrança ' + P.nome.toLowerCase() + '.';
    Object.keys(T.planos).forEach(function (id) {
      var pl = T.planos[id], v = pl.valores[per];
      var alvo = document.querySelector('[data-preco="' + id + '"]');
      // v56: na abertura o preço conta de 0 até o valor (junto com a entrada dos cartões)
      var prim = !(id in ultimo);
      animarPreco(alvo.querySelector('.num'), prim ? 0 : ultimo[id], v, prim); ultimo[id] = v;
      alvo.querySelector('.suf').textContent = P.sufixo;
      var ex = document.querySelector('[data-extra="' + id + '"]'); ex.textContent = '';
      if (P.selo) ex.appendChild(el('span', 'gratis', P.selo));
      if (per !== 'mensal') ex.appendChild(el('span', 'equiv', '≈ ' + brl(v * P.porMes) + ' por mês'));
      var a = document.querySelector('a[data-plano="' + id + '"]');
      // abre o cadastro (quiz) com o plano e o período já escolhidos
      a.href = '/cadastro/?plano=' + encodeURIComponent(id) + '&periodo=' + encodeURIComponent(per);
    });
  }
  render();
  /* no celular os cartões deslizam de lado: o plano em destaque já vem primeiro (ordem no CSS) */
  var trilho = document.getElementById('cartoes'); if (trilho) trilho.scrollLeft = 0;
})();
