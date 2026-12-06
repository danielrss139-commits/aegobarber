/* Página de planos: troca o período (Semanal/Quinzenal/Mensal/Anual), atualiza preços e o texto do WhatsApp.
   Os preços vêm de /precos.js (tabela única). */
(function () {
  'use strict';
  var T = window.AEGO_PRECOS; if (!T) return;
  var per = 'mensal';
  function brl(v) { return 'R$ ' + Number(v).toFixed(2).replace('.', ','); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  var box = document.getElementById('periodos');
  T.ordem.forEach(function (k) {
    var b = el('button', '', T.periodos[k].nome); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.per = k;
    if (T.periodos[k].destaque) b.appendChild(el('span', 'eco', T.periodos[k].destaque));
    b.addEventListener('click', function () { per = k; render(); });
    box.appendChild(b);
  });
  function render() {
    box.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.per === per)); });
    var P = T.periodos[per];
    document.getElementById('perInfo').textContent = per === 'anual' ? 'Pagamento anual: o mais econômico.' : 'Cobrança ' + P.nome.toLowerCase() + '.';
    Object.keys(T.planos).forEach(function (id) {
      var pl = T.planos[id], v = pl.valores[per];
      var alvo = document.querySelector('[data-preco="' + id + '"]');
      alvo.textContent = (pl.entrada ? '+ ' : '') + brl(v) + ' ';
      alvo.appendChild(el('small', '', P.sufixo));
      var ex = document.querySelector('[data-extra="' + id + '"]'); ex.textContent = '';
      if (P.selo) ex.appendChild(el('span', 'gratis', P.selo));
      if (per !== 'mensal') ex.appendChild(el('div', 'equiv', '≈ ' + brl(v * P.porMes) + ' por mês'));
      var a = document.querySelector('a[data-plano="' + id + '"]');
      var msg = 'Olá, AEGO! Quero o plano ' + pl.nome + ' ' + P.nome.toLowerCase() + ' (' + brl(v) + P.sufixo + (pl.entrada ? ' + ' + brl(pl.entrada) + ' de entrada' : '') + ') para a minha barbearia.';
      a.href = 'https://wa.me/' + T.whatsapp + '?text=' + encodeURIComponent(msg);
    });
  }
  render();
})();
