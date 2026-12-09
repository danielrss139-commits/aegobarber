/* AEGO Barber · conta do cliente na página de agendamento
   - Botão fixo "Entrar" abre a folha de login: abas Entrar / Criar conta (nome, e-mail, senha; WhatsApp no cadastro),
     "Continuar com o Google" e "Continuar com a Apple" (cada um só aparece se o servidor tiver a chave; na demonstração é simulado).
     Clientes nunca veem opções de barbeiro (o painel é só pelo link da barbearia).
   - Logado: o botão vira "Minha conta" e leva para conta.html (agendamentos e perfil).
   - Cliente logado: nome e WhatsApp já vêm preenchidos no agendamento, que fica ligado à conta.
   - ?entrar=1 abre a folha; ?conta=1 vai para a conta; ?login=erro|cancelado volta do Google/Apple; ?servico=<id> ("Agendar de novo").
   Usa window.DB.cliente (db-demo.js ou db-api.js). Todo texto de fora entra por textContent / JC.esc. */
(function (w, d) {
  'use strict';
  if (!w.JC || !w.DB || !w.JC.loja) return;
  if (d.getElementById('loginForm')) return;                       // painel do barbeiro: nada aqui
  if (!w.DB.cliente || !d.getElementById('fluxo')) return;         // modo Firebase: sem contas de cliente
  var L = w.JC.loja, C = w.DB.cliente, U = w.DB.util, esc = w.JC.esc;
  var q = w.location.search;
  var CHAVE = 'aego_perfil_' + (L.slug || 'demo');
  function lembrar() { try { localStorage.setItem(CHAVE, 'cliente'); } catch (e) {} }
  function jaTeveConta() { try { return localStorage.getItem(CHAVE) === 'cliente'; } catch (e) { return false; } }
  function el(tag, cls, txt) { var e = d.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function param(n) { var m = new RegExp('[?&]' + n + '=([^&#]*)').exec(q); return m ? decodeURIComponent(m[1]) : null; }

  var st = { cli: null, cfg: {}, modo: 'entrar', aberta: false, ultimoFoco: null };

  /* ---------- logos oficiais ---------- */
  var G_LOGO = '<svg class="cc-g-logo" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
    '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>' +
    '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>' +
    '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>' +
    '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  var APPLE_LOGO = '<svg class="cc-apple-logo" viewBox="0 0 17 20" aria-hidden="true" focusable="false"><path fill="#fff" d="M14.06 10.62c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.78-3.32-1.8-1.41-.14-2.76.83-3.47.83-.72 0-1.82-.81-3-.79-1.54.02-2.96.9-3.76 2.28-1.6 2.78-.41 6.9 1.15 9.16.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74 1.38 0 1.78.74 2.99.72 1.24-.02 2.02-1.12 2.77-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.38-.92-2.4-3.69zM11.79 3.88c.63-.77 1.06-1.83.94-2.89-.91.04-2.02.61-2.67 1.37-.58.67-1.1 1.76-.96 2.8 1.02.08 2.06-.52 2.69-1.28z"/></svg>';
  var X_ICO = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg>';
  var OLHO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';

  /* ---------- folha de login ---------- */
  var fundo = el('div', 'cc-tela'); fundo.id = 'ctTela'; fundo.hidden = true;
  var folha = el('div', 'cc-folha'); folha.setAttribute('role', 'dialog'); folha.setAttribute('aria-modal', 'true'); folha.setAttribute('aria-labelledby', 'ctT');
  fundo.appendChild(folha); d.body.appendChild(fundo);
  fundo.addEventListener('click', function (e) { if (e.target === fundo) fechar(); });
  d.addEventListener('keydown', function (e) {
    if (!st.aberta) return;
    if (e.key === 'Escape') { fechar(); return; }
    if (e.key === 'Tab') {                                   // foco preso dentro da folha
      var f = Array.prototype.filter.call(folha.querySelectorAll('button, input, a[href], [tabindex]:not([tabindex="-1"])'), function (x) { return !x.disabled && x.offsetParent !== null; });
      if (!f.length) return;
      if (e.shiftKey && d.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && d.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  function abrir(modo, msg) {
    st.modo = modo === 'criar' ? 'criar' : 'entrar';
    if (!st.aberta) st.ultimoFoco = d.activeElement;
    desenhar();
    st.aberta = true; fundo.hidden = false; d.documentElement.classList.add('cc-aberto');
    if (msg) mostrarMsg(msg);
    setTimeout(function () { var f = folha.querySelector('[data-foco]'); if (f) try { f.focus({ preventScroll: true }); } catch (e) {} }, 40);
  }
  w.AEGO_CONTA = { abrir: abrir };
  function fechar() {
    st.aberta = false; fundo.hidden = true; d.documentElement.classList.remove('cc-aberto');
    if (st.ultimoFoco && st.ultimoFoco.focus) try { st.ultimoFoco.focus({ preventScroll: true }); } catch (e) {}
  }

  var MSG = {
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'email-em-uso': 'Já existe uma conta com esse e-mail. Toque em Entrar.',
    'senha-fraca': 'A senha precisa de 8 caracteres ou mais, com letra e número.',
    'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos e tente de novo.',
    'limite': 'Muitas tentativas. Espere alguns minutos e tente de novo.',
    'loja-nao-encontrada': 'Barbearia não encontrada.',
    'google-token': 'Não foi possível confirmar sua conta Google. Tente de novo.'
  };
  function msgErro(e) {
    if (!e) return 'Não foi possível agora. Tente de novo.';
    if (MSG[e.code]) return MSG[e.code];
    if (e.code === 'invalido') return { nome: 'Digite seu nome (2 a 60 letras).', email: 'Confira o e-mail.', telefone: 'Confira o WhatsApp com DDD.' }[e.message] || 'Confira os dados.';
    if (w.JC.semRede && w.JC.semRede(e)) return 'Sem conexão com a internet. Confira e tente de novo.';
    return 'Não foi possível agora. Tente de novo.';
  }
  function campo(id, rotulo, tipo, extra, olho) {
    return '<label class="cc-campo" for="' + id + '"><span>' + esc(rotulo) + '</span>' +
      '<span class="cc-in-w"><input class="cc-in" id="' + id + '" name="' + id + '" type="' + tipo + '" ' + (extra || '') + '>' +
      (olho ? '<button type="button" class="cc-olho" data-olho="' + id + '" aria-label="Mostrar senha" aria-pressed="false">' + OLHO + '</button>' : '') + '</span></label>';
  }
  function mostraGoogle() { return !!(st.cfg.google || C.demo); }
  function mostraApple() { return !!(st.cfg.apple || C.demo); }

  function desenhar() {
    var criar = st.modo === 'criar';
    var botoesSociais = (mostraGoogle() ? '<div class="cc-gwrap" id="ctGWrap"><button type="button" class="cc-google" id="ctGoogle">' + G_LOGO + '<span>Continuar com o Google</span></button></div>' : '') +
      (mostraApple() ? '<button type="button" class="cc-apple" id="ctApple">' + APPLE_LOGO + '<span>Continuar com a Apple</span></button>' : '');
    folha.innerHTML =
      '<div class="cc-alca" aria-hidden="true"></div>' +
      '<button type="button" class="cc-x" id="ctX" aria-label="Fechar">' + X_ICO + '</button>' +
      '<h2 class="cc-t" id="ctT">' + (criar ? 'Criar sua conta' : 'Entrar na sua conta') + '</h2>' +
      '<p class="cc-sub">' + esc(criar ? 'Seus horários na ' + L.nome + ' num só lugar.' : 'Veja e gerencie seus horários na ' + L.nome + '.') + '</p>' +
      '<div class="cc-abas" role="tablist" aria-label="Entrar ou criar conta">' +
      '<button type="button" role="tab" id="ctAbaE" class="cc-aba' + (!criar ? ' is-on' : '') + '" aria-selected="' + !criar + '" aria-controls="ctForm" data-modo="entrar"' + (!criar ? '' : ' tabindex="-1"') + '>Entrar</button>' +
      '<button type="button" role="tab" id="ctAbaC" class="cc-aba' + (criar ? ' is-on' : '') + '" aria-selected="' + criar + '" aria-controls="ctForm" data-modo="criar"' + (criar ? '' : ' tabindex="-1"') + '>Criar conta</button></div>' +
      '<form class="cc-form" id="ctForm" role="tabpanel" aria-labelledby="' + (criar ? 'ctAbaC' : 'ctAbaE') + '" novalidate>' +
      (criar ? campo('ctNome', 'Nome', 'text', 'autocomplete="name" autocapitalize="words" maxlength="60" data-foco') : '') +
      campo('ctEmail', 'E-mail', 'email', 'autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" maxlength="120"' + (criar ? '' : ' data-foco')) +
      (criar ? campo('ctZap', 'WhatsApp', 'tel', 'autocomplete="tel-national" inputmode="numeric" maxlength="20" placeholder="(00) 9 0000-0000"') : '') +
      campo('ctSenha', 'Senha', 'password', (criar ? 'autocomplete="new-password" placeholder="8+ caracteres, com letra e número"' : 'autocomplete="current-password"') + ' maxlength="128"', true) +
      '<div class="cc-hp" aria-hidden="true"><input id="ctHp" type="text" tabindex="-1" autocomplete="off"></div>' +
      '<p class="cc-msg" id="ctMsg" role="alert" hidden></p>' +
      '<button class="cc-bt" id="ctEnviar" type="submit">' + (criar ? 'Criar conta' : 'Entrar') + '</button>' +
      '</form>' +
      (botoesSociais ? '<div class="cc-ou"><span>ou</span></div><div class="cc-social">' + botoesSociais + '</div>' : '') +
      (criar ? '<p class="cc-fino">Ao criar a conta você concorda com os <a href="/termos.html" target="_blank" rel="noopener">Termos</a> e a <a href="/privacidade.html" target="_blank" rel="noopener">Privacidade</a>.</p>' : '');

    folha.querySelector('#ctX').addEventListener('click', fechar);
    var abas = folha.querySelectorAll('.cc-aba');
    abas.forEach(function (b) {
      b.addEventListener('click', function () { if (b.getAttribute('data-modo') !== st.modo) { st.modo = b.getAttribute('data-modo'); desenhar(); var f = folha.querySelector('.cc-aba.is-on'); if (f) f.focus(); } });
      b.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); st.modo = st.modo === 'criar' ? 'entrar' : 'criar'; desenhar(); folha.querySelector('.cc-aba.is-on').focus(); } });
    });
    folha.querySelectorAll('[data-olho]').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = folha.querySelector('#' + b.getAttribute('data-olho')), ver = i.type === 'password';
        i.type = ver ? 'text' : 'password'; b.setAttribute('aria-pressed', String(ver)); b.setAttribute('aria-label', ver ? 'Esconder senha' : 'Mostrar senha');
      });
    });
    var zap = folha.querySelector('#ctZap');
    if (zap) zap.addEventListener('input', function () { zap.value = mascara(zap.value); });
    var ap = folha.querySelector('#ctApple');
    if (ap) ap.addEventListener('click', function () { entrarSocial(ap, C.apple); });
    var gb = folha.querySelector('#ctGoogle');
    if (gb) { gb.addEventListener('click', function () { entrarSocial(gb, C.google); }); if (st.cfg.googleGis && !C.demo) botaoGis(); }
    folha.querySelector('#ctForm').addEventListener('submit', enviar);
  }
  function entrarSocial(bt, fn) {
    if (!fn || bt.disabled) return;
    bt.disabled = true; bt.setAttribute('aria-busy', 'true');
    fn().then(depoisDeEntrar, function (e) { bt.disabled = false; bt.removeAttribute('aria-busy'); mostrarMsg(msgErro(e)); });
  }
  function enviar(e) {
    e.preventDefault();
    var criar = st.modo === 'criar', bt = folha.querySelector('#ctEnviar'); if (bt.disabled) return;
    var email = folha.querySelector('#ctEmail').value.trim(), senha = folha.querySelector('#ctSenha').value, pr;
    if (criar) {
      var nome = folha.querySelector('#ctNome').value.trim().replace(/\s+/g, ' ');
      if (nome.length < 2) return mostrarMsg('Digite seu nome (2 a 60 letras).', 'ctNome');
      if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)) return mostrarMsg('Confira o e-mail.', 'ctEmail');
      var tel = U.soDigitos(folha.querySelector('#ctZap').value);
      if (tel && !/^[1-9]{2}(9\d{8}|[2-8]\d{7})$/.test(tel)) return mostrarMsg('Confira o WhatsApp com DDD.', 'ctZap');
      if (!(senha.length >= 8 && /[A-Za-z]/.test(senha) && /\d/.test(senha))) return mostrarMsg(MSG['senha-fraca'], 'ctSenha');
      pr = C.cadastrar({ nome: nome, email: email, telefone: tel, senha: senha, hp: folha.querySelector('#ctHp').value });
    } else {
      if (!email) return mostrarMsg('Digite seu e-mail.', 'ctEmail');
      if (!senha) return mostrarMsg('Digite sua senha.', 'ctSenha');
      pr = C.entrar(email, senha);
    }
    bt.disabled = true; bt.textContent = criar ? 'Criando…' : 'Entrando…';
    pr.then(depoisDeEntrar, function (er) { bt.disabled = false; bt.textContent = criar ? 'Criar conta' : 'Entrar'; mostrarMsg(msgErro(er)); });
  }
  function mostrarMsg(t, campoId) {
    var m = folha.querySelector('#ctMsg'); if (!m) return;
    m.textContent = t; m.hidden = false;
    folha.querySelectorAll('.cc-in[aria-invalid]').forEach(function (i) { i.removeAttribute('aria-invalid'); });
    if (campoId) { var i = folha.querySelector('#' + campoId); if (i) { i.setAttribute('aria-invalid', 'true'); i.setAttribute('aria-describedby', 'ctMsg'); i.focus(); } }
  }
  function depoisDeEntrar(cli) {
    st.cli = cli; lembrar(); atualizarPill(); preencher(true);
    try { w.dispatchEvent(new Event('aego:conta')); } catch (e) {}
    w.location.href = 'conta.html';
  }

  /* Google Identity Services (só com GOOGLE_GIS=1 no servidor, depois de liberar accounts.google.com na CSP).
     Se o script não carregar, fica o botão próprio, que entra pelo redirecionamento. */
  function botaoGis() {
    var wrap = folha.querySelector('#ctGWrap'); if (!wrap) return;
    function render() {
      var g = w.google && w.google.accounts && w.google.accounts.id; if (!g || !folha.contains(wrap)) return;
      g.initialize({ client_id: st.cfg.googleClientId, ux_mode: 'popup', context: 'signin', use_fedcm_for_prompt: true,
        callback: function (r) { C.googleCredencial(r.credential).then(depoisDeEntrar, function (e) { mostrarMsg(msgErro(e)); }); } });
      var alvo = el('div', 'cc-gis'); wrap.innerHTML = ''; wrap.appendChild(alvo);
      g.renderButton(alvo, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', logo_alignment: 'left', locale: 'pt-BR', width: Math.min(400, wrap.clientWidth || 320) });
    }
    if (w.google && w.google.accounts) return render();
    if (botaoGis.carregando) return;
    botaoGis.carregando = true;
    var s = d.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = render; s.onerror = function () { st.cfg.googleGis = false; };
    d.head.appendChild(s);
  }

  /* ---------- botão fixo "Entrar" / "Minha conta" ---------- */
  var pill = el('a', 'cc-pill'); pill.id = 'ctPill'; pill.href = 'conta.html';
  d.body.appendChild(pill);
  function atualizarPill() {
    pill.innerHTML = '';
    if (st.cli) {
      var av = el('span', 'cc-pill-av');
      if (st.cli.foto) { var im = el('img'); im.src = st.cli.foto; im.alt = ''; av.appendChild(im); } else av.textContent = w.JC.iniciais ? w.JC.iniciais(st.cli.nome) : '';
      pill.appendChild(av); pill.appendChild(el('span', '', 'Minha conta'));
      pill.setAttribute('aria-label', 'Minha conta: agendamentos e perfil'); pill.setAttribute('href', 'conta.html'); pill.removeAttribute('role');
    } else {
      pill.appendChild(el('span', '', 'Entrar'));
      pill.setAttribute('aria-label', 'Entrar ou criar conta'); pill.setAttribute('href', '#entrar'); pill.setAttribute('role', 'button');
    }
  }
  pill.addEventListener('click', function (e) {
    if (st.cli) return;                                             // segue o link para conta.html
    e.preventDefault(); abrir(jaTeveConta() ? 'entrar' : 'criar');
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
  // tela de sucesso: atalho para "Meus agendamentos"; ao voltar ("Fazer outro"), preenche de novo
  var suc = d.getElementById('sucesso');
  if (suc && w.MutationObserver) new MutationObserver(function () {
    if (!suc.children.length) { setTimeout(function () { C.eu().then(function (c) { st.cli = c; atualizarPill(); preencher(false); }, function () {}); }, 0); return; }
    if (st.cli && !suc.querySelector('#ctVerAg')) {
      var b = el('a', 'cc-bt cc-bt-sec', 'Ver meus agendamentos'); b.href = 'conta.html'; b.id = 'ctVerAg';
      var alvo = suc.querySelector('.suc-acoes'); (alvo || suc).appendChild(b);
    }
  }).observe(suc, { childList: true });

  // "Agendar de novo": marca o mesmo serviço assim que a lista aparecer
  function agendarDeNovo(id) {
    var tent = 0;
    (function tentar() {
      var lista = d.getElementById('servicos'), b = null;
      if (lista) b = Array.prototype.filter.call(lista.querySelectorAll('.row[data-id]'), function (x) { return x.getAttribute('data-id') === id; })[0];
      if (b) {
        if (b.getAttribute('aria-checked') !== 'true') b.click();
        var alvo = d.getElementById('s2') || b;
        setTimeout(function () { w.scrollTo({ top: alvo.getBoundingClientRect().top + w.scrollY - 16, behavior: w.JC.reduz ? 'auto' : 'smooth' }); }, 120);
      } else if (tent++ < 40) setTimeout(tentar, 150);
    })();
  }

  function limparUrl() { try { w.history.replaceState(null, '', w.location.pathname + w.location.hash); } catch (e) {} }

  /* ---------- início ---------- */
  Promise.all([C.eu().catch(function () { return null; }), C.config().catch(function () { return {}; })]).then(function (r) {
    st.cli = r[0]; st.cfg = r[1] || {};
    atualizarPill(); preencher(false);
    var login = param('login'), sv = param('servico');
    if (sv && /^[\w-]{1,60}$/.test(sv)) agendarDeNovo(sv);
    if (param('conta') === '1') { if (st.cli) { w.location.replace('conta.html'); return; } abrir('entrar'); }
    else if (param('entrar') === '1' && !st.cli) abrir(jaTeveConta() ? 'entrar' : 'criar');
    else if (login === 'erro' && !st.cli) abrir('entrar', 'Não foi possível entrar com essa conta. Tente de novo ou use seu e-mail.');
    else if (login === 'cancelado' && !st.cli) abrir('entrar');
    if (login || param('conta') || param('entrar') || sv) limparUrl();
  });
})(window, document);
