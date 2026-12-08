/* AEGO Barber · área do cliente (conta.html)
   - Meus agendamentos: Próximos (data, horário, serviço, barbeiro, preço, situação; Cancelar até 2h antes)
     e Anteriores ("Agendar de novo" abre o agendamento com o mesmo serviço).
   - Perfil: foto (reduzida no aparelho para 256 px, JPEG/WebP, até ~140 KB), nome, WhatsApp, e-mail, senha, Sair, Excluir conta.
   - Sem login: volta para a página da barbearia com a folha de login aberta (?entrar=1).
   Usa window.DB.cliente (db-demo.js ou db-api.js). Todo texto de fora entra por textContent / JC.esc. */
(function (w, d) {
  'use strict';
  var $ = function (id) { return d.getElementById(id); };
  var main = $('ctMain');
  if (!w.JC || !w.DB || !w.JC.loja) return;
  var L = w.JC.loja, C = w.DB.cliente, U = w.DB.util, esc = w.JC.esc;
  d.title = 'Minha conta · ' + L.nome;
  $('ctLoja').textContent = L.nome;

  if (!C) {                                                         // loja no Firebase: sem contas de cliente
    main.innerHTML = '<section class="ct-card"><h1 class="ct-ola">Conta indisponível</h1><p class="ct-mini">Esta barbearia ainda não usa contas de cliente.</p><a class="cc-bt" href="./">Voltar</a></section>';
    main.removeAttribute('aria-busy');
    return;
  }

  var st = { cli: null, lista: [], cancelando: null };
  var FOTO_MAX = 140 * 1024;

  var MSG = {
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'email-em-uso': 'Já existe outra conta com esse e-mail nesta barbearia.',
    'senha-fraca': 'A senha precisa de 8 caracteres ou mais, com letra e número.',
    'senha-atual': 'Senha atual incorreta.',
    'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos e tente de novo.',
    'limite': 'Muitas alterações seguidas. Espere um pouco e tente de novo.',
    'foto-grande': 'A foto ficou grande demais. Tente outra imagem.',
    'foto-invalida': 'Não deu para usar essa imagem. Tente uma foto JPG ou PNG.',
    'prazo': 'Cancelamento só até 2h antes. Fale com a barbearia.',
    'nao-encontrado': 'Esse horário não está mais na sua conta.'
  };
  function msgErro(e) {
    if (!e) return 'Não foi possível agora. Tente de novo.';
    if (MSG[e.code]) return MSG[e.code];
    if (e.code === 'invalido') return { nome: 'Digite seu nome (2 a 60 letras).', email: 'Confira o e-mail.', telefone: 'Confira o WhatsApp com DDD.' }[e.message] || 'Confira os dados.';
    if (w.JC.semRede && w.JC.semRede(e)) return 'Sem conexão com a internet. Confira e tente de novo.';
    return 'Não foi possível agora. Tente de novo.';
  }
  function toast(t, ms) {
    var x = $('toast'); x.textContent = t; x.classList.add('is-on'); clearTimeout(toast._t);
    toast._t = setTimeout(function () { x.classList.remove('is-on'); }, ms || 3000);
  }
  function msg(id, t) { var m = $(id); if (!t) { m.hidden = true; m.textContent = ''; return; } m.textContent = t; m.hidden = false; }
  function sair401(e) { if (e && e.code === 'permission-denied') { w.location.replace('./?entrar=1'); return true; } return false; }
  function mascara(v) {
    var x = U.soDigitos(v); if (x.length > 11 && x.indexOf('55') === 0) x = x.slice(2); x = x.slice(0, 11);
    if (!x.length) return '';
    if (x.length === 10 && x.charAt(2) !== '9') return '(' + x.slice(0, 2) + ') ' + x.slice(2, 6) + '-' + x.slice(6);
    var o = '(' + x.slice(0, 2); if (x.length >= 2) o += ') '; if (x.length > 2) o += x.slice(2, 3); if (x.length > 3) o += ' ' + x.slice(3, 7); if (x.length > 7) o += '-' + x.slice(7, 11);
    return o;
  }
  function iniciais(n) { return w.JC.iniciais ? w.JC.iniciais(n) : String(n || '?').charAt(0).toUpperCase(); }

  /* ---------- cabeçalho ---------- */
  function avatar(alvo) {
    alvo.innerHTML = '';
    if (st.cli.foto) { var im = d.createElement('img'); im.alt = ''; im.src = st.cli.foto; im.decoding = 'async'; alvo.appendChild(im); }
    else alvo.textContent = iniciais(st.cli.nome);
  }
  function desenharCab() {
    var primeiro = String(st.cli.nome || '').split(' ')[0];
    $('ctOla').textContent = 'Olá, ' + primeiro;
    $('ctEmailTopo').textContent = st.cli.email || '';
    avatar($('ctAv')); avatar($('ctAvPerfil'));
    $('ctTirarFoto').hidden = !st.cli.foto;
  }

  /* ---------- abas ---------- */
  var abas = [$('abaAg'), $('abaPerfil')];
  function mostrarAba(nome, foco) {
    abas.forEach(function (b) {
      var on = b.getAttribute('data-aba') === nome;
      b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
      $(b.getAttribute('aria-controls')).hidden = !on;
      if (on && foco) b.focus();
    });
    try { w.history.replaceState(null, '', nome === 'perfil' ? '#perfil' : '#agendamentos'); } catch (e) {}
  }
  abas.forEach(function (b, i) {
    b.addEventListener('click', function () { mostrarAba(b.getAttribute('data-aba')); });
    b.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault(); mostrarAba(abas[(i + 1) % 2].getAttribute('data-aba'), true);
    });
  });

  /* ---------- agendamentos ---------- */
  var SITUACAO = { atendido: 'Concluído', cancelado: 'Cancelado', faltou: 'Não compareceu', marcado: 'Concluído' };
  function dataLonga(a) { var dt = U.parseISO(a.data); return U.DIAS3[dt.getDay()] + ', ' + dt.getDate() + ' ' + U.MESES3[dt.getMonth()]; }
  function horas(a) { return U.hhmm(a.inicio) + (a.fim ? '–' + U.hhmm(a.fim) : ''); }
  function itemFuturo(a) {
    var dt = U.parseISO(a.data), conf = st.cancelando === a.id, acao;
    if (!a.podeCancelar) acao = '<p class="ct-nota">Faltam menos de 2h: para desmarcar, fale com a barbearia.</p>';
    else if (conf) acao = '<div class="ct-conf" role="group" aria-label="Confirmar cancelamento"><p>Cancelar ' + esc(dataLonga(a)) + ' às ' + esc(U.hhmm(a.inicio)) + '?</p>' +
      '<div class="ct-linha"><button type="button" class="cc-bt-s" data-nao="1">Manter</button><button type="button" class="cc-bt-s cc-perigo" data-sim="' + esc(a.id) + '">Sim, cancelar</button></div></div>';
    else acao = '<button type="button" class="cc-bt-s ct-cancelar" data-cancelar="' + esc(a.id) + '">Cancelar horário</button>';
    return '<li class="ct-ag ct-card is-fut">' +
      '<div class="ct-data" aria-hidden="true"><span class="ct-data-s">' + esc(U.DIAS3[dt.getDay()]) + '</span><span class="ct-data-d">' + dt.getDate() + '</span><span class="ct-data-m">' + esc(U.MESES3[dt.getMonth()]) + '</span></div>' +
      '<div class="ct-ag-c"><p class="ct-ag-h"><span class="ct-sr">' + esc(dataLonga(a)) + ', </span>' + esc(horas(a)) + '</p>' +
      '<p class="ct-ag-s">' + esc(a.servicoNome || 'Serviço') + '</p>' +
      '<p class="ct-ag-m">' + (a.barbeiroNome ? 'com ' + esc(a.barbeiroNome) + ' · ' : '') + esc(U.brlCurto(a.preco)) + '</p>' +
      '<p class="ct-sit ct-sit-ok"><span class="ct-ponto" aria-hidden="true"></span>Confirmado</p>' +
      acao + '</div></li>';
  }
  function itemPassado(a) {
    var sit = SITUACAO[a.status] || a.status;
    var novo = a.servicoId ? '<a class="cc-bt-s ct-denovo" href="./?servico=' + encodeURIComponent(a.servicoId) + '#s1">Agendar de novo</a>' : '<a class="cc-bt-s ct-denovo" href="./#s1">Agendar de novo</a>';
    return '<li class="ct-ag ct-card ct-ag-pas">' +
      '<div class="ct-ag-c"><p class="ct-ag-h">' + esc(dataLonga(a)) + ' · ' + esc(U.hhmm(a.inicio)) + '</p>' +
      '<p class="ct-ag-s">' + esc(a.servicoNome || 'Serviço') + '</p>' +
      '<p class="ct-ag-m">' + (a.barbeiroNome ? 'com ' + esc(a.barbeiroNome) + ' · ' : '') + esc(U.brlCurto(a.preco)) + '</p>' +
      '<p class="ct-sit' + (a.status === 'cancelado' || a.status === 'faltou' ? ' ct-sit-off' : '') + '"><span class="ct-ponto" aria-hidden="true"></span>' + esc(sit) + '</p></div>' +
      novo + '</li>';
  }
  function desenharLista() {
    var fut = st.lista.filter(function (a) { return a.futuro; }).sort(function (a, b) { return a.data === b.data ? a.inicio - b.inicio : (a.data < b.data ? -1 : 1); });
    var pas = st.lista.filter(function (a) { return !a.futuro; });
    $('ctProx').innerHTML = fut.length ? fut.map(itemFuturo).join('') :
      '<li class="ct-vazio"><p>Nenhum horário marcado.</p><a class="cc-bt-s" href="./#s1">Agendar agora</a></li>';
    $('ctAnt').innerHTML = pas.length ? pas.map(itemPassado).join('') : '<li class="ct-vazio"><p>Seus atendimentos aparecem aqui.</p></li>';
  }
  function carregarLista() {
    return C.agendamentos().then(function (r) { st.lista = (r && r.lista) || []; desenharLista(); }, function (e) {
      if (sair401(e)) return;
      $('ctProx').innerHTML = '<li class="ct-vazio"><p>' + esc(msgErro(e)) + '</p></li>';
    });
  }
  $('painelAg').addEventListener('click', function (e) {
    var t = e.target.closest('button'); if (!t) return;
    if (t.hasAttribute('data-cancelar')) { st.cancelando = t.getAttribute('data-cancelar'); desenharLista(); var s = $('painelAg').querySelector('[data-nao]'); if (s) s.focus(); }
    else if (t.hasAttribute('data-nao')) { var id0 = st.cancelando; st.cancelando = null; desenharLista(); var b = $('painelAg').querySelector('[data-cancelar="' + id0 + '"]'); if (b) b.focus(); }
    else if (t.hasAttribute('data-sim')) {
      var id = t.getAttribute('data-sim'); t.disabled = true; t.textContent = 'Cancelando…';
      C.cancelar(id).then(function () { st.cancelando = null; toast('Horário cancelado. Ele já está livre na agenda.'); return carregarLista(); },
        function (er) { if (sair401(er)) return; st.cancelando = null; desenharLista(); toast(msgErro(er), 4200); });
    }
  });

  /* ---------- perfil: dados ---------- */
  function preencherPerfil() {
    $('pNome').value = st.cli.nome || '';
    $('pZap').value = mascara(st.cli.telefone || '');
    $('pEmail').value = st.cli.email || '';
    $('pUser').value = st.cli.email || '';
    $('pSenhaEmail').value = ''; $('pSenhaEmailW').hidden = true;
    var tem = !!st.cli.temSenha;
    $('pSenhaT').textContent = tem ? 'Trocar senha' : 'Criar senha';
    $('pSenhaInfo').hidden = tem; $('pAtualW').hidden = !tem;
    $('pSenhaExcW').hidden = !tem;
  }
  $('pZap').addEventListener('input', function () { this.value = mascara(this.value); });
  $('pEmail').addEventListener('input', function () {
    $('pSenhaEmailW').hidden = !(st.cli.temSenha && this.value.trim().toLowerCase() !== String(st.cli.email || '').toLowerCase());
  });
  $('ctDados').addEventListener('submit', function (e) {
    e.preventDefault(); msg('pDadosMsg', '');
    var nome = $('pNome').value.trim().replace(/\s+/g, ' '), tel = U.soDigitos($('pZap').value), email = $('pEmail').value.trim().toLowerCase();
    if (nome.length < 2) { msg('pDadosMsg', 'Digite seu nome (2 a 60 letras).'); $('pNome').focus(); return; }
    if (tel && !/^[1-9]{2}(9\d{8}|[2-8]\d{7})$/.test(tel)) { msg('pDadosMsg', 'Confira o WhatsApp com DDD.'); $('pZap').focus(); return; }
    if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)) { msg('pDadosMsg', 'Confira o e-mail.'); $('pEmail').focus(); return; }
    var pedeSenha = !$('pSenhaEmailW').hidden;
    if (pedeSenha && !$('pSenhaEmail').value) { msg('pDadosMsg', 'Digite sua senha atual para trocar o e-mail.'); $('pSenhaEmail').focus(); return; }
    var bt = $('pSalvar'); bt.disabled = true; bt.textContent = 'Salvando…';
    C.perfil({ nome: nome, telefone: tel, email: email, senhaAtual: pedeSenha ? $('pSenhaEmail').value : '' }).then(function (c) {
      st.cli = c; desenharCab(); preencherPerfil(); toast('Dados salvos. O próximo agendamento já vem preenchido.');
    }, function (er) { if (!sair401(er)) msg('pDadosMsg', msgErro(er)); }).then(function () { bt.disabled = false; bt.textContent = 'Salvar alterações'; });
  });

  /* ---------- perfil: senha ---------- */
  $('ctSenha').addEventListener('submit', function (e) {
    e.preventDefault(); msg('pSenhaMsg', '');
    var atual = $('pAtual').value, nova = $('pNova').value;
    if (st.cli.temSenha && !atual) { msg('pSenhaMsg', 'Digite sua senha atual.'); $('pAtual').focus(); return; }
    if (!(nova.length >= 8 && nova.length <= 128 && /[A-Za-z]/.test(nova) && /\d/.test(nova))) { msg('pSenhaMsg', MSG['senha-fraca']); $('pNova').focus(); return; }
    var bt = $('pSalvarSenha'); bt.disabled = true;
    C.senha(atual, nova).then(function (c) {
      st.cli = c; $('pAtual').value = ''; $('pNova').value = ''; preencherPerfil();
      toast('Senha salva. Outros aparelhos precisam entrar de novo.');
    }, function (er) { if (!sair401(er)) msg('pSenhaMsg', msgErro(er)); }).then(function () { bt.disabled = false; });
  });

  /* ---------- perfil: foto (reduz no aparelho) ---------- */
  function tamanho(dataUrl) { var b = dataUrl.split(',')[1] || ''; return Math.floor(b.length * 3 / 4); }
  function reduzir(arq) {
    return new Promise(function (ok, falha) {
      if (!arq || !/^image\//.test(arq.type || 'image/')) { var e0 = new Error('foto'); e0.code = 'foto-invalida'; falha(e0); return; }
      if (arq.size > 25 * 1024 * 1024) { var e1 = new Error('foto'); e1.code = 'foto-grande'; falha(e1); return; }
      var url = URL.createObjectURL(arq), img = new Image();
      img.onload = function () {
        var lado = Math.min(img.naturalWidth, img.naturalHeight), sx = (img.naturalWidth - lado) / 2, sy = (img.naturalHeight - lado) / 2;
        var cv = d.createElement('canvas'); cv.width = cv.height = 256;
        var cx = cv.getContext('2d'); cx.imageSmoothingQuality = 'high';
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, 256, 256);                    // PNG transparente vira fundo branco no JPEG
        cx.drawImage(img, sx, sy, lado, lado, 0, 0, 256, 256);
        URL.revokeObjectURL(url);
        var q = [0.86, 0.78, 0.68, 0.56, 0.45], out = '';
        for (var i = 0; i < q.length; i++) {
          out = cv.toDataURL('image/webp', q[i]);
          if (out.indexOf('data:image/webp') !== 0) out = cv.toDataURL('image/jpeg', q[i]);   // Safari antigo não gera WebP
          if (tamanho(out) <= FOTO_MAX) break;
        }
        if (tamanho(out) > FOTO_MAX) { var e2 = new Error('foto'); e2.code = 'foto-grande'; falha(e2); return; }
        ok(out);
      };
      img.onerror = function () { URL.revokeObjectURL(url); var e3 = new Error('foto'); e3.code = 'foto-invalida'; falha(e3); };
      img.src = url;
    });
  }
  $('ctArquivo').addEventListener('change', function () {
    var arq = this.files && this.files[0]; this.value = '';
    if (!arq) return;
    $('ctAvPerfil').classList.add('is-carregando');
    reduzir(arq).then(function (dataUrl) { return C.foto(dataUrl); }).then(function (c) {
      st.cli = c; desenharCab(); toast('Foto atualizada.');
    }, function (er) { if (!sair401(er)) toast(msgErro(er), 4200); }).then(function () { $('ctAvPerfil').classList.remove('is-carregando'); });
  });
  $('ctTirarFoto').addEventListener('click', function () {
    C.foto('').then(function (c) { st.cli = c; desenharCab(); toast('Foto removida.'); }, function (er) { if (!sair401(er)) toast(msgErro(er)); });
  });

  /* ---------- sair / excluir ---------- */
  $('ctSair').addEventListener('click', function () {
    this.disabled = true;
    C.sair().then(function () { w.location.href = './'; });
  });
  function abrirExcluir(abrir) {
    $('ctExcluir').hidden = !abrir; $('ctExcluirAbrir').setAttribute('aria-expanded', String(abrir)); msg('pExcMsg', '');
    if (abrir) { var f = st.cli.temSenha ? $('pSenhaExc') : $('ctExcluirNao'); f.focus(); } else $('ctExcluirAbrir').focus();
  }
  $('ctExcluirAbrir').addEventListener('click', function () { abrirExcluir($('ctExcluir').hidden); });
  $('ctExcluirNao').addEventListener('click', function () { $('pSenhaExc').value = ''; abrirExcluir(false); });
  $('ctExcluir').addEventListener('submit', function (e) {
    e.preventDefault(); msg('pExcMsg', '');
    var senha = $('pSenhaExc').value;
    if (st.cli.temSenha && !senha) { msg('pExcMsg', 'Digite sua senha para confirmar.'); $('pSenhaExc').focus(); return; }
    var bt = $('ctExcluirSim'); bt.disabled = true; bt.textContent = 'Excluindo…';
    C.excluir(senha).then(function () {
      try { localStorage.removeItem('aego_perfil_' + (L.slug || 'demo')); } catch (er) {}
      w.location.href = './';
    }, function (er) { if (sair401(er)) return; bt.disabled = false; bt.textContent = 'Excluir de vez'; msg('pExcMsg', msgErro(er)); });
  });

  /* ---------- início ---------- */
  C.eu().then(function (c) {
    if (!c) { w.location.replace('./?entrar=1'); return; }
    st.cli = c;
    desenharCab(); preencherPerfil();
    mostrarAba(/^#perfil/.test(w.location.hash) ? 'perfil' : 'agendamentos');
    main.removeAttribute('aria-busy');
    carregarLista();
  }, function (e) {
    main.removeAttribute('aria-busy');
    $('ctProx').innerHTML = '<li class="ct-vazio"><p>' + esc(msgErro(e)) + '</p></li>';
  });
})(window, document);
