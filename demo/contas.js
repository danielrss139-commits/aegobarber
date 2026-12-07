/* AEGO Barber · perfil (cliente/barbeiro) e conta do cliente
   - App instalado (display-mode: standalone) ou toque em "Entrar": tela curta "Sou cliente" / "Sou barbeiro".
     A escolha fica no localStorage (aego_perfil_<loja>) e não se repete; "Trocar perfil" volta à escolha.
   - "Sou cliente": Criar conta / Entrar (nome, e-mail, senha) e "Continuar com Apple" (só se o servidor tiver as chaves da Apple;
     na demonstração é simulado).
   - "Minha conta": próximos e anteriores, Cancelar (até 2h antes; libera o horário na agenda do barbeiro) e Sair.
   - Cliente logado: nome e WhatsApp já vêm preenchidos no agendamento, que fica ligado à conta.
   Usa window.DB.cliente (db-demo.js ou db-api.js). Todo texto de fora entra por textContent / JC.esc. */
(function (w, d) {
  'use strict';
  if (!w.JC || !w.DB || !w.JC.loja) return;
  var L = w.JC.loja, DB = w.DB, U = DB.util, esc = w.JC.esc;
  var CHAVE = 'aego_perfil_' + (L.slug || 'demo');
  var painel = !!d.getElementById('loginForm');
  var q = w.location.search;
  var standalone = (w.matchMedia && w.matchMedia('(display-mode: standalone)').matches) || w.navigator.standalone === true || /[?&]app=1(?:&|$)/.test(q);
  function perfil() { try { return localStorage.getItem(CHAVE) || ''; } catch (e) { return ''; } }
  function guardarPerfil(p) { try { if (p) localStorage.setItem(CHAVE, p); else localStorage.removeItem(CHAVE); } catch (e) {} }
  function el(tag, cls, txt) { var e = d.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

  /* ---------- painel: link discreto para trocar de perfil ---------- */
  if (painel) {
    var lf = d.getElementById('loginForm');
    if (lf) {
      var p = el('p', 'cc-troca-painel'), a = el('a', '', 'Sou cliente · trocar perfil');
      a.href = 'index.html?perfil=1'; a.id = 'ctTrocaPainel';
      a.addEventListener('click', function () { guardarPerfil(''); });
      p.appendChild(a); lf.parentNode.appendChild(p);
    }
    return;
  }
  if (!DB.cliente || !d.getElementById('fluxo')) return;   // modo Firebase: sem contas de cliente
  var C = DB.cliente;

  // app instalado e já escolheu barbeiro: abre direto o painel
  if (standalone && perfil() === 'barbeiro' && !/[?&]perfil=1/.test(q)) { w.location.replace('painel.html'); return; }

  var st = { cli: null, apple: false, aberta: null, cancelando: null };

  /* ---------- tela (sobreposição) ---------- */
  var tela = el('div', 'cc-tela'); tela.id = 'ctTela'; tela.hidden = true;
  tela.setAttribute('role', 'dialog'); tela.setAttribute('aria-modal', 'true'); tela.setAttribute('aria-labelledby', 'ctT');
  var card = el('div', 'cc-card'); tela.appendChild(card);
  d.body.appendChild(tela);
  tela.addEventListener('click', function (e) { if (e.target === tela && st.aberta !== 'escolha-app') fechar(); });
  d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !tela.hidden && st.aberta !== 'escolha-app') fechar(); });
  function abrir(nome) {
    st.aberta = nome; tela.hidden = false; d.documentElement.classList.add('cc-aberto');
    card.scrollTop = 0; tela.scrollTop = 0;
    var f = card.querySelector('[data-foco]') || card.querySelector('button, input, a');
    if (f) setTimeout(function () { try { f.focus({ preventScroll: true }); } catch (e) {} }, 30);
  }
  function fechar() { tela.hidden = true; st.aberta = null; d.documentElement.classList.remove('cc-aberto'); }
  function topo(titulo, sub) {
    return '<div class="cc-marca">' + (w.JC.marca ? w.JC.marca('marca-md') : '') + '</div>' +
      '<h2 class="cc-t" id="ctT">' + esc(titulo) + '</h2>' + (sub ? '<p class="cc-sub">' + esc(sub) + '</p>' : '');
  }

  /* 1) Sou cliente / Sou barbeiro */
  function telaEscolha(doApp) {
    card.innerHTML = topo('Como você quer entrar?', L.nome) +
      '<div class="cc-opcoes">' +
      '<button type="button" class="cc-op" id="ctCliente" data-foco><span class="cc-op-t">Sou cliente</span><span class="cc-op-s">Agendar e ver meus horários</span></button>' +
      '<button type="button" class="cc-op" id="ctBarbeiro"><span class="cc-op-t">Sou barbeiro</span><span class="cc-op-s">Abrir o painel da barbearia</span></button>' +
      '</div>' + (doApp ? '' : '<button type="button" class="cc-link" id="ctFechar">Agora não</button>');
    card.querySelector('#ctCliente').addEventListener('click', function () {
      guardarPerfil('cliente');
      if (st.cli) telaConta(); else telaAuth('criar');
    });
    card.querySelector('#ctBarbeiro').addEventListener('click', function () { guardarPerfil('barbeiro'); w.location.href = 'painel.html'; });
    var f = card.querySelector('#ctFechar'); if (f) f.addEventListener('click', fechar);
    abrir(doApp ? 'escolha-app' : 'escolha');
  }

  /* 2) Criar conta / Entrar */
  var MSG = {
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'email-em-uso': 'Já existe uma conta com esse e-mail. Toque em Entrar.',
    'senha-fraca': 'A senha precisa de 8 caracteres ou mais, com letra e número.',
    'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos e tente de novo.',
    'loja-nao-encontrada': 'Barbearia não encontrada.'
  };
  function msgErro(e) {
    if (!e) return 'Não foi possível agora. Tente de novo.';
    if (MSG[e.code]) return MSG[e.code];
    if (e.code === 'invalido') return { nome: 'Digite seu nome (2 a 60 letras).', email: 'Confira o e-mail.', telefone: 'Confira o WhatsApp com DDD.' }[e.message] || 'Confira os dados.';
    if (e.code === 'prazo') return 'Cancelamento só até 2h antes. Fale com a barbearia.';
    if (w.JC.semRede && w.JC.semRede(e)) return 'Sem conexão com a internet. Confira e tente de novo.';
    return 'Não foi possível agora. Tente de novo.';
  }
  function campo(id, rotulo, tipo, extra) {
    return '<label class="cc-campo"><span>' + esc(rotulo) + '</span><input class="cc-in" id="' + id + '" type="' + tipo + '" ' + (extra || '') + '></label>';
  }
  function telaAuth(modo) {
    var criar = modo === 'criar';
    var mostraApple = st.apple || C.demo;
    card.innerHTML = topo(criar ? 'Criar conta' : 'Entrar', criar ? 'Seus horários num só lugar.' : 'Bom te ver de novo.') +
      '<div class="cc-abas" role="tablist">' +
      '<button type="button" role="tab" class="cc-aba' + (criar ? ' is-on' : '') + '" aria-selected="' + criar + '" data-modo="criar">Criar conta</button>' +
      '<button type="button" role="tab" class="cc-aba' + (!criar ? ' is-on' : '') + '" aria-selected="' + !criar + '" data-modo="entrar">Entrar</button></div>' +
      '<form class="cc-form" id="ctForm" novalidate>' +
      (criar ? campo('ctNome', 'Nome', 'text', 'autocomplete="name" autocapitalize="words" maxlength="60" data-foco') : '') +
      campo('ctEmail', 'E-mail', 'email', 'autocomplete="email" inputmode="email" maxlength="120"' + (criar ? '' : ' data-foco')) +
      (criar ? campo('ctZap', 'WhatsApp (opcional)', 'tel', 'autocomplete="tel-national" inputmode="numeric" maxlength="20" placeholder="(00) 9 0000-0000"') : '') +
      campo('ctSenha', 'Senha', 'password', (criar ? 'autocomplete="new-password" placeholder="8+ caracteres, com letra e número"' : 'autocomplete="current-password"') + ' maxlength="128"') +
      '<div class="cc-hp" aria-hidden="true"><input id="ctHp" type="text" tabindex="-1" autocomplete="off"></div>' +
      '<p class="cc-msg" id="ctMsg" role="alert" hidden></p>' +
      '<button class="cc-bt" id="ctEnviar" type="submit">' + (criar ? 'Criar conta' : 'Entrar') + '</button>' +
      '</form>' +
      (mostraApple ? '<div class="cc-ou"><span>ou</span></div>' +
        '<button type="button" class="cc-apple" id="ctApple"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.37 12.6c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.78-3.32-1.8-1.41-.14-2.76.83-3.47.83-.72 0-1.82-.81-3-.79-1.54.02-2.96.9-3.76 2.28-1.6 2.78-.41 6.9 1.15 9.16.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74 1.38 0 1.78.74 2.99.72 1.24-.02 2.02-1.12 2.77-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.38-.92-2.4-3.69zM14.1 5.86c.63-.77 1.06-1.83.94-2.89-.91.04-2.02.61-2.67 1.37-.58.67-1.1 1.76-.96 2.8 1.02.08 2.06-.52 2.69-1.28z"/></svg>Continuar com Apple</button>' : '') +
      '<div class="cc-pe"><button type="button" class="cc-link" id="ctVoltar">Voltar</button><button type="button" class="cc-link" id="ctTroca">Trocar perfil</button></div>';
    card.querySelectorAll('.cc-aba').forEach(function (b) { b.addEventListener('click', function () { telaAuth(b.getAttribute('data-modo')); }); });
    card.querySelector('#ctVoltar').addEventListener('click', fechar);
    card.querySelector('#ctTroca').addEventListener('click', trocarPerfil);
    var ap = card.querySelector('#ctApple');
    if (ap) ap.addEventListener('click', function () {
      ap.disabled = true;
      C.apple().then(depoisDeEntrar, function (e) { ap.disabled = false; mostrarMsg(msgErro(e)); });
    });
    var zap = card.querySelector('#ctZap');
    if (zap) zap.addEventListener('input', function () { zap.value = mascara(zap.value); });
    card.querySelector('#ctForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var bt = card.querySelector('#ctEnviar'); if (bt.disabled) return;
      var email = card.querySelector('#ctEmail').value.trim(), senha = card.querySelector('#ctSenha').value;
      var pr;
      if (criar) {
        var nome = card.querySelector('#ctNome').value.trim().replace(/\s+/g, ' ');
        if (nome.length < 2) return mostrarMsg('Digite seu nome (2 a 60 letras).');
        if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)) return mostrarMsg('Confira o e-mail.');
        var tel = U.soDigitos(zap.value);
        if (tel && !/^[1-9]{2}(9\d{8}|[2-8]\d{7})$/.test(tel)) return mostrarMsg('Confira o WhatsApp com DDD.');
        if (!(senha.length >= 8 && /[A-Za-z]/.test(senha) && /\d/.test(senha))) return mostrarMsg(MSG['senha-fraca']);
        pr = C.cadastrar({ nome: nome, email: email, telefone: tel, senha: senha, hp: card.querySelector('#ctHp').value });
      } else {
        if (!email || !senha) return mostrarMsg('Digite e-mail e senha.');
        pr = C.entrar(email, senha);
      }
      bt.disabled = true; bt.textContent = criar ? 'Criando…' : 'Entrando…';
      pr.then(depoisDeEntrar, function (er) { bt.disabled = false; bt.textContent = criar ? 'Criar conta' : 'Entrar'; mostrarMsg(msgErro(er)); });
    });
    abrir('auth');
  }
  function mostrarMsg(t) { var m = card.querySelector('#ctMsg'); if (!m) return; m.textContent = t; m.hidden = false; }
  function depoisDeEntrar(cli) { st.cli = cli; guardarPerfil('cliente'); atualizarPill(); preencher(true); telaConta(); }
  function trocarPerfil() { guardarPerfil(''); telaEscolha(false); }

  /* 3) Minha conta / Meus agendamentos */
  var ROTULO = { atendido: 'Atendido', cancelado: 'Cancelado', faltou: 'Não compareceu', marcado: 'Concluído' };
  function quando(a) {
    var dt = U.parseISO(a.data);
    return U.DIAS3[dt.getDay()] + ', ' + dt.getDate() + ' ' + U.MESES3[dt.getMonth()] + ' · ' + U.hhmm(a.inicio);
  }
  function item(a) {
    var acao = '';
    if (a.futuro) {
      acao = a.podeCancelar
        ? (st.cancelando === a.id
          ? '<div class="cc-conf"><span>Cancelar este horário?</span><button type="button" class="cc-bt-s cc-perigo" data-sim="' + esc(a.id) + '">Sim, cancelar</button><button type="button" class="cc-bt-s" data-nao="1">Não</button></div>'
          : '<button type="button" class="cc-bt-s" data-cancelar="' + esc(a.id) + '">Cancelar</button>')
        : '<span class="cc-nota">Cancelamento só até 2h antes</span>';
    } else acao = '<span class="cc-tag cc-tag-' + esc(a.status) + '">' + esc(ROTULO[a.status] || a.status) + '</span>';
    return '<li class="cc-ag' + (a.futuro ? ' is-fut' : '') + '" data-id="' + esc(a.id) + '"><div class="cc-ag-i"><span class="cc-ag-q">' + esc(quando(a)) + '</span>' +
      '<span class="cc-ag-s">' + esc(a.servicoNome || '') + (a.barbeiroNome ? ' · ' + esc(a.barbeiroNome) : '') + ' · ' + esc(U.brlCurto(a.preco)) + '</span></div>' +
      '<div class="cc-ag-a">' + acao + '</div></li>';
  }
  function telaConta() {
    if (!st.cli) { telaAuth('entrar'); return; }
    var primeiro = String(st.cli.nome || '').split(' ')[0];
    card.innerHTML = topo('Olá, ' + primeiro, st.cli.email || '') +
      '<button type="button" class="cc-bt" id="ctAgendar" data-foco>Agendar horário</button>' +
      '<h3 class="cc-h">Próximos</h3><ul class="cc-lista" id="ctProx"><li class="cc-vazio">Carregando…</li></ul>' +
      '<h3 class="cc-h">Anteriores</h3><ul class="cc-lista" id="ctAnt"></ul>' +
      '<p class="cc-regra">Você pode cancelar até 2h antes do horário.</p>' +
      '<div class="cc-pe"><button type="button" class="cc-link" id="ctSair">Sair da conta</button><button type="button" class="cc-link" id="ctTroca">Trocar perfil</button></div>';
    card.querySelector('#ctAgendar').addEventListener('click', function () {
      fechar();
      var s1 = d.getElementById('s1');
      if (d.getElementById('sucesso') && !d.getElementById('sucesso').classList.contains('hidden')) { var o = d.getElementById('outro'); if (o) o.click(); }
      else if (s1) w.scrollTo({ top: s1.getBoundingClientRect().top + w.scrollY - 16, behavior: 'smooth' });
    });
    card.querySelector('#ctSair').addEventListener('click', function () {
      C.sair().then(function () { st.cli = null; atualizarPill(); limparCampos(); fechar(); toast('Você saiu da conta.'); });
    });
    card.querySelector('#ctTroca').addEventListener('click', trocarPerfil);
    card.addEventListener('click', cliqueLista);
    abrir('conta');
    carregarLista();
  }
  var listaAtual = [];
  function carregarLista() {
    return C.agendamentos().then(function (r) { listaAtual = r.lista || []; desenharLista(); }, function (e) {
      if (e && e.code === 'permission-denied') { st.cli = null; atualizarPill(); telaAuth('entrar'); return; }
      var p = card.querySelector('#ctProx'); if (p) p.innerHTML = '<li class="cc-vazio">' + esc(msgErro(e)) + '</li>';
    });
  }
  function desenharLista() {
    var px = card.querySelector('#ctProx'), an = card.querySelector('#ctAnt'); if (!px) return;
    var fut = listaAtual.filter(function (a) { return a.futuro; }).sort(function (a, b) { return a.data === b.data ? a.inicio - b.inicio : (a.data < b.data ? -1 : 1); });
    var pas = listaAtual.filter(function (a) { return !a.futuro; });
    px.innerHTML = fut.length ? fut.map(item).join('') : '<li class="cc-vazio">Nenhum horário marcado.</li>';
    an.innerHTML = pas.length ? pas.map(item).join('') : '<li class="cc-vazio">Nada por aqui ainda.</li>';
  }
  function cliqueLista(e) {
    var t = e.target.closest('button'); if (!t || st.aberta !== 'conta') return;
    if (t.hasAttribute('data-cancelar')) { st.cancelando = t.getAttribute('data-cancelar'); desenharLista(); }
    else if (t.hasAttribute('data-nao')) { st.cancelando = null; desenharLista(); }
    else if (t.hasAttribute('data-sim')) {
      var id = t.getAttribute('data-sim'); t.disabled = true; t.textContent = 'Cancelando…';
      C.cancelar(id).then(function () { st.cancelando = null; toast('Horário cancelado. Ele já está livre na agenda.'); return carregarLista(); },
        function (er) { st.cancelando = null; desenharLista(); toast(msgErro(er), 4200); });
    }
  }

  /* ---------- botão fixo "Entrar" / "Minha conta" ---------- */
  var pill = el('button', 'cc-pill'); pill.type = 'button'; pill.id = 'ctPill';
  d.body.appendChild(pill);
  function atualizarPill() {
    pill.textContent = st.cli ? 'Minha conta' : 'Entrar';
    pill.setAttribute('aria-label', st.cli ? 'Minha conta e meus agendamentos' : 'Entrar');
  }
  pill.addEventListener('click', function () {
    if (st.cli) telaConta();
    else if (perfil() === 'cliente') telaAuth('entrar');
    else telaEscolha(false);
  });
  atualizarPill();

  /* ---------- agendamento: nome e WhatsApp da conta ---------- */
  function mascara(v) {
    var x = U.soDigitos(v); if (x.length > 11 && x.indexOf('55') === 0) x = x.slice(2); x = x.slice(0, 11);
    if (!x.length) return '';
    if (x.length === 10 && x.charAt(2) !== '9') return '(' + x.slice(0, 2) + ') ' + x.slice(2, 6) + '-' + x.slice(6);
    var o = '(' + x.slice(0, 2); if (x.length >= 2) o += ') '; if (x.length > 2) o += x.slice(2, 3); if (x.length > 3) o += ' ' + x.slice(3, 7); if (x.length > 7) o += '-' + x.slice(7, 11);
    return o;
  }
  function setCampo(id, v, forcar) {
    var i = d.getElementById(id); if (!i || !v || (i.value && !forcar)) return;
    i.value = v; i.dispatchEvent(new Event('input', { bubbles: true }));   // agendar.js aplica a máscara e atualiza a barra
  }
  function preencher(forcar) {
    if (!st.cli) return;
    setCampo('nome', st.cli.nome, forcar);
    if (st.cli.telefone) setCampo('zap', st.cli.telefone, forcar);
  }
  function limparCampos() {
    ['nome', 'zap'].forEach(function (id) { var i = d.getElementById(id); if (i) { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); } });
  }
  // tela de sucesso: atalho para "Meus agendamentos"; ao voltar ("Fazer outro"), preenche de novo
  var suc = d.getElementById('sucesso');
  if (suc && w.MutationObserver) new MutationObserver(function () {
    if (!suc.children.length) { setTimeout(function () { C.eu().then(function (c) { st.cli = c; atualizarPill(); preencher(false); }, function () {}); }, 0); return; }
    if (st.cli && !suc.querySelector('#ctVerAg')) {
      var b = el('button', 'cc-bt cc-bt-sec', 'Ver meus agendamentos'); b.type = 'button'; b.id = 'ctVerAg';
      b.addEventListener('click', telaConta);
      var alvo = suc.querySelector('.suc-acoes'); (alvo || suc).appendChild(b);
    }
  }).observe(suc, { childList: true });

  function toast(t, ms) {
    var x = d.getElementById('toast');
    if (!x) return;
    x.textContent = t; x.classList.add('is-on'); clearTimeout(toast._t);
    toast._t = setTimeout(function () { x.classList.remove('is-on'); }, ms || 2800);
  }

  /* ---------- início ---------- */
  Promise.all([C.eu().catch(function () { return null; }), C.config().catch(function () { return { apple: false }; })]).then(function (r) {
    st.cli = r[0]; st.apple = !!(r[1] && r[1].apple);
    atualizarPill(); preencher(false);
    if (/[?&]conta=1/.test(q)) { if (st.cli) telaConta(); else telaAuth('entrar'); }
    else if (/[?&]perfil=1/.test(q) || (standalone && !perfil())) telaEscolha(standalone);
  });
})(window, document);
