/* AEGO Barber · notificações (Web Push) no navegador — cliente e barbeiro.
   - Só pede permissão quando a pessoa toca em "Ativar notificações" (nunca sozinho).
   - Loja real (LOJA.api + LOJA.vapid): inscreve o aparelho no service worker (sw.js) e manda a inscrição para a API:
       barbeiro -> POST /api/painel/pushInscrever (a loja vem da sessão)
       cliente  -> POST /api/cliente/push (logado: vale para a conta nesta loja; sem conta: só para o horário recém-marcado)
   - Demonstração (sem API/sem chave): depois da permissão mostra uma notificação local de exemplo.
   - iPhone: notificação só funciona com o app na Tela de Início (iOS 16.4+); antes disso a gente explica como instalar.
   API: window.AEGO_PUSH = { disponivel(), estado(), ativar(papel, extra), sincronizar(papel), botao(onde, opts) } */
(function (w, d) {
  'use strict';
  var L = w.LOJA || {};
  var nav = w.navigator || {};
  var ua = nav.userAgent || '';
  var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in d);
  var app = (w.matchMedia && w.matchMedia('(display-mode: standalone)').matches) || nav.standalone === true;
  var real = !!(L.api && L.vapid && L.slug);

  function temPush() { return 'serviceWorker' in nav && 'PushManager' in w && 'Notification' in w; }
  function disponivel() { return ('Notification' in w) || (ios && !app); }
  // 'ativo' | 'negado' | 'instalar' (iPhone fora do app) | 'indisponivel' | 'pendente'
  function estado() {
    if (ios && !app && !temPush()) return 'instalar';
    if (!('Notification' in w)) return 'indisponivel';
    if (Notification.permission === 'denied') return 'negado';
    if (Notification.permission === 'granted') return 'ativo';
    return 'pendente';
  }
  function chave(b64) {
    var s = String(b64).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
    var bin = atob(s), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return a;
  }
  function mesmaChave(sub, k) {
    try {
      var atual = sub.options && sub.options.applicationServerKey; if (!atual) return true;
      var a = new Uint8Array(atual); if (a.length !== k.length) return false;
      for (var i = 0; i < a.length; i++) if (a[i] !== k[i]) return false; return true;
    } catch (e) { return true; }
  }
  function post(caminho, corpo) {
    return fetch(caminho, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Loja': L.slug },
      body: JSON.stringify(corpo) }).then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
      .then(function (j) { if (!j || !j.ok) { var e = new Error((j && j.erro) || 'rede'); e.code = (j && j.erro) || 'rede'; throw e; } return j; });
  }
  function registro() {
    return nav.serviceWorker.register('sw.js').then(function () { return nav.serviceWorker.ready; });
  }
  function inscrever() {
    var k = chave(L.vapid);
    return registro().then(function (reg) {
      return reg.pushManager.getSubscription().then(function (s) {
        if (s && mesmaChave(s, k)) return s;
        return (s ? s.unsubscribe() : Promise.resolve()).then(function () {
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k });
        });
      });
    });
  }
  function enviar(papel, sub, extra) {
    var j = sub.toJSON ? sub.toJSON() : sub;
    if (papel === 'barbeiro') return post('/api/painel/pushInscrever', { args: [j] });
    extra = extra || {};
    return post('/api/cliente/push', { sub: j, agendamentoId: extra.agendamentoId || '', telefone: extra.telefone || '' });
  }
  function exemplo(papel, extra) {
    var titulo = L.nomeLoja || 'AEGO Barber';
    var corpo = papel === 'barbeiro' ? 'Exemplo: Novo horário · Corte · amanhã 15:00'
      : 'Exemplo: Seu horário na ' + titulo + ' é às ' + ((extra && extra.hora) || '15:00');
    var op = { body: corpo, icon: 'icons/icon-192.png?v=44', badge: 'icons/icon-192.png?v=44', tag: 'aego-demo', data: { url: papel === 'barbeiro' ? 'painel.html' : './' } };
    var porSW = function () { if ('serviceWorker' in nav) registro().then(function (r) { return r.showNotification(titulo, op); }).catch(function () {}); };
    if ('serviceWorker' in nav && nav.serviceWorker.controller) nav.serviceWorker.ready.then(function (r) { return r.showNotification(titulo, op); }).catch(porSW);
    else { try { new Notification(titulo, op); } catch (e) { porSW(); } }   // Android só mostra pelo service worker
  }

  // toque em "Ativar notificações": pede permissão e inscreve. Resolve com { ok, motivo?, demo? }
  function ativar(papel, extra) {
    var e0 = estado();
    if (e0 === 'instalar' || e0 === 'indisponivel' || e0 === 'negado') return Promise.resolve({ ok: false, motivo: e0 });
    return Promise.resolve(Notification.requestPermission()).then(function (p) {
      if (p !== 'granted') return { ok: false, motivo: p === 'denied' ? 'negado' : 'pendente' };
      if (!real || !temPush()) { exemplo(papel, extra); return { ok: true, demo: true }; }
      return inscrever().then(function (sub) { return enviar(papel, sub, extra); })
        .then(function () { try { localStorage.setItem('aego_push_' + papel + '_' + L.slug, '1'); } catch (e) {} return { ok: true }; },
          function (e) { return { ok: false, motivo: 'erro', erro: e && (e.code || e.message) }; });
    });
  }
  // permissão já dada: mantém a inscrição em dia em silêncio (sem pedir nada)
  function sincronizar(papel, extra) {
    if (!real || !temPush() || estado() !== 'ativo') return Promise.resolve(false);
    return inscrever().then(function (sub) { return enviar(papel, sub, extra); }).then(function () { return true; }, function () { return false; });
  }

  /* ---------- botão discreto (cliente: tela de sucesso e conta) ---------- */
  var css = '.ax-notif{display:block;margin:12px auto 0;background:none;border:0;color:inherit;opacity:.8;font:500 14px/1.3 "Hanken Grotesk",system-ui,sans-serif;' +
    'text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:8px 10px}.ax-notif[disabled]{opacity:.45;cursor:default;text-decoration:none}' +
    '.ax-notif-st{margin:2px auto 0;max-width:320px;text-align:center;font:12.5px/1.45 "Hanken Grotesk",system-ui,sans-serif;opacity:.7}' +
    '.suc-acoes .ax-notif,.suc-acoes .ax-notif-st{color:#fff}.ct-card .ax-notif-st{text-align:left;margin:8px 0 0;max-width:none}';
  var estilo = false;
  function txtEstado(e, papel) {
    if (e === 'ativo') return papel === 'barbeiro' ? 'Notificações ativadas.' : 'Notificações ativadas. Você recebe um lembrete 30 min antes.';
    if (e === 'negado') return 'Notificações bloqueadas no navegador. Libere nas configurações do site.';
    if (e === 'instalar') return 'No iPhone, instale o app (Compartilhar > Adicionar à Tela de Início) e ative por lá.';
    if (e === 'indisponivel') return 'Este navegador não mostra notificações.';
    return papel === 'barbeiro' ? 'Receba um aviso quando um cliente marcar.' : 'Receba um lembrete 30 min antes do horário.';
  }
  // opts: { papel, extra, classe, rotulo, depoisDe }
  function botao(onde, opts) {
    if (!onde || !disponivel()) return null;
    opts = opts || {};
    var papel = opts.papel || 'cliente';
    if (!estilo) { var s = d.createElement('style'); s.textContent = css; d.head.appendChild(s); estilo = true; }
    var caixa = d.createElement('div'), bt = d.createElement('button'), st = d.createElement('p');
    caixa.className = 'ax-notif-caixa';
    bt.type = 'button'; bt.className = opts.classe || 'ax-notif'; bt.id = opts.id || 'axNotif'; bt.textContent = opts.rotulo || 'Ativar notificações';
    st.className = 'ax-notif-st'; st.setAttribute('role', 'status');
    function pintar(e, aviso) {
      st.textContent = aviso || txtEstado(e, papel);
      bt.hidden = e === 'indisponivel' || e === 'negado' || e === 'instalar' || (e === 'ativo' && !opts.reinscrever);
      bt.disabled = false;
    }
    var e0 = estado();
    pintar(e0);
    if (e0 === 'ativo') {
      // já permitido: só falta ligar este horário/conta (sem perguntar nada)
      bt.hidden = true;
      sincronizar(papel, opts.extra).then(function (ok) { if (!ok && real) { bt.hidden = false; st.textContent = txtEstado('pendente', papel); } });
    }
    bt.addEventListener('click', function () {
      bt.disabled = true;
      ativar(papel, opts.extra).then(function (r) {
        if (r.ok) pintar('ativo', r.demo ? 'Notificações ativadas (exemplo da demonstração).' : null);
        else if (r.motivo === 'erro') pintar('pendente', 'Não deu para ativar agora. Tente de novo em instantes.');
        else pintar(r.motivo);
      });
    });
    caixa.appendChild(bt); caixa.appendChild(st);
    if (opts.depoisDe && opts.depoisDe.parentNode) opts.depoisDe.parentNode.insertBefore(caixa, opts.depoisDe.nextSibling);
    else onde.appendChild(caixa);
    return caixa;
  }

  // página da conta: cartão "Notificações" (só aparece se o navegador suporta)
  var card = d.getElementById('ctNotifCard');
  if (card) {
    if (!disponivel()) card.hidden = true;
    else { card.hidden = false; botao(card, { papel: 'cliente', classe: 'cc-bt cc-bt-sec', id: 'ctNotifBt' }); }
  }

  w.AEGO_PUSH = { disponivel: disponivel, estado: estado, ativar: ativar, sincronizar: sincronizar, botao: botao, real: real, txtEstado: txtEstado };
})(window, document);
