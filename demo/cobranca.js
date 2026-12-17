/* AEGO Barber · mensalidade por Pix no painel do barbeiro (só lojas reais: loja.config.js com api: true).
   - 5 dias antes do vencimento: um aviso discreto ao abrir o painel ("Pagar com Pix" / "Depois"),
     depois uma barra fina fixa no topo até o pagamento ser confirmado.
   - Loja bloqueada (3 dias depois do vencimento sem confirmação): só a tela de pagamento.
   - Tudo vem de POST /api/painel/cobranca; sem PIX_CHAVE no servidor, nada aparece. */
(function (w, d) {
  'use strict';
  var L = w.LOJA || {};
  if (!L.api || !L.slug || !d.body || !d.body.classList.contains('pg-painel')) return;

  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var ZAP = String(L.suporteZap || '5571983901535').replace(/\D/g, '');
  var estado = null, folha = null, barra = null, timer = null;

  // o CSS mora ao lado deste arquivo (/demo/ ou /b/<slug>/)
  var eu = d.currentScript && d.currentScript.src;
  var css = d.createElement('link'); css.rel = 'stylesheet'; css.href = eu ? eu.replace(/cobranca\.js(\?.*)?$/, 'cobranca.css') : 'cobranca.css'; d.head.appendChild(css);

  function el(tag, cls, txt) { var e = d.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function brl(v) { return 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function mesDe(iso) { return MESES[+iso.slice(5, 7) - 1]; }
  function quando(f, hoje) {
    var dia = +f.vencimento.slice(8, 10), mesmo = f.vencimento.slice(0, 7) === hoje.slice(0, 7);
    if (f.vencimento === hoje) return 'vence hoje';
    var txt = 'dia ' + dia + (mesmo ? '' : ' de ' + mesDe(f.vencimento));
    return (f.vencimento < hoje ? 'venceu ' : 'vence ') + txt;
  }
  function vista(id, v) { try { if (v) sessionStorage.setItem('aego_cob_' + id, '1'); return sessionStorage.getItem('aego_cob_' + id) === '1'; } catch (e) { return !!v; } }

  function pedir() {
    return fetch('/api/painel/cobranca', { method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-Loja': L.slug }, body: '{"args":[]}' })
      .then(function (r) { return r.json(); }).then(function (j) { return j && j.ok ? j.r : null; }, function () { return null; });
  }

  function limpar() {
    if (folha) { folha.remove(); folha = null; }
    if (barra) { barra.remove(); barra = null; }
    d.documentElement.classList.remove('cob-com-barra', 'cob-travado');
  }

  /* ---------- conteúdo do Pix (QR + copia e cola) ---------- */
  function blocoPix(r) {
    var box = el('div', 'cob-pix');
    var img = el('img', 'cob-qr'); img.alt = 'QR Code do Pix'; img.width = 196; img.height = 196;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(r.qrSvg);
    box.appendChild(img);
    box.appendChild(el('p', 'cob-rot', 'Pix copia e cola'));
    var cod = el('div', 'cob-cod', r.pix.copiaECola); cod.setAttribute('aria-label', 'Código Pix');
    box.appendChild(cod);
    var bt = el('button', 'cob-bt cob-pri', 'Copiar código'); bt.type = 'button';
    bt.addEventListener('click', function () {
      copiar(r.pix.copiaECola).then(function () { bt.textContent = 'Código copiado'; }, function () { bt.textContent = 'Selecione e copie o código'; })
        .then(function () { setTimeout(function () { bt.textContent = 'Copiar código'; }, 2200); });
    });
    box.appendChild(bt);
    if (r.pix.nome) box.appendChild(el('p', 'cob-mini', 'Recebedor: ' + r.pix.nome));
    if (r.linkPagamento && /^https:\/\/www\.asaas\.com\//.test(r.linkPagamento)) {
      var cart = el('a', 'cob-bt cob-sec', 'Pagar com cartão ou boleto');
      cart.href = r.linkPagamento; cart.target = '_blank'; cart.rel = 'noopener noreferrer';
      cart.style.display = 'block'; cart.style.textAlign = 'center'; cart.style.textDecoration = 'none'; cart.style.marginTop = '10px';
      box.appendChild(cart);
    }
    var a = el('a', 'cob-link', 'Já pagou? Envie o comprovante');
    a.href = 'https://wa.me/' + ZAP + '?text=' + encodeURIComponent('Olá, AEGO! Paguei a mensalidade da ' + (L.nomeLoja || 'barbearia') + ' (' + brl(r.fatura.valor) + ', ' + r.fatura.txid + ').');
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    box.appendChild(a);
    return box;
  }
  function copiar(t) {
    if (navigator.clipboard && w.isSecureContext) return navigator.clipboard.writeText(t);
    return new Promise(function (ok, falha) {
      var ta = el('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; d.body.appendChild(ta); ta.select();
      try { d.execCommand('copy') ? ok() : falha(); } catch (e) { falha(); } ta.remove();
    });
  }

  /* ---------- folha (aviso principal / pagamento) ---------- */
  function abrirFolha(r, comPix) {
    if (folha) folha.remove();
    var f = r.fatura, travado = !!r.bloqueada;
    folha = el('div', 'cob-fundo' + (travado ? ' cob-tela' : ''));
    folha.setAttribute('role', 'dialog'); folha.setAttribute('aria-modal', 'true'); folha.setAttribute('aria-labelledby', 'cobTit');
    var c = el('div', 'cob-folha');
    c.appendChild(el('p', 'cob-sobre', 'AEGO Barber'));
    var h = el('h2', '', 'Mensalidade de ' + mesDe(f.vencimento)); h.id = 'cobTit'; c.appendChild(h);
    var linha = el('p', 'cob-linha');
    linha.appendChild(el('b', '', brl(r.emAberto && r.emAberto.n > 1 ? r.emAberto.total : f.valor)));
    linha.appendChild(d.createTextNode(' · ' + quando(f, r.hoje)));
    c.appendChild(linha);
    if (r.emAberto && r.emAberto.n > 1) c.appendChild(el('p', 'cob-txt', r.emAberto.n + ' mensalidades em aberto. Pague uma de cada vez; o código abaixo é da mais antiga (' + brl(f.valor) + ').'));
    if (travado) c.appendChild(el('p', 'cob-txt', 'A agenda online fica em pausa até a confirmação do pagamento. Assim que confirmarmos, tudo volta na hora, com seus dados guardados.'));
    if (comPix || travado) c.appendChild(blocoPix(r));
    else {
      var ac = el('div', 'cob-acoes');
      var p = el('button', 'cob-bt cob-pri', 'Pagar com Pix'); p.type = 'button';
      p.addEventListener('click', function () { vista(f.id, true); abrirFolha(r, true); });
      var dp = el('button', 'cob-bt cob-sec', 'Depois'); dp.type = 'button';
      dp.addEventListener('click', function () { vista(f.id, true); fecharFolha(); });
      ac.appendChild(p); ac.appendChild(dp); c.appendChild(ac);
    }
    if (!travado && comPix) {
      var fx = el('button', 'cob-bt cob-sec cob-fechar', 'Fechar'); fx.type = 'button';
      fx.addEventListener('click', fecharFolha); c.appendChild(fx);
    }
    if (travado) {
      var s = el('button', 'cob-link cob-sair', 'Sair'); s.type = 'button';
      s.addEventListener('click', function () { (w.DB && w.DB.sair ? w.DB.sair() : Promise.resolve()).then(function () { location.reload(); }); });
      c.appendChild(s);
    }
    folha.appendChild(c);
    if (!travado) folha.addEventListener('click', function (e) { if (e.target === folha) fecharFolha(); });
    d.body.appendChild(folha);
    d.documentElement.classList.toggle('cob-travado', travado);
    var foco = folha.querySelector('.cob-pri'); if (foco) foco.focus();
  }
  function fecharFolha() { if (folha) { folha.remove(); folha = null; } if (estado) mostrarBarra(estado); }
  d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && folha && estado && !estado.bloqueada) fecharFolha(); });

  /* ---------- barra fina no topo ---------- */
  function mostrarBarra(r) {
    if (barra) barra.remove();
    barra = el('div', 'cob-barra'); barra.setAttribute('role', 'status');
    var t = el('span', 'cob-barra-txt');
    t.appendChild(d.createTextNode('Mensalidade ' + quando(r.fatura, r.hoje) + ' · '));
    t.appendChild(el('b', '', brl(r.fatura.valor)));
    barra.appendChild(t);
    var b = el('button', 'cob-barra-bt', 'Pagar'); b.type = 'button';
    b.addEventListener('click', function () { abrirFolha(r, true); });
    barra.appendChild(b);
    d.body.appendChild(barra);
    d.documentElement.classList.add('cob-com-barra');
  }

  function aplicar(r) {
    estado = r;
    if (!r || !r.ligada || !r.fatura || !r.mostrar) { limpar(); return; }
    if (r.bloqueada) { if (barra) { barra.remove(); barra = null; } d.documentElement.classList.remove('cob-com-barra'); abrirFolha(r, true); return; }
    d.documentElement.classList.remove('cob-travado');
    if (folha && folha.classList.contains('cob-tela')) { folha.remove(); folha = null; }
    if (!vista(r.fatura.id)) { if (!folha) abrirFolha(r, false); }
    else if (!folha) mostrarBarra(r);
  }
  function checar() {
    return pedir().then(function (r) {
      var antes = estado && estado.bloqueada;
      aplicar(r);
      if (antes && r && !r.bloqueada) location.reload();     // pagamento confirmado: o painel volta inteiro
      clearTimeout(timer);
      timer = setTimeout(checar, r && r.bloqueada ? 30000 : 10 * 60000);
    });
  }
  // v54: só pergunta com o barbeiro logado (antes pedia na tela de login e o console mostrava 401)
  var logado = false;
  d.addEventListener('visibilitychange', function () { if (!d.hidden && logado) checar(); });
  if (w.DB && w.DB.aoMudarAuth) w.DB.aoMudarAuth(function (s) { logado = !!(s && s.barbeiro); if (logado) checar(); else { clearTimeout(timer); limpar(); } });
  else checar();
})(window, document);
