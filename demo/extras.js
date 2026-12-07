/* AEGO Barber · extras de todas as páginas (cliente e painel)
   - "Instalar app": Android/Chrome usa o convite do navegador (beforeinstallprompt);
     iPhone (Safari) e outros navegadores abrem um passo a passo.
   - Links de Termos, Privacidade e Ajuda; aviso de privacidade no formulário do cliente (LGPD).
   - Painel: botão de ajuda no WhatsApp da AEGO e aviso "Regularize seu plano" quando a loja está pausada.
   Tudo montado com textContent/escape (nada de HTML vindo de fora). */
(function (w, d) {
  'use strict';
  var L = (w.JC && w.JC.loja) || {};
  var SUPORTE = L.suporteZap || '5571983901535';
  var painel = !!d.getElementById('loginForm');
  var nome = L.nome || 'AEGO Barber';
  function el(tag, cls, txt) { var e = d.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

  var css = [
    '.ax-pill{position:fixed;z-index:60;top:calc(10px + env(safe-area-inset-top));right:10px;display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border-radius:999px;border:1px solid rgba(0,0,0,.12);background:rgba(255,255,255,.86);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);color:#151515;font:600 13px/1 "Hanken Grotesk",system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.08);cursor:pointer}',
    '.ax-pill svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}',
    '.ax-inline{position:static;margin:14px auto 0;display:flex;justify-content:center;text-decoration:none;box-shadow:none}',
    '.ax-aj-bt{display:flex!important;align-items:center;justify-content:center;gap:8px;text-decoration:none}.ax-aj-bt svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round}',
    '.ax-fundo{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.42);display:flex;align-items:flex-end;justify-content:center}',
    '.ax-folha{width:100%;max-width:520px;background:#fff;color:#151515;border-radius:20px 20px 0 0;padding:22px 22px calc(22px + env(safe-area-inset-bottom));font:15px/1.45 "Hanken Grotesk",system-ui,sans-serif;box-shadow:0 -10px 30px rgba(0,0,0,.15)}',
    '.ax-folha h2{font-size:19px;margin:0 0 6px}.ax-folha p{margin:0 0 12px;color:#444}',
    '.ax-folha ol{margin:0 0 16px;padding-left:22px}.ax-folha li{margin:0 0 10px}.ax-folha b{color:#151515}',
    '.ax-bt{display:block;width:100%;text-align:center;padding:14px;border-radius:14px;border:0;background:#151515;color:#fff;font:600 15px/1 "Hanken Grotesk",system-ui,sans-serif;text-decoration:none;cursor:pointer;margin-top:8px}',
    '.ax-bt.sec{background:#e9eeef;color:#151515}',
    '.ax-legal{text-align:center;font:12px/1.6 "Hanken Grotesk",system-ui,sans-serif;color:#777;padding:14px 16px calc(18px + env(safe-area-inset-bottom))}',
    '.ax-legal a{color:#555;text-decoration:underline;margin:0 6px}',
    '.ax-lgpd{font-size:12px;color:#666;margin:6px 2px 0;line-height:1.5}.ax-lgpd a{color:#444}',
    '.hp-campo{position:absolute!important;left:-9999px!important;width:1px;height:1px;overflow:hidden}',
    '.ax-pausa{position:fixed;inset:0;z-index:2147483000;background:#fafaf8;display:flex;align-items:center;justify-content:center;padding:24px}',
    '.ax-plano{margin-top:6px}.ax-plano a{color:inherit;opacity:.7;font-size:12px}',
    '.ax-pausa .ax-folha{border-radius:20px;box-shadow:0 10px 30px rgba(0,0,0,.08)}'
  ].join('');
  var st = el('style'); st.textContent = css; d.head.appendChild(st);

  /* ---------- instalar ---------- */
  var standalone = (w.matchMedia && w.matchMedia('(display-mode: standalone)').matches) || w.navigator.standalone === true;
  var ua = w.navigator.userAgent || '';
  var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in d);
  var safari = ios && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  var convite = null;
  w.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); convite = e; });
  w.addEventListener('appinstalled', function () { if (pill) pill.remove(); });

  function fechar(f) { if (f && f.parentNode) f.parentNode.removeChild(f); }
  function folha(titulo, montar) {
    var fundo = el('div', 'ax-fundo'), f = el('div', 'ax-folha');
    f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true'); f.setAttribute('aria-label', titulo);
    f.appendChild(el('h2', '', titulo));
    montar(f);
    var ok = el('button', 'ax-bt sec', 'Fechar'); ok.type = 'button'; ok.addEventListener('click', function () { fechar(fundo); });
    f.appendChild(ok);
    fundo.addEventListener('click', function (e) { if (e.target === fundo) fechar(fundo); });
    fundo.appendChild(f); d.body.appendChild(fundo);
    ok.focus();
    return fundo;
  }
  function passos(f, lista) { var ol = el('ol'); lista.forEach(function (p) { var li = el('li'); p.forEach(function (x, i) { li.appendChild(i % 2 ? el('b', '', x) : d.createTextNode(x)); }); ol.appendChild(li); }); f.appendChild(ol); }
  function instalar() {
    if (convite) {
      convite.prompt();
      convite.userChoice.then(function (r) { if (r && r.outcome === 'accepted' && pill) pill.remove(); convite = null; }, function () {});
      return;
    }
    folha('Instalar o app', function (f) {
      f.setAttribute('data-sheet', 'instalar');
      if (ios) {
        f.appendChild(el('p', '', safari ? 'No iPhone é rapidinho:' : 'No iPhone, abra este link no Safari e siga:'));
        passos(f, [['Toque em ', 'Compartilhar', ' (o quadrado com a seta para cima, na barra de baixo).'],
          ['Role e toque em ', 'Adicionar à Tela de Início', '.'],
          ['Confirme em ', 'Adicionar', '. Pronto: o ícone aparece na sua tela.']]);
      } else {
        f.appendChild(el('p', '', 'No Android (Chrome):'));
        passos(f, [['Toque nos ', 'três pontinhos ⋮', ' no canto de cima.'],
          ['Toque em ', 'Instalar app', ' ou ', 'Adicionar à tela inicial', '.'],
          ['Confirme. O ícone aparece na sua tela, como um app.']]);
      }
    });
  }
  var pill = null;
  if (!standalone) {
    pill = el('button', 'ax-pill');
    pill.type = 'button'; pill.id = 'axInstalar';
    pill.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>';
    pill.appendChild(d.createTextNode('Instalar app'));
    pill.addEventListener('click', instalar);
    var cab = painel && d.querySelector('#login header');
    if (cab) { pill.classList.add('ax-inline'); cab.appendChild(pill); } else d.body.appendChild(pill);
  }
  // service worker também na página do cliente (o painel já registra o dele)
  if (!painel && 'serviceWorker' in navigator && !L.demo) {
    w.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }

  /* ---------- links legais e aviso LGPD ---------- */
  var legal = el('nav', 'ax-legal'); legal.setAttribute('aria-label', 'Informações');
  [['Termos de Uso', '/termos.html'], ['Privacidade', '/privacidade.html'], ['Ajuda', '/ajuda.html']].forEach(function (x) {
    var a = el('a', '', x[0]); a.href = x[1]; legal.appendChild(a);
  });
  d.body.appendChild(legal);
  var fz = d.getElementById('f-zap');
  if (fz && !painel) {
    var p = el('p', 'ax-lgpd', 'Seu nome e WhatsApp ficam só com a barbearia, para cuidar do seu horário. ');
    var a = el('a', '', 'Política de Privacidade'); a.href = '/privacidade.html'; p.appendChild(a);
    fz.parentNode.insertBefore(p, fz.nextSibling);
  }

  /* ---------- painel: ajuda e plano ---------- */
  function zap(msg) { return 'https://wa.me/' + SUPORTE + '?text=' + encodeURIComponent(msg); }
  function botaoAjuda(id, cls) {
    var aj = el('a', cls);
    aj.id = id; aj.href = zap('Olá, AEGO! Preciso de ajuda com o painel da ' + nome + '.'); aj.target = '_blank'; aj.rel = 'noopener noreferrer';
    aj.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/></svg>';
    aj.appendChild(d.createTextNode('Ajuda no WhatsApp'));
    return aj;
  }
  if (painel) {
    // na tela de login (embaixo do formulário) e em Ajustes, junto do Sair
    var lf = d.getElementById('loginForm');
    if (lf) lf.parentNode.appendChild(botaoAjuda('axAjudaLogin', 'btn btn-ghost btn-block ax-aj-bt'));
    var sairBt = d.getElementById('sair');
    if (sairBt) {
      var pilha = sairBt.parentNode;
      pilha.insertBefore(botaoAjuda('axAjuda', 'btn btn-ghost btn-block ax-aj-bt'), sairBt);
      if (!standalone) { var ib = el('button', 'btn btn-ghost btn-block', 'Instalar app'); ib.type = 'button'; ib.id = 'axInstalarAj'; ib.addEventListener('click', instalar); pilha.insertBefore(ib, sairBt); }
    }
  }
  // "Mudar plano": discreto, só em Ajustes e só para lojas no plano Básico
  var ajFoot = d.getElementById('ajFoot');
  if (painel && L.api && L.plano === 'basico' && ajFoot) {
    var mp = el('p', 'foot-mini ax-plano'), lk = el('a', '', 'Mudar plano');
    lk.id = 'axMudarPlano'; lk.target = '_blank'; lk.rel = 'noopener noreferrer';
    lk.href = zap('Olá, AEGO! Quero mudar o plano da ' + nome + '. Plano atual: Básico (' + ({ semanal: 'semanal', quinzenal: 'quinzenal', mensal: 'mensal', anual: 'anual' }[L.periodo] || 'mensal') + ').');
    mp.appendChild(lk); ajFoot.parentNode.insertBefore(mp, ajFoot.nextSibling);
  }
  var pausaMostrada = false;
  function mostrarPausa() {
    if (!painel || pausaMostrada) return; pausaMostrada = true;
    var c = el('div', 'ax-pausa'), f = el('div', 'ax-folha');
    c.id = 'axPausa'; c.setAttribute('role', 'alertdialog');
    f.appendChild(el('h2', '', 'Regularize seu plano'));
    f.appendChild(el('p', '', 'O painel da ' + nome + ' está pausado e a agenda online não aparece para os clientes. Fale com a AEGO para regularizar e tudo volta na hora — seus dados continuam guardados.'));
    var b = el('a', 'ax-bt', 'Falar com a AEGO no WhatsApp'); b.href = zap('Olá, AEGO! Quero regularizar o plano da ' + nome + '.'); b.target = '_blank'; b.rel = 'noopener noreferrer';
    f.appendChild(b);
    var s = el('button', 'ax-bt sec', 'Sair'); s.type = 'button';
    s.addEventListener('click', function () { (w.DB && w.DB.sair ? w.DB.sair() : Promise.resolve()).then(function () { location.reload(); }); });
    f.appendChild(s);
    c.appendChild(f); d.body.appendChild(c);
  }
  if (L.api && L.situacao === 'pausada') mostrarPausa();
  w.addEventListener('aego:pausada', mostrarPausa);
})(window, document);
