/* AEGO Barber · "Garanta o link da sua barbearia" (tela inicial, v52)
   O campo mostra o link se formando enquanto a pessoa digita o nome (estilo bio.site):
   cada letra vira minúscula e sem acento, espaço e símbolo viram hífen, 1 para 1, então o
   nome original (com acento e maiúsculas) fica guardado à parte e vai para /cadastro/?nome=.
   O link final usa a MESMA regra do servidor (slugDe em server/api.js) e a disponibilidade vem de
   GET /api/cadastro/slug (se já estiver em uso, mostra a sugestão que o cadastro vai usar). */
(function () {
  'use strict';
  var campo = document.getElementById('glNome');
  if (!campo) return;
  var form = document.getElementById('glForm'), vivo = document.getElementById('glVivo'), st = document.getElementById('glStatus');
  /* igual a slugDe() de server/api.js */
  function slugDe(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, ''); }
  /* versão "letra a letra" só para exibir no campo: mesmo tamanho do texto digitado */
  function letra(c) {
    if (/[a-z0-9]/.test(c)) return c;
    var n = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return n.length === 1 && /[a-z0-9]/.test(n) ? n : '-';
  }
  function exibir(s) { var o = ''; for (var i = 0; i < s.length; i++) o += letra(s.charAt(i)); return o; }

  var bruto = '', mostrado = '', compondo = false, timer = null, seq = 0;
  function aplicar() {
    var v = campo.value, p = mostrado;
    if (v === p) return;
    var cursor = campo.selectionEnd == null ? v.length : campo.selectionEnd;
    var fim = Math.min(v.length - cursor, p.length);                 // o que vem depois do cursor não mudou
    var ini = 0, lim = Math.min(cursor, p.length - fim);
    while (ini < lim && v.charAt(ini) === p.charAt(ini)) ini++;
    var novo = v.slice(ini, v.length - fim);
    bruto = (bruto.slice(0, ini) + novo + bruto.slice(p.length - fim)).slice(0, 60);
    mostrado = exibir(bruto);
    campo.value = mostrado;
    var pos = Math.min(ini + novo.length, mostrado.length);
    try { campo.setSelectionRange(pos, pos); } catch (e) {}
    atualizar();
  }
  function status(txt, cls) { st.textContent = txt; st.className = 'gl-status' + (cls ? ' ' + cls : ''); }
  function link(s) {
    vivo.textContent = '';
    vivo.appendChild(document.createTextNode('aegobarber.pages.dev/b/'));
    var b = document.createElement('b'); b.textContent = s; vivo.appendChild(b);
  }
  function atualizar() {
    clearTimeout(timer);
    var s = slugDe(bruto);
    vivo.hidden = !s; if (s) link(s);
    if (!s) return status('');
    if (s.length < 3) return status('Use pelo menos 3 letras.', 'ruim');
    status('Conferindo…');
    timer = setTimeout(function () {
      var n = ++seq;
      fetch('/api/cadastro/slug?s=' + encodeURIComponent(s) + '&nome=' + encodeURIComponent(bruto), { credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (n !== seq) return;
          if (!j.ok) return status(j.erro === 'limite' ? 'Muitas tentativas. Tente daqui a pouco.' : '', j.erro === 'limite' ? 'ruim' : '');
          if (j.livre) return status('Disponível', 'ok');
          if (j.sugestao) { link(j.sugestao); return status('“' + s + '” já está em uso · seu link será este', 'ruim'); }
          status('Esse link já está em uso.', 'ruim');
        }, function () { if (n === seq) status(''); });
    }, 400);
  }
  campo.addEventListener('compositionstart', function () { compondo = true; });
  campo.addEventListener('compositionend', function () { compondo = false; aplicar(); });
  campo.addEventListener('input', function () { if (!compondo) aplicar(); });
  /* teclado do Android não cobre o campo */
  campo.addEventListener('focus', function () {
    setTimeout(function () { try { form.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { form.scrollIntoView(); } }, 300);
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (compondo) { compondo = false; aplicar(); }
    var nome = bruto.replace(/\s+/g, ' ').trim();
    if (slugDe(nome).length < 3) { status('Digite o nome da sua barbearia.', 'ruim'); campo.focus(); return; }
    location.href = '/cadastro/?nome=' + encodeURIComponent(nome);
  });
})();
