/* AEGO Barber · quiz de cadastro da barbearia (/cadastro/)
   Uma pergunta por tela, anel de progresso no topo (vidro escuro). Preços vêm de /precos.js (tabela única).
   Ao enviar, a loja nasce "em análise" no servidor; o dono aprova no /dono/. */
(function () {
  'use strict';
  var T = window.AEGO_PRECOS;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function brl(v) { return 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function slugDe(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 40); }
  function soDig(s) { return String(s || '').replace(/\D/g, ''); }
  var ORIGEM = location.origin;
  var inicio = Date.now();

  var q = new URLSearchParams(location.search);
  var estado = {
    plano: T.planos[q.get('plano')] ? q.get('plano') : '',
    periodo: T.periodos[q.get('periodo')] ? q.get('periodo') : 'mensal',
    numB: 1, logo: '', slugManual: false, slugLivre: null
  };
  var passos = [].slice.call(document.querySelectorAll('.passo'));
  var atual = 0;

  /* ---------- 1. plano (mesma vitrine da página /planos: vidro, selo, preço grande) ---------- */
  var calmo = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var boxPer = $('periodos'), boxPl = $('planos');
  T.ordem.forEach(function (k) {
    var b = el('button', '', T.periodos[k].nome); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.per = k;
    if (T.periodos[k].destaque) b.appendChild(el('span', 'eco', T.periodos[k].destaque));
    b.addEventListener('click', function () { estado.periodo = k; renderPlanos(); });
    boxPer.appendChild(b);
  });
  var SVG = 'http://www.w3.org/2000/svg';
  var ICONE = { basico: 'M2.5 8.6V3.2c0-.4.3-.7.7-.7h5.4l5 5-6.1 6.1-5-5z', proprio: 'M8 1.8l1.8 3.9 4.2.5-3.1 2.9.8 4.2L8 11.2l-3.7 2.1.8-4.2L2 6.2l4.2-.5z' };
  var INFO = {
    basico: { selo: 'Mais em conta', tag: 'Ideal para quem está começando', desc: 'Agenda online e painel. Você mesmo cadastra tudo.',
      itens: ['Página de agendamento da sua barbearia (link para mandar aos clientes)', 'Clientes marcam 24h pelo celular, sem criar conta',
        'Painel do barbeiro: agenda do dia, atendimentos e caixa', 'Seus serviços, preços, horários e barbeiros',
        'Venda de produtos (pomadas etc.) com controle de estoque', 'Instala como app no celular', 'Suporte pelo WhatsApp'] },
    proprio: { selo: 'Recomendado', tag: 'Mais completo: a AEGO monta para você', desc: 'Tudo do Básico, e a AEGO monta com a cara da sua barbearia.',
      itens: ['Tudo do plano Básico', 'Montagem feita pela AEGO com a cara da sua barbearia: logo, cores, fotos e textos',
        'Cadastro inicial de serviços, preços, horários, barbeiros e produtos feito por nós',
        'Ajuda para colocar o link no Instagram e no WhatsApp da barbearia', 'Suporte prioritário pelo WhatsApp'] }
  };
  function num(v) { return Number(v).toFixed(2).replace('.', ','); }
  function animarPreco(alvo, de, para) {
    if (calmo || de === para || !isFinite(de)) { alvo.textContent = num(para); return; }
    alvo.classList.remove('troca'); void alvo.offsetWidth; alvo.classList.add('troca');
    var t0 = performance.now(), dur = 420;
    (function passo(t) {
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      alvo.textContent = num(k < 1 ? de + (para - de) * e : para);
      if (k < 1) requestAnimationFrame(passo);
    })(t0);
  }
  var cartao = {};
  Object.keys(T.planos).forEach(function (id, n) {
    var pl = T.planos[id], I = INFO[id] || { itens: [] };
    // o cartão inteiro é o botão de escolha; "Escolher plano" é só a pílula visual dentro dele
    var b = el('button', 'plano-op cartao-pl' + (id === 'proprio' ? ' forte' : '')); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.plano = id;
    b.style.setProperty('--k', String(id === 'proprio' ? 0 : n + 1));
    var topo = el('span', 'topo-c'); topo.appendChild(el('b', 'nome', pl.nome));
    if (I.selo) {
      var s = el('span', 'selo-pl'), ic = document.createElementNS(SVG, 'svg'), pa = document.createElementNS(SVG, 'path');
      ic.setAttribute('viewBox', '0 0 16 16'); ic.setAttribute('aria-hidden', 'true'); pa.setAttribute('d', ICONE[id]);
      if (id === 'proprio') pa.setAttribute('fill', 'currentColor'); else { pa.setAttribute('fill', 'none'); pa.setAttribute('stroke', 'currentColor'); pa.setAttribute('stroke-width', '1.4'); pa.setAttribute('stroke-linejoin', 'round'); }
      ic.appendChild(pa); s.appendChild(ic); s.appendChild(document.createTextNode(I.selo)); topo.appendChild(s);
    }
    b.appendChild(topo);
    var v = el('span', 'preco-pl v'); v.appendChild(el('span', 'rs', 'R$'));
    var nv = el('span', 'num'); v.appendChild(nv); var suf = el('span', 'suf'); v.appendChild(suf); b.appendChild(v);
    if (pl.entrada) b.appendChild(el('span', 'entrada-pl d', '+ ' + brl(pl.entrada).replace(/,00$/, '') + ' de entrada (uma vez)'));
    var ex = el('span', 'extra-pl'); b.appendChild(ex);
    b.appendChild(el('span', 'desc-pl d', I.desc || ''));
    b.appendChild(el('span', 'linha-pl'));
    var ul = el('span', 'lista-pl'); I.itens.forEach(function (t) { ul.appendChild(el('span', 'li', t)); }); b.appendChild(ul);
    var pil = el('span', 'pilula'); b.appendChild(pil);
    if (I.tag) b.appendChild(el('span', 'tag-pl', I.tag));
    b.addEventListener('click', function () {
      estado.plano = id; renderPlanos(); erro('');
      if (boxPl.scrollWidth > boxPl.clientWidth + 4) boxPl.scrollTo({ left: inicioPl(b), behavior: calmo ? 'auto' : 'smooth' });
    });
    boxPl.appendChild(b);
    cartao[id] = { b: b, num: nv, suf: suf, ex: ex, pil: pil, ultimo: NaN };
  });
  function textoPreco(id, per) {
    var pl = T.planos[id], P = T.periodos[per];
    return brl(pl.valores[per]) + P.sufixo + (pl.entrada ? ' + ' + brl(pl.entrada) + ' de entrada' : '');
  }
  function renderPlanos() {
    boxPer.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.per === estado.periodo)); });
    boxPer.style.setProperty('--i', String(T.ordem.indexOf(estado.periodo)));
    var P = T.periodos[estado.periodo];
    Object.keys(cartao).forEach(function (id) {
      var c = cartao[id], val = T.planos[id].valores[estado.periodo], sel = id === estado.plano;
      c.b.setAttribute('aria-checked', String(sel));
      animarPreco(c.num, c.ultimo, val); c.ultimo = val; c.suf.textContent = P.sufixo;
      c.ex.textContent = '';
      if (P.selo) c.ex.appendChild(el('span', 'gratis', P.selo));
      if (estado.periodo !== 'mensal') c.ex.appendChild(el('span', 'equiv', '≈ ' + brl(val * P.porMes) + ' por mês'));
      c.pil.textContent = sel ? '✓ Plano escolhido' : 'Escolher plano';
    });
  }
  renderPlanos();
  /* no celular os cartões deslizam de lado: começa no plano já escolhido ou no plano em destaque */
  function centrarPlano() {
    var alvo = cartao[estado.plano || 'proprio']; if (!alvo || boxPl.scrollWidth <= boxPl.clientWidth + 4) return;
    boxPl.scrollLeft = inicioPl(alvo.b);
  }
  /* posição de rolagem que alinha o cartão à esquerda (respeita o scroll-padding do carrossel) */
  function inicioPl(c) { return Math.max(0, c.offsetLeft - (parseFloat(getComputedStyle(boxPl).scrollPaddingLeft) || 0)); }

  /* ---------- 2. nome e link ---------- */
  var slugT = null, slugSeq = 0;
  $('nome').addEventListener('input', function () { if (!estado.slugManual) { $('slug').value = slugDe(this.value).replace(/-+$/, ''); checarSlug(); } });
  $('slug').addEventListener('input', function () { estado.slugManual = true; this.value = slugDe(this.value); checarSlug(); });
  function statusSlug(txt, cls, link) {
    var s = $('slugStatus'); s.textContent = txt; s.className = 'status ' + (cls || '');
    if (link) { var sr = el('span', 'sr', ': aegobarber.pages.dev/b/' + link + '/'); s.appendChild(sr); }
  }
  function mostrarLink(s) {
    var v = $('slugVivo'); v.textContent = ''; v.hidden = !s; if (!s) return;
    v.appendChild(document.createTextNode('aegobarber.pages.dev/b/')); v.appendChild(el('b', '', s));
  }
  /* v54: teclado do celular aberto (Android: interactive-widget=resizes-content + visualViewport)
     - html.teclado: cabeçalho, título e botões ficam compactos (nada corta: sem altura fixa, sem overflow escondendo)
     - o campo focado fica entre o cabeçalho e o botão "Continuar", com o título do passo visível sempre que couber */
  var vv = window.visualViewport, altMax = 0, largAnt = 0;
  function altura() { return vv ? vv.height : window.innerHeight; }
  function campoFocado() { var a = document.activeElement; return a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'file' ? a : null; }
  function mostrarCampo(c) {
    if (!c || !c.getBoundingClientRect) return;
    var passo = c.closest('.passo'), h1 = passo && passo.querySelector('h1');
    var cab = document.querySelector('.cab'), nav = $('nav');
    var topo = (cab ? cab.getBoundingClientRect().bottom : 0) + 8;
    var base = Math.min(altura(), nav && !nav.classList.contains('hidden') ? nav.getBoundingClientRect().top + 14 : altura()) - 8;
    var alvo = c.closest('.link-campo') || c, r = alvo.getBoundingClientRect();
    var extra = alvo.classList.contains('link-campo') ? 46 : 0;   // linha do link ao vivo + "Disponível" logo abaixo
    var dy = 0;
    if (h1) dy = h1.getBoundingClientRect().top - topo;                  // título do passo logo abaixo do cabeçalho
    if (r.bottom + extra - dy > base) dy = r.bottom + extra - base;       // não coube: prioriza o campo
    if (r.top - dy < topo) dy = r.top - topo;
    if (Math.abs(dy) > 2) window.scrollBy(0, dy);
  }
  function medirTeclado() {
    var h = altura(), l = vv ? vv.width : window.innerWidth;
    if (Math.abs(l - largAnt) > 40) { altMax = 0; largAnt = l; }      // girou o aparelho: mede de novo
    altMax = Math.max(altMax, h);
    var aberto = !!campoFocado() && h < altMax * 0.8;
    document.documentElement.classList.toggle('teclado', aberto);
    return aberto;
  }
  var tFoco = 0;
  document.addEventListener('focusin', function () {
    var c = campoFocado(); if (!c) return;
    clearTimeout(tFoco); tFoco = setTimeout(function () { medirTeclado(); mostrarCampo(campoFocado()); }, 320);
  });
  document.addEventListener('focusout', function () { setTimeout(medirTeclado, 60); });
  (vv || window).addEventListener('resize', function () {
    var era = document.documentElement.classList.contains('teclado');
    var agora = medirTeclado();
    if (agora || era !== agora) { var c = campoFocado(); if (c) requestAnimationFrame(function () { mostrarCampo(c); }); }
  });
  medirTeclado();
  /* vindo da tela inicial ("Garanta o link"): /cadastro/?nome=... já chega preenchido */
  if (q.get('nome')) { $('nome').value = String(q.get('nome')).replace(/\s+/g, ' ').trim().slice(0, 60); $('slug').value = slugDe($('nome').value).replace(/-+$/, ''); checarSlug(); }
  function checarSlug() {
    clearTimeout(slugT); estado.slugLivre = null;
    var s = $('slug').value.replace(/-+$/, '');
    mostrarLink(s);
    if (!s) { statusSlug(''); return Promise.resolve(false); }
    if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(s)) { statusSlug('Use de 3 a 40 letras, números ou hífen.', 'ruim'); estado.slugLivre = false; return Promise.resolve(false); }
    statusSlug('Conferindo…');
    return new Promise(function (ok) {
      slugT = setTimeout(function () {
        var seq = ++slugSeq;
        fetch('/api/cadastro/slug?s=' + encodeURIComponent(s) + '&nome=' + encodeURIComponent($('nome').value), { credentials: 'same-origin' })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (seq !== slugSeq) return ok(estado.slugLivre);
            if (!j.ok) { statusSlug(j.erro === 'limite' ? 'Muitas tentativas. Espere alguns minutos.' : 'Não deu para conferir agora.', 'ruim'); estado.slugLivre = null; return ok(false); }
            estado.slugLivre = j.livre;
            if (j.livre) statusSlug('Disponível', 'ok');
            else {
              statusSlug('Já em uso.' + (j.sugestao ? ' Que tal "' + j.sugestao + '"?' : ''), 'ruim');
              if (j.sugestao && !estado.slugManual) { $('slug').value = j.sugestao; mostrarLink(j.sugestao); estado.slugLivre = true; statusSlug('“' + j.slug + '” já está em uso · este está disponível', 'ok'); }
            }
            ok(estado.slugLivre);
          }, function () { statusSlug('Sem conexão. Tente de novo.', 'ruim'); ok(false); });
      }, 400);
    });
  }

  /* ---------- 3. whatsapp com máscara ---------- */
  $('whatsapp').addEventListener('input', function () {
    var d = soDig(this.value); if (d.length > 11 && d.indexOf('55') === 0) d = d.slice(2); d = d.slice(0, 11);
    var f = d.length > 2 ? '(' + d.slice(0, 2) + ') ' + (d.length > 7 ? d.slice(2, d.length - 4) + '-' + d.slice(-4) : d.slice(2)) : d;
    this.value = f;
  });

  /* ---------- 5. serviços ---------- */
  var DURS = [10, 15, 20, 30, 40, 45, 50, 60, 75, 90, 120];
  function addServico(nome, preco, dur) {
    var box = el('div', 'svc');
    var tirar = el('button', 'tirar', '×'); tirar.type = 'button'; tirar.setAttribute('aria-label', 'Remover serviço');
    tirar.addEventListener('click', function () { if (document.querySelectorAll('.svc').length > 1) box.remove(); });
    var ln = el('label', '', 'Serviço'), n = el('input'); n.maxLength = 60; n.className = 'svc-nome'; n.placeholder = 'Ex.: Corte'; n.value = nome || ''; ln.appendChild(n);
    var du = el('div', 'dupla');
    var lp = el('label', '', 'Preço (R$)'), p = el('input'); p.inputMode = 'decimal'; p.maxLength = 8; p.className = 'svc-preco'; p.placeholder = '0,00'; p.value = preco || ''; lp.appendChild(p);
    var ld = el('label', '', 'Tempo'), s = el('select'); s.className = 'svc-dur';
    DURS.forEach(function (m) { var o = el('option', '', m < 60 ? m + ' min' : (m / 60 | 0) + 'h' + (m % 60 ? ' ' + m % 60 : '')); o.value = m; if (m === (dur || 30)) o.selected = true; s.appendChild(o); });
    ld.appendChild(s); du.appendChild(lp); du.appendChild(ld);
    box.appendChild(tirar); box.appendChild(ln); box.appendChild(du);
    $('servicos').appendChild(box);
    return n;
  }
  addServico('Corte', '', 30); addServico('Barba', '', 30);
  $('addServico').addEventListener('click', function () { if (document.querySelectorAll('.svc').length < 30) addServico('', '', 30).focus(); });
  function lerServicos() {
    return [].slice.call(document.querySelectorAll('.svc')).map(function (b) {
      var preco = String(b.querySelector('.svc-preco').value).replace(/[^\d,.]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
      return { nome: b.querySelector('.svc-nome').value.trim(), preco: preco === '' ? NaN : Number(preco), duracao: Number(b.querySelector('.svc-dur').value) };
    }).filter(function (s) { return s.nome || !isNaN(s.preco); });
  }

  /* ---------- 6. horários ---------- */
  var DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'], ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0];
  var HORAS = []; for (var m = 5 * 60; m <= 23 * 60 + 30; m += 30) HORAS.push(String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'));
  ORDEM_DIAS.forEach(function (i) {
    var linha = el('div', 'dia'); linha.dataset.dia = i;
    var lb = el('label'), cb = el('input'); cb.type = 'checkbox'; cb.checked = i !== 0; lb.appendChild(cb); lb.appendChild(document.createTextNode(DIAS[i].slice(0, 3)));
    var a = el('select'), f = el('select'); a.setAttribute('aria-label', DIAS[i] + ': abre'); f.setAttribute('aria-label', DIAS[i] + ': fecha');
    HORAS.forEach(function (h) { var o1 = el('option', '', h); o1.value = h; a.appendChild(o1); var o2 = el('option', '', h); o2.value = h; f.appendChild(o2); });
    a.value = '09:00'; f.value = i === 6 ? '17:00' : '19:00';
    function sync() { linha.classList.toggle('fechado', !cb.checked); a.disabled = f.disabled = !cb.checked; }
    cb.addEventListener('change', sync); sync();
    linha.appendChild(lb); linha.appendChild(a); linha.appendChild(f);
    $('horarios').appendChild(linha);
  });
  function lerHorarios() {
    var h = {};
    document.querySelectorAll('.dia').forEach(function (d) {
      var s = d.querySelectorAll('select');
      h[d.dataset.dia] = d.querySelector('input').checked ? [s[0].value, s[1].value] : null;
    });
    return h;
  }

  /* ---------- 7. equipe e logo ---------- */
  function setB(n) { estado.numB = Math.max(1, Math.min(30, n)); $('numB').textContent = estado.numB; }
  $('menosB').addEventListener('click', function () { setB(estado.numB - 1); });
  $('maisB').addEventListener('click', function () { setB(estado.numB + 1); });
  $('logo').addEventListener('change', function () {
    var f = this.files && this.files[0]; estado.logo = '';
    $('logoPrev').classList.add('hidden');
    if (!f) return;
    if (f.size > 8e6) { erro('A imagem é muito grande. Escolha uma menor.'); this.value = ''; return; }
    var img = new Image(), url = URL.createObjectURL(f);
    img.onload = function () {
      var k = Math.min(1, 256 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      estado.logo = c.toDataURL('image/png'); $('logoPrev').src = estado.logo; $('logoPrev').classList.remove('hidden');
    };
    img.onerror = function () { erro('Não deu para abrir essa imagem.'); };
    img.src = url;
  });

  /* ---------- 8. e-mail repetido (evita erro de digitação) ---------- */
  function statusEmail() {
    var a = $('email').value.trim().toLowerCase(), b = $('email2').value.trim().toLowerCase(), st = $('emailStatus');
    if (!b) { st.textContent = ''; st.className = 'status'; return; }
    var igual = a === b; st.textContent = igual ? 'Os e-mails conferem' : 'Os e-mails ainda não estão iguais'; st.className = 'status ' + (igual ? 'ok' : 'ruim');
  }
  $('email').addEventListener('input', statusEmail); $('email2').addEventListener('input', statusEmail);

  /* ---------- 8. senha ---------- */
  var REGRAS = { tam: function (s) { return s.length >= 10; }, mai: function (s) { return /[A-Z]/.test(s); }, min: function (s) { return /[a-z]/.test(s); },
    num: function (s) { return /\d/.test(s); }, sim: function (s) { return /[^A-Za-z0-9]/.test(s); } };
  $('senha').addEventListener('input', function () { var s = this.value; document.querySelectorAll('#regras li').forEach(function (li) { li.classList.toggle('ok', REGRAS[li.dataset.r](s)); }); });
  function senhaForte(s) { return s.length <= 128 && Object.keys(REGRAS).every(function (k) { return REGRAS[k](s); }); }

  /* ---------- validação por passo ---------- */
  function erro(t) { $('msg').textContent = t || ''; }
  function validar(nome) {
    if (nome === 'plano') return estado.plano ? '' : 'Escolha um plano.';
    if (nome === 'nome') {
      if ($('nome').value.trim().length < 2) return 'Digite o nome da barbearia.';
      $('slug').value = $('slug').value.replace(/-+$/, '');
      if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test($('slug').value)) return 'O link precisa de 3 a 40 letras, números ou hífen.';
      return checarSlug().then(function (livre) { return livre ? '' : 'Escolha outro link: esse não está disponível.'; });
    }
    if (nome === 'dono') {
      if ($('donoNome').value.trim().length < 2) return 'Digite seu nome.';
      var z = soDig($('whatsapp').value); if (z.length < 10 || z.length > 11) return 'Digite o WhatsApp com DDD. Ex.: (71) 99999-9999';
      return '';
    }
    if (nome === 'endereco') {
      if ($('bairroCidade').value.trim().length < 3) return 'Digite o bairro e a cidade.';
      if ($('endereco').value.trim().length < 5) return 'Digite o endereço.';
      return '';
    }
    if (nome === 'servicos') {
      var l = lerServicos();
      if (!l.length) return 'Coloque pelo menos um serviço com preço.';
      for (var i = 0; i < l.length; i++) {
        if (l[i].nome.length < 2) return 'Falta o nome de um serviço.';
        if (isNaN(l[i].preco) || l[i].preco < 0 || l[i].preco > 10000) return 'Confira o preço de "' + l[i].nome + '".';
      }
      return '';
    }
    if (nome === 'horarios') {
      var h = lerHorarios(), abre = 0;
      for (var d in h) { if (h[d]) { abre++; if (h[d][1] <= h[d][0]) return 'Em ' + DIAS[d] + ', o horário de fechar precisa ser depois do de abrir.'; } }
      return abre ? '' : 'Marque pelo menos um dia aberto.';
    }
    if (nome === 'equipe') return '';
    if (nome === 'acesso') {
      if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test($('email').value.trim())) return 'Digite um e-mail válido.';
      if ($('email').value.trim().toLowerCase() !== $('email2').value.trim().toLowerCase()) return 'Os dois e-mails não estão iguais. Confira a digitação.';
      if (!senhaForte($('senha').value)) return 'A senha precisa cumprir todos os itens da lista.';
      if ($('senha').value !== $('senha2').value) return 'As duas senhas não estão iguais.';
      return '';
    }
    if (nome === 'pagamento') return $('aceite').checked ? '' : 'Marque que aceita os Termos para enviar.';
    return '';
  }

  /* ---------- navegação ---------- */
  var reais = passos.length - 1;   // o último é a tela de sucesso
  function ir(i) {
    atual = i; erro('');
    passos.forEach(function (p, k) { p.classList.toggle('ativo', k === i); });
    var nome = passos[i].dataset.passo, fim = nome === 'pronto';
    var pct = fim ? 100 : Math.round((i / reais) * 100);
    $('progresso').setAttribute('aria-valuenow', String(pct));
    $('progresso').setAttribute('aria-valuetext', fim ? 'Concluído' : 'Passo ' + (i + 1) + ' de ' + reais);
    $('anel').style.strokeDashoffset = String(100 - (fim ? 100 : Math.round(((i + 1) / reais) * 100)));
    $('passoN').textContent = fim ? 'Pronto' : (i + 1) + ' de ' + reais;
    $('voltar').hidden = i === 0 || fim;
    $('voltarTopo').classList.toggle('oculta', i === 0 || fim);
    $('nav').classList.toggle('so', i === 0);
    $('nav').classList.toggle('hidden', fim);
    if (nome === 'pagamento') estado.revisar = false;
    $('seguir').textContent = nome === 'pagamento' ? 'Enviar cadastro' : estado.revisar ? 'Salvar e voltar à revisão' : 'Continuar';
    $('voltar').textContent = estado.revisar ? 'Cancelar' : 'Voltar';
    if (!fim) salvar();
    if (nome === 'pagamento') resumo();
    window.scrollTo(0, 0);
    if (nome === 'plano') centrarPlano();
    try { history.replaceState(null, '', '#' + nome); } catch (e) {}
    var f = passos[i].querySelector('input:not([type=checkbox]):not([type=file]),select');
    if (f && i > 0 && !fim && window.matchMedia('(min-width: 700px)').matches) f.focus();
  }
  /* limpa a mensagem de erro quando a pessoa mexe em qualquer campo */
  $('quiz').addEventListener('input', function () { erro(''); });
  $('quiz').addEventListener('change', function () { erro(''); });
  function idx(n) { return passos.findIndex(function (p) { return p.dataset.passo === n; }); }
  function voltar() { if (estado.revisar) { ir(idx('pagamento')); return; } if (atual > 0) ir(atual - 1); }
  $('voltar').addEventListener('click', voltar);
  $('voltarTopo').addEventListener('click', function () { if (atual > 0 && passos[atual].dataset.passo !== 'pronto') voltar(); });
  var ocupado = false;
  $('quiz').addEventListener('submit', function (e) {
    e.preventDefault();
    if (ocupado) return;
    var nome = passos[atual].dataset.passo;
    ocupado = true; $('seguir').disabled = true;
    Promise.resolve(validar(nome)).then(function (msg) {
      if (msg) { erro(msg); return; }
      if (nome === 'pagamento') return enviar();
      if (estado.revisar) { var senhaOk = senhaForte($('senha').value) && $('senha').value === $('senha2').value; ir(senhaOk ? idx('pagamento') : idx('acesso')); return; }
      ir(atual + 1);
    }).then(function () { ocupado = false; $('seguir').disabled = false; });
  });

  function resumo() {
    var r = $('resumo'); r.textContent = '';
    var pl = T.planos[estado.plano];
    var svcs = lerServicos(), h = lerHorarios(), dias = ORDEM_DIAS.filter(function (i) { return h[i]; }).map(function (i) { return DIAS[i].slice(0, 3); });
    var grupos = [
      ['plano', 'Plano', [['Plano', pl.nome + ' · ' + T.periodos[estado.periodo].nome], ['Valor', textoPreco(estado.plano, estado.periodo)]]],
      ['nome', 'Barbearia', [['Nome', $('nome').value.trim()], ['Link', 'aegobarber.pages.dev/b/' + $('slug').value + '/']]],
      ['dono', 'Responsável', [['Nome', $('donoNome').value.trim()], ['WhatsApp', $('whatsapp').value]]],
      ['endereco', 'Endereço', [['Bairro e cidade', $('bairroCidade').value.trim()], ['Endereço', $('endereco').value.trim()]]],
      ['servicos', 'Serviços', svcs.map(function (x) { return [x.nome, brl(x.preco) + ' · ' + x.duracao + ' min']; })],
      ['horarios', 'Horários', [['Abre', dias.join(', ') || 'nenhum dia']]],
      ['equipe', 'Equipe', [['Barbeiros', String(estado.numB)], ['Instagram', $('instagram').value.trim() || '—'], ['Logo', estado.logo ? 'enviada' : '—']]],
      ['acesso', 'Acesso ao painel', [['E-mail', $('email').value.trim().toLowerCase()]]]
    ];
    grupos.forEach(function (g) {
      var sec = el('div', 'rev-sec' + (g[0] === 'acesso' ? ' rev-forte' : ''));
      var cab = el('div', 'rev-cab'); cab.appendChild(el('b', '', g[1]));
      var alt = el('button', 'rev-alt', 'Alterar'); alt.type = 'button'; alt.setAttribute('aria-label', 'Alterar ' + g[1]);
      alt.addEventListener('click', function () { estado.revisar = true; ir(idx(g[0])); });
      cab.appendChild(alt); sec.appendChild(cab);
      g[2].forEach(function (x) { var d = el('div', 'rev-l'); d.appendChild(el('span', '', x[0])); d.appendChild(el('span', '', x[1])); sec.appendChild(d); });
      r.appendChild(sec);
    });
    var av = $('avisoPag'), link = window.AEGO_LINK_PAGAMENTO ? window.AEGO_LINK_PAGAMENTO(estado.plano, estado.periodo) : '';
    if (av && link) {
      av.textContent = '';
      av.appendChild(el('b', '', 'Pague no cartão de crédito ou no boleto.'));
      av.appendChild(el('p', '', 'Depois de enviar o cadastro, toque em Pagar agora. O pagamento é feito pelo Asaas, com segurança, e sua agenda é liberada assim que a AEGO confirmar.'));
    }
  }

  var MSGS = { 'slug-em-uso': 'Esse link acabou de ser usado por outra barbearia. Volte e escolha outro.',
    'email-em-uso': 'Esse e-mail já tem acesso a uma loja. Use outro e-mail.', limite: 'Muitos cadastros seguidos deste aparelho. Tente mais tarde ou fale com a AEGO no WhatsApp.',
    'fila-cheia': 'Muitos cadastros esperando agora. Fale com a AEGO no WhatsApp.', rede: 'Sem conexão. Confira a internet e tente de novo.' };
  var CAMPO = { nome: 'nome', slug: 'nome', donoNome: 'dono', whatsapp: 'dono', bairroCidade: 'endereco', endereco: 'endereco', servicos: 'servicos',
    horarios: 'horarios', email: 'acesso', senha: 'acesso', logo: 'equipe', numBarbeiros: 'equipe', plano: 'plano', periodo: 'plano' };
  function enviar() {
    var corpo = {
      site: $('site').value, t: inicio, plano: estado.plano, periodo: estado.periodo,
      nome: $('nome').value.trim(), slug: $('slug').value, donoNome: $('donoNome').value.trim(), whatsapp: soDig($('whatsapp').value),
      bairroCidade: $('bairroCidade').value.trim(), endereco: $('endereco').value.trim(), servicos: lerServicos(), horarios: lerHorarios(),
      numBarbeiros: estado.numB, instagram: $('instagram').value.trim(), logo: estado.logo || undefined,
      email: $('email').value.trim().toLowerCase(), senha: $('senha').value
    };
    $('seguir').textContent = 'Enviando…';
    return fetch('/api/cadastro', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(corpo) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, erro: 'rede' }; }); }, function () { return { ok: false, erro: 'rede' }; })
      .then(function (j) {
        if (!j.ok) {
          $('seguir').textContent = 'Enviar cadastro';
          if (j.erro === 'invalido' && j.msg && CAMPO[j.msg]) {
            var alvo = passos.findIndex(function (p) { return p.dataset.passo === CAMPO[j.msg]; });
            if (alvo >= 0) { ir(alvo); erro('Confira esta parte: algum dado não foi aceito.'); return; }
          }
          if (j.erro === 'invalido' && j.msg === 'rapido') { erro('Espere uns segundos e toque de novo em Enviar.'); return; }
          erro(MSGS[j.erro] || 'Não foi possível enviar agora. Tente de novo.'); return;
        }
        $('senha').value = ''; $('senha2').value = ''; limparSalvo();
        var link = ORIGEM + '/b/' + j.r.slug + '/';
        $('linkFinal').textContent = link;
        var pl = T.planos[j.r.plano], per = T.periodos[j.r.periodo];
        var txt = 'Olá, AEGO! Acabei de cadastrar a ' + j.r.nome + ' no app. Plano ' + pl.nome + ', período ' + per.nome.toLowerCase() + ' (' + textoPreco(j.r.plano, j.r.periodo) + '). Link: ' + link;
        $('zapFinal').href = 'https://wa.me/' + T.whatsapp + '?text=' + encodeURIComponent(txt);
        var pg = window.AEGO_LINK_PAGAMENTO ? window.AEGO_LINK_PAGAMENTO(j.r.plano, j.r.periodo) : '';
        if (pg) { $('pagarFinal').href = pg; $('pagarFinal').hidden = false; $('zapFinal').className = 'link bloco'; }
        ir(passos.length - 1);
      });
  }

  /* ---------- progresso salvo no aparelho (sair e voltar não apaga nada; senha nunca é salva) ---------- */
  var CHAVE = 'aego-cadastro-v1', tSalvar = 0, restaurando = false;
  var CAMPOS = ['nome', 'slug', 'donoNome', 'whatsapp', 'bairroCidade', 'endereco', 'instagram', 'email', 'email2'];
  function salvar(ja) {
    if (restaurando) return;
    if (SALVO) { if (ja !== 'mexeu') return; SALVO = null; limparSalvo(); esconderRetomar(); }   // começou a preencher: é um cadastro novo
    if (ja === 'mexeu') ja = false;
    clearTimeout(tSalvar);
    if (ja) gravar(); else tSalvar = setTimeout(gravar, 300);
  }
  function gravar() {
    if (SALVO || restaurando) return;
    {
      var o = { em: Date.now(), passo: passos[atual].dataset.passo, plano: estado.plano, periodo: estado.periodo, numB: estado.numB, slugManual: estado.slugManual,
        logo: estado.logo && estado.logo.length < 250000 ? estado.logo : '', servicos: lerServicos(), horarios: lerHorarios(), campos: {} };
      CAMPOS.forEach(function (c) { o.campos[c] = $(c).value; });
      try { localStorage.setItem(CHAVE, JSON.stringify(o)); } catch (e) {}
    }
  }
  function limparSalvo() { clearTimeout(tSalvar); try { localStorage.removeItem(CHAVE); } catch (e) {} }
  function mexeu(e) { if (e && e.target && e.target.closest && e.target.closest('#retomar')) return; salvar('mexeu'); }
  $('quiz').addEventListener('input', mexeu); $('quiz').addEventListener('change', mexeu);
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#planos,#periodos,.contador')) mexeu(e); });
  window.addEventListener('pagehide', function () { if (passos[atual].dataset.passo !== 'pronto') salvar(true); });
  /* outro cliente no mesmo aparelho: nada é preenchido sozinho. Mostra só o nome da barbearia e pergunta se é a mesma pessoa. */
  var SALVO = null;
  function lerSalvo() {
    var o; try { o = JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) { o = null; }
    if (!o || !o.em || Date.now() - o.em > 24 * 36e5) { limparSalvo(); return null; }   // guarda por 24 horas
    var temAlgo = o.campos && CAMPOS.some(function (c) { return o.campos[c]; });
    return temAlgo ? o : null;
  }
  function aplicar(o) {
    restaurando = true;
    if (!q.get('plano') && T.planos[o.plano]) estado.plano = o.plano;
    if (!q.get('periodo') && T.periodos[o.periodo]) estado.periodo = o.periodo;
    renderPlanos();
    CAMPOS.forEach(function (c) { if (o.campos && o.campos[c] != null) $(c).value = o.campos[c]; });
    estado.slugManual = !!o.slugManual; setB(o.numB || 1);
    if (o.logo) { estado.logo = o.logo; $('logoPrev').src = o.logo; $('logoPrev').classList.remove('hidden'); }
    if (o.servicos && o.servicos.length) { $('servicos').textContent = ''; o.servicos.forEach(function (x) { addServico(x.nome, isNaN(x.preco) || x.preco == null ? '' : String(x.preco).replace('.', ','), x.duracao); }); }
    if (o.horarios) document.querySelectorAll('.dia').forEach(function (d) {
      var v = o.horarios[d.dataset.dia], cb = d.querySelector('input'), sel = d.querySelectorAll('select');
      cb.checked = !!v; if (v) { sel[0].value = v[0]; sel[1].value = v[1]; } cb.dispatchEvent(new Event('change'));
    });
    if ($('slug').value) checarSlug();
    statusEmail();
    restaurando = false;
    var alvo = idx(o.passo); if (alvo < 0 || o.passo === 'pronto') alvo = 0;
    if (alvo > idx('acesso')) alvo = idx('acesso');   // a senha não fica salva: pede de novo
    return alvo;
  }
  function esconderRetomar() { $('retomar').classList.add('hidden'); }
  function oferecer(o) {
    var nome = (o.campos.nome || '').trim();
    $('retomarTxt').textContent = 'Tem um cadastro pela metade neste aparelho' + (nome ? ': ' + nome : '') + '. É seu?';
    $('retomar').classList.remove('hidden');
  }
  $('continuarSalvo').addEventListener('click', function () {
    if (!SALVO) return; var alvo = aplicar(SALVO); SALVO = null; esconderRetomar(); ir(alvo);
    if (alvo === idx('acesso')) erro('Seus dados voltaram. Por segurança, crie a senha de novo.');
  });
  $('recomecar').addEventListener('click', function () { SALVO = null; limparSalvo(); esconderRetomar(); });

  // começa no plano; se havia um cadastro pela metade neste aparelho, volta para onde parou
  SALVO = lerSalvo();
  ir(0);
  if (SALVO) oferecer(SALVO);
})();
