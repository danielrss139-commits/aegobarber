/* Avaliações reais da barbearia (página do cliente).
   Só quem tem conta nesta loja e já foi atendido aqui pode avaliar; uma avaliação por cliente (editar substitui).
   O nome publicado é "Primeiro S." e vem da conta, não de um campo livre. Todo texto entra escapado. */
(function () {
  var nota = 0, estado = null;
  function $(i) { return document.getElementById(i); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function est(n) { var s = ''; for (var i = 1; i <= 5; i++) s += i <= n ? '★' : '☆'; return s; }
  function data(d) { var p = String(d || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; }
  function mostra(el, sim) { if (el) el.classList.toggle('hidden', !sim); }
  function render(r) {
    estado = r;
    var n = r.total || 0;
    $('av-media').textContent = '';
    var lst = r.lista || [], GS = window.GSTYLE;
    $('av-lista').innerHTML = (n && GS ? '<li class="gs-resumo">' + GS.resumo(r.media, n, false) + '</li>' : '') + lst.slice(0, 6).map(function (a, i) {
      return '<li class="av-item gs-card" data-i="' + i + '">' + (GS ? GS.card(a, false) : '') + '</li>';
    }).join('');
    Array.prototype.forEach.call($('av-lista').querySelectorAll('.gs-card'), function (li) {
      var a = lst[+li.dataset.i]; li.querySelector('b').textContent = a.nome || 'Cliente';
      var p = li.querySelector('.gs-txt'); if (p) p.textContent = a.texto;
    });
    mostra($('av-vazio'), !n);
    // formulário: só para quem pode avaliar
    var aviso = $('av-aviso'), entrar = $('av-entrar');
    mostra($('av-form'), !!r.podeAvaliar);
    mostra(entrar, !r.logado);
    if (!r.logado) { aviso.textContent = 'Entre na sua conta para avaliar.'; mostra(aviso, true); }
    else if (!r.podeAvaliar) { aviso.textContent = 'Depois do seu primeiro horário aqui, você pode deixar sua avaliação.'; mostra(aviso, true); }
    else mostra(aviso, false);
    if (r.podeAvaliar && r.minha) {
      $('av-form').querySelector('.field-label').textContent = 'Sua avaliação (editar substitui)';
      if (!nota) { nota = r.minha.estrelas; estrelas(); }
      if (!$('av-txt').value) $('av-txt').value = r.minha.texto || '';
      $('av-enviar').textContent = 'Atualizar avaliação';
    }
    if (window.AEGO_AV_RESUMO) window.AEGO_AV_RESUMO(r);
  }
  function carregar() { return window.DB.avaliacoes().then(render, function () { if (!estado) $('avaliacoes').classList.add('hidden'); }); }
  function estrelas() {
    var box = $('av-estrelas'); box.innerHTML = '';
    for (var i = 1; i <= 5; i++) (function (i) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'av-star' + (i <= nota ? ' on' : ''); b.textContent = i <= nota ? '★' : '☆';
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', i === nota); b.setAttribute('aria-label', i + ' estrela' + (i > 1 ? 's' : ''));
      b.onclick = function () { nota = i; estrelas(); };
      box.appendChild(b);
    })(i);
  }
  function msg(t) { var m = $('av-msg'); m.textContent = t; m.classList.remove('hidden'); }
  var ERROS = { login: 'Entre na sua conta para avaliar.', 'sem-atendimento': 'Só quem já foi atendido aqui pode avaliar.', limite: 'Muitas tentativas. Espere um pouco e tente de novo.', rede: 'Sem conexão. Tente de novo.' };
  document.addEventListener('DOMContentLoaded', function () {
    if (!$('avaliacoes')) return;
    if (!window.DB || !window.DB.avaliacoes) { $('avaliacoes').classList.add('hidden'); return; }
    mostra($('av-form'), false);
    estrelas(); carregar();
    $('av-entrar').addEventListener('click', function () { if (window.AEGO_CONTA) window.AEGO_CONTA.abrir('entrar'); });
    window.addEventListener('aego:conta', carregar);
    if (window.DB.aoMudar) window.DB.aoMudar(function () { carregar(); });
    $('av-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var t = $('av-txt').value.trim(), bt = $('av-enviar');
      if (!nota) return msg('Escolha de 1 a 5 estrelas.');
      bt.disabled = true;
      window.DB.avaliar(nota, t.slice(0, 500)).then(function (r) {
        msg(r.oculta ? 'Avaliação atualizada.' : 'Obrigado! Sua avaliação foi publicada.');
        return carregar();
      }, function (e) {
        msg(ERROS[e && e.code] || (e && e.message && e.message !== e.code ? e.message : 'Não foi possível enviar agora. Tente de novo.'));
        if (e && (e.code === 'login' || e.code === 'sem-atendimento')) carregar();
      }).then(function () { bt.disabled = false; });
    });
  });
})();
