/* Saudação da capa: muda conforme o horário de quem abre o site
   e troca a frase sozinha a cada poucos segundos. */
(function () {
  var FRASES = {
    manha: ['Bom dia.<br>Comece o dia com seu melhor corte.', 'Bom dia.<br>Visual novo, dia novo.'],
    tarde: ['Boa tarde.<br>Sua tarde pede um corte novo.', 'Boa tarde.<br>Ainda dá tempo de ficar na régua.'],
    noite: ['Boa noite.<br>Comece hoje com seu melhor corte.', 'Boa noite.<br>Garanta já o horário de amanhã.']
  };
  function periodo() {
    var h = new Date().getHours();
    if (h >= 5 && h < 12) return 'manha';
    if (h >= 12 && h < 18) return 'tarde';
    return 'noite';
  }
  function iniciar() {
    var el = document.querySelector('.capa-frase');
    if (!el) return;
    el.classList.add('saud');
    var i = 0, p = periodo();
    function mostra() {
      var lista = FRASES[p];
      el.classList.remove('on');
      setTimeout(function () {
        el.innerHTML = lista[i % lista.length];
        el.classList.add('on');
      }, 380);
    }
    mostra();
    var reduz = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    setInterval(function () {
      var np = periodo();
      if (np !== p) { p = np; i = 0; } else if (!reduz) { i++; } else { return; }
      mostra();
    }, 6000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
