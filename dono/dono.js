/* AEGO · painel do dono (Daniel): lista de lojas, criar loja, pausar/ativar, nova senha.
   Login no servidor (sessão em cookie httpOnly). Todo texto vindo do banco vai por textContent. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var PRECOS = window.AEGO_PRECOS;   // /precos.js: tabela única de preços
  // valor do plano no período e o equivalente por mês (semanal ×52/12, quinzenal ×26/12, anual ÷12)
  function preco(plano, periodo) {
    var p = PRECOS.planos[plano] || PRECOS.planos.basico, per = PRECOS.periodos[periodo] ? periodo : 'mensal';
    var v = p.valores[per];
    return { valor: v, porMes: v * PRECOS.periodos[per].porMes, entrada: p.entrada, texto: brl(v) + PRECOS.periodos[per].sufixo + (p.entrada ? ' + ' + brl(p.entrada) + ' de entrada' : '') };
  }
  var SIT = { teste: 'Teste', ativa: 'Ativa', pausada: 'Pausada', analise: 'Em análise' };
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function brl(v) { return 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function dataBR(iso) { if (!iso) return '—'; var p = String(iso).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function slugDe(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); }

  function api(caminho, corpo) {
    var op = { method: corpo === undefined ? 'GET' : 'POST', credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (corpo !== undefined) { op.headers['Content-Type'] = 'application/json'; op.body = JSON.stringify(corpo); }
    return fetch(caminho, op).then(function (r) { return r.json().catch(function () { return { ok: false, erro: r.status === 404 ? 'sem-api' : 'rede' }; }); })
      .then(function (j) { if (!j.ok) { var e = new Error(j.erro); e.code = j.erro; e.msg = j.msg; throw e; } return j; });
  }
  var MSG = {
    'auth/invalid-credential': 'E-mail ou senha incorretos.', 'auth/too-many-requests': 'Muitas tentativas. Espere 15 minutos.',
    'slug-em-uso': 'Esse endereço (slug) já está em uso.', 'email-em-uso': 'Esse e-mail já tem acesso a outra loja.',
    'permission-denied': 'Sua sessão expirou. Entre de novo.', rede: 'Sem conexão. Tente de novo.', 'sem-banco': 'Banco de dados ainda não configurado.',
    'sem-api': 'A API não respondeu. Localmente, abra com "wrangler pages dev" (um servidor estático não tem /api).'
  };
  function msg(e) { return MSG[e && e.code] || (e && e.code === 'invalido' ? 'Confira os campos: ' + (e.msg || 'dado inválido') + '.' : 'Não foi possível concluir. Tente de novo.'); }

  function mostrar(logado) { $('login').classList.toggle('hidden', logado); $('app').classList.toggle('hidden', !logado); }

  /* ---------- login ---------- */
  $('fLogin').addEventListener('submit', function (e) {
    e.preventDefault();
    $('lEntrar').disabled = true; $('lMsg').textContent = '';
    api('/api/auth/entrar', { email: $('lEmail').value.trim(), senha: $('lSenha').value, area: 'dono' })
      .then(function () { $('lSenha').value = ''; mostrar(true); carregar(); })
      .catch(function (err) { $('lMsg').textContent = msg(err); $('lSenha').value = ''; })
      .then(function () { $('lEntrar').disabled = false; });
  });
  $('sair').addEventListener('click', function () { if (!confirm('Sair do painel do dono? Nada é apagado, você só vai precisar entrar de novo.')) return; api('/api/auth/sair', {}).catch(function () {}).then(function () { mostrar(false); }); });

  /* ---------- lista ---------- */
  function carregar() {
    return api('/api/dono/lojas', {}).then(function (j) { render(j.r); }).catch(function (err) {
      if (err.code === 'permission-denied') { mostrar(false); return; }
      $('lista').textContent = msg(err);
    });
  }
  var TODAS = [], FILTRO = 'todas', ABERTOS = {}, PRIMEIRA = true;
  var FILTROS = [['todas', 'Todas'], ['ativa', 'Ativas'], ['teste', 'Em teste'], ['pausada', 'Pausadas']];
  var COBRANCA = false;
  function render(r) {
    TODAS = r.lojas || []; COBRANCA = !!r.cobrancaLigada;
    var pend = TODAS.filter(function (l) { return l.emAnalise; });
    var lojas = TODAS.filter(function (l) { return !l.emAnalise; });
    // aguardando aprovação (só aparece quando tem)
    var pb = $('pendentes'); pb.textContent = '';
    $('secPend').classList.toggle('hidden', !pend.length);
    $('contaPend').textContent = String(pend.length);
    pend.sort(function (a, b) { return (a.analise && a.analise.enviadoEm || 0) - (b.analise && b.analise.enviadoEm || 0); });
    pend.forEach(function (l) { pb.appendChild(cartaoPendente(l)); });
    // resumo
    var mensal = 0, potencial = 0, entradas = 0, ativas = 0, testes = 0;
    lojas.forEach(function (l) {
      var p = preco(l.plano, l.periodo);
      if (l.situacaoEfetiva === 'ativa') { mensal += p.porMes; ativas++; entradas += p.entrada; }
      else if (l.situacaoEfetiva === 'teste') { potencial += p.porMes; testes++; }
    });
    var res = $('resumo'); res.textContent = '';
    var top = el('div', 'res-receita');
    top.appendChild(el('span', 'res-rot', 'Receita por mês (ativas)'));
    top.appendChild(el('b', '', brl(mensal)));
    res.appendChild(top);
    var nums = el('div', 'res-nums');
    [[ativas, 'Lojas ativas', 'ativa'], [testes, 'Em teste', 'teste'], [pend.length, 'Em análise', 'analise']].forEach(function (x) {
      var d = el('div', 'res-num'); d.setAttribute('data-res', x[2]);
      d.appendChild(el('b', '', String(x[0]))); d.appendChild(el('span', '', x[1])); nums.appendChild(d);
    });
    res.appendChild(nums);
    var sec = el('div', 'res-extra');
    [['+ ' + brl(potencial) + '/mês', 'a mais se os testes virarem clientes'], [brl(entradas), 'entradas do Próprio (ativas)']].forEach(function (x) {
      var d = el('p'); d.appendChild(el('b', '', x[0])); d.appendChild(document.createTextNode(' ' + x[1])); sec.appendChild(d);
    });
    if (r.cobrancaLigada) {
      var venc = 0, aReceber = 0;
      lojas.forEach(function (l) { (l.cobranca && l.cobranca.faturas || []).forEach(function (f) { if (f.status === 'vencida') venc++; if (f.status !== 'paga') aReceber += f.valor; }); });
      var pf = el('p'); pf.appendChild(el('b', '', brl(aReceber))); pf.appendChild(document.createTextNode(' em mensalidades abertas' + (venc ? ' · ' + venc + ' vencida' + (venc > 1 ? 's' : '') : '')));
      sec.appendChild(pf);
    }
    res.appendChild(sec);
    // filtros
    var cont = { todas: lojas.length, ativa: 0, teste: 0, pausada: 0 };
    lojas.forEach(function (l) { if (cont[l.situacaoEfetiva] != null) cont[l.situacaoEfetiva]++; });
    var fb = $('filtros'); fb.textContent = '';
    FILTROS.forEach(function (f) {
      var b = el('button', 'chip', f[1]); b.type = 'button'; b.setAttribute('data-filtro', f[0]);
      b.appendChild(el('span', 'chip-n', String(cont[f[0]])));
      b.setAttribute('aria-pressed', String(FILTRO === f[0]));
      b.addEventListener('click', function () { FILTRO = f[0]; render({ lojas: TODAS, cobrancaLigada: COBRANCA }); });
      fb.appendChild(b);
    });
    desenharLista();
  }
  function desenharLista() {
    var lojas = TODAS.filter(function (l) { return !l.emAnalise; });
    var q = slugDe($('busca').value).replace(/-/g, ' ').trim();
    var vis = lojas.filter(function (l) {
      if (FILTRO !== 'todas' && l.situacaoEfetiva !== FILTRO) return false;
      return !q || slugDe(l.nome).replace(/-/g, ' ').indexOf(q) >= 0;
    });
    var box = $('lista'); box.textContent = '';
    box.classList.toggle('anima', PRIMEIRA); PRIMEIRA = false;
    if (!lojas.length) box.appendChild(el('p', 'vazio', 'Nenhuma loja ainda. Toque em "+ Nova loja".'));
    else if (!vis.length) box.appendChild(el('p', 'vazio', 'Nenhuma loja encontrada com esse filtro.'));
    vis.forEach(function (l) { box.appendChild(cartao(l)); });
  }
  $('busca').addEventListener('input', desenharLista);

  var DIAS3 = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  function hm(m) { return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  function textoHorarios(h) {
    if (!h) return '—';
    return [1, 2, 3, 4, 5, 6, 0].filter(function (i) { return h[i]; }).map(function (i) { return DIAS3[i] + ' ' + hm(h[i][0]) + '–' + hm(h[i][1]); }).join(' · ') || 'Fechado';
  }
  function zapBonito(z) {
    var d = String(z || '').replace(/\D/g, ''); if (d.length > 11 && d.slice(0, 2) === '55') d = d.slice(2);
    if (d.length === 11) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
    if (d.length === 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
    return z || '—';
  }
  // lista de informações com rótulos alinhados (rótulo à esquerda, valor à direita)
  function lista(linhas) {
    var dl = el('dl', 'info');
    linhas.forEach(function (x) {
      var r = el('div', 'info-l'); r.appendChild(el('dt', '', x[0]));
      var dd = el('dd'); if (x[1] && x[1].nodeType) dd.appendChild(x[1]); else dd.textContent = x[1]; r.appendChild(dd);
      dl.appendChild(r);
    });
    return dl;
  }
  function linkZap(z, txt) {
    if (!z) return '—';
    var a = el('a', 'zap', zapBonito(z)); a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.href = 'https://wa.me/' + String(z).replace(/\D/g, '') + (txt ? '?text=' + encodeURIComponent(txt) : '');
    return a;
  }
  function copiavel(texto, rotulo) {
    var w = el('span', 'copia');
    var t = el('span', 'copia-txt', texto.replace(/^https?:\/\//, '')); t.title = texto; w.appendChild(t);
    var b = el('button', 'copia-btn', 'Copiar'); b.type = 'button'; b.setAttribute('data-acao', 'copiar'); b.setAttribute('aria-label', 'Copiar ' + rotulo);
    b.addEventListener('click', function () {
      (navigator.clipboard ? navigator.clipboard.writeText(texto) : Promise.reject()).then(function () { b.textContent = 'Copiado'; }, function () { b.textContent = 'Erro'; })
        .then(function () { setTimeout(function () { b.textContent = 'Copiar'; }, 1800); });
    });
    w.appendChild(b); return w;
  }
  function etiquetas(st, textoSt, l) {
    var t = el('div', 'etq');
    t.appendChild(el('span', 'tag ' + st, textoSt));
    t.appendChild(el('span', 'etq-txt', (l.plano === 'proprio' ? 'Próprio' : 'Básico') + ' · ' + (PRECOS.periodos[l.periodo] || PRECOS.periodos.mensal).nome));
    return t;
  }
  function cartaoPendente(l) {
    var a = l.analise || {}, c = el('div', 'cartao loja pendente'); c.setAttribute('data-slug', l.slug); c.setAttribute('data-pendente', '1');
    c.appendChild(el('h3', '', l.nome));
    c.appendChild(etiquetas('analise', 'Em análise', l));
    var enviado = a.enviadoEm ? new Date(a.enviadoEm).toLocaleString('pt-BR', { timeZone: 'America/Bahia', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
    c.appendChild(el('p', 'mini enviado', 'Enviado em ' + enviado));
    c.appendChild(el('p', 'grupo-tit', 'Responsável e acesso'));
    c.appendChild(lista([['Nome', a.donoNome || '—'], ['WhatsApp', linkZap(l.whatsapp)], ['E-mail de login', l.email || '—']]));
    c.appendChild(el('p', 'grupo-tit', 'Barbearia'));
    c.appendChild(lista([['Bairro e cidade', l.bairroCidade || '—'], ['Endereço', l.endereco || '—'], ['Instagram', l.instagram ? '@' + l.instagram : '—'],
      ['Logo', l.temLogo ? 'enviada' : 'não enviou'], ['Link da agenda', copiavel(location.origin + '/b/' + l.slug + '/', 'link')]]));
    c.appendChild(el('p', 'grupo-tit', 'Plano'));
    c.appendChild(lista([['Cobrança', preco(l.plano, l.periodo).texto]]));
    c.appendChild(el('p', 'grupo-tit', 'Agenda'));
    c.appendChild(lista([['Barbeiros', String(a.numBarbeiros || '—')], ['Horários', textoHorarios(a.horarios)]]));
    if ((a.servicos || []).length) {
      var sv = el('div', 'pend-svc-box'); sv.appendChild(el('p', 'grupo-tit', 'Serviços'));
      var ul = el('ul', 'pend-svc');
      a.servicos.forEach(function (s) { var li = el('li'); li.appendChild(el('span', '', s.nome)); li.appendChild(el('span', 'svc-v', brl(s.preco) + ' · ' + s.duracao + ' min')); ul.appendChild(li); });
      sv.appendChild(ul); c.appendChild(sv);
    }
    c.appendChild(formCorrigir(l, a.donoNome, true));
    var ac = el('div', 'acoes-duas');
    var ap = botao('Aprovar', function () {
      if (!confirm('Aprovar ' + l.nome + '? O link e o painel passam a funcionar.')) return;
      return api('/api/dono/aprovar', { id: l.id }).then(carregar);
    }, 'aprovar'); ap.className = 'btn-pri'; ac.appendChild(ap);
    var rc = botao('Recusar', function () {
      if (!confirm('Recusar e apagar o cadastro da ' + l.nome + '? Isso não pode ser desfeito.')) return;
      return api('/api/dono/recusar', { id: l.id }).then(carregar);
    }, 'recusar'); rc.className = 'btn-sec perigo'; ac.appendChild(rc);
    c.appendChild(ac);
    if (l.whatsapp) {
      var z = linkZap(l.whatsapp, 'Olá, ' + (a.donoNome || '').split(' ')[0] + '! Aqui é da AEGO. Recebemos o cadastro da ' + l.nome + '.');
      z.className = 'link-zap'; z.textContent = 'Falar no WhatsApp'; c.appendChild(z);
    }
    return c;
  }
  function linhaGer(rotulo, ajuda, controle) {
    var r = el('div', 'ger-l');
    var t = el('div', 'ger-txt'); t.appendChild(el('span', 'ger-rot', rotulo)); if (ajuda) t.appendChild(el('span', 'ger-ajuda', ajuda));
    r.appendChild(t); r.appendChild(controle); return r;
  }
  function cartao(l) {
    var c = el('article', 'cartao loja'); c.setAttribute('data-slug', l.slug);
    var s = l.situacaoEfetiva, p = preco(l.plano, l.periodo), per = PRECOS.periodos[l.periodo] || PRECOS.periodos.mensal;
    c.appendChild(el('h3', '', l.nome));
    c.appendChild(etiquetas(s, SIT[s] + (l.situacao === 'teste' && s === 'pausada' ? ' (teste vencido)' : ''), l));
    // principal: valor, prazo, agendamentos
    var m = el('div', 'principais');
    function bloco(rot, val, sub, suf) { var d = el('div', 'pr'); d.appendChild(el('span', 'pr-rot', rot)); var b = el('b', '', val); if (suf) b.appendChild(el('small', '', suf)); d.appendChild(b); if (sub) d.appendChild(el('span', 'pr-sub', sub)); m.appendChild(d); }
    bloco('Valor', brl(p.valor), l.periodo !== 'mensal' ? '≈ ' + brl(p.porMes) + '/mês' : '', per.sufixo);
    var fs = l.cobranca && l.cobranca.faturas || [];
    var aberta = fs.filter(function (f) { return f.status !== 'paga'; }).sort(function (a, b) { return a.vencimento < b.vencimento ? -1 : 1; })[0];
    if (l.situacao === 'teste') bloco('Teste até', dataBR(l.testeAte));
    else if (aberta) bloco('Vencimento', dataBR(aberta.vencimento), aberta.bloqueando ? 'vencida · agenda em pausa' : aberta.status === 'vencida' ? 'vencida' : 'em aberto');
    else if (fs.length) bloco('Vencimento', 'em dia', 'mensalidade paga');
    else bloco('Vencimento', '—', 'sem data');
    bloco('Agendamentos', String(l.agendamentos30d || 0), 'últimos 30 dias');
    c.appendChild(m);
    var ac = el('div', 'acoes-duas');
    var a1 = el('a', 'btn-pri', 'Abrir loja'); a1.href = '/b/' + l.slug + '/'; a1.target = '_blank'; a1.rel = 'noopener'; a1.setAttribute('data-acao', 'abrir'); ac.appendChild(a1);
    var a2 = el('a', 'btn-sec', 'Painel'); a2.href = '/b/' + l.slug + '/painel.html'; a2.target = '_blank'; a2.rel = 'noopener'; a2.setAttribute('data-acao', 'painel'); ac.appendChild(a2);
    c.appendChild(ac);
    // detalhes e ações (fechado)
    var det = el('details', 'mais'); if (ABERTOS[l.id]) det.open = true;
    det.addEventListener('toggle', function () { ABERTOS[l.id] = det.open; });
    var sm = el('summary', '', 'Detalhes e ações'); det.appendChild(sm);
    var corpo = el('div', 'mais-corpo');
    corpo.appendChild(el('p', 'grupo-tit', 'Informações'));
    corpo.appendChild(lista([['Link', copiavel(location.origin + '/b/' + l.slug + '/', 'link da loja')], ['Login do painel', l.email || '—'],
      ['WhatsApp', linkZap(l.whatsapp)], ['Cobrança', p.texto], ['Por mês', '≈ ' + brl(p.porMes)], ['Criada em', dataBR(new Date(l.criadaEm).toISOString())]]));
    if (l.cobranca && l.cobranca.cobrada) corpo.appendChild(mensalidades(l));
    corpo.appendChild(el('p', 'grupo-tit', 'Gerenciar'));
    var ger = el('div', 'ger');
    var outro = l.plano === 'proprio' ? 'basico' : 'proprio';
    ger.appendChild(linhaGer('Plano', l.plano === 'proprio' ? 'Próprio' : 'Básico',
      botao('Trocar para ' + (outro === 'proprio' ? 'Próprio' : 'Básico'), function () { return api('/api/dono/editarLoja', { id: l.id, plano: outro }).then(carregar); }, 'plano')));
    var sel = el('select'); sel.setAttribute('aria-label', 'Período de cobrança'); sel.setAttribute('data-acao', 'periodo');
    PRECOS.ordem.forEach(function (k) { var o = el('option', '', PRECOS.periodos[k].nome); o.value = k; if (k === (l.periodo || 'mensal')) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', function () { sel.disabled = true; api('/api/dono/editarLoja', { id: l.id, periodo: sel.value }).then(carregar, function (e) { alert(msg(e)); sel.disabled = false; }); });
    ger.appendChild(linhaGer('Período', 'de cobrança', sel));
    if (l.situacao === 'teste' || s === 'pausada') ger.appendChild(linhaGer('Teste', l.situacao === 'teste' ? 'até ' + dataBR(l.testeAte) : 'dar mais prazo',
      botao('Teste +14 dias', function () { return mudar(l, 'teste', 14); }, 'teste')));
    if (s === 'pausada') ger.appendChild(linhaGer('Situação', 'pausada: clientes não agendam', botao('Ativar', function () { return mudar(l, 'ativa'); }, 'ativar')));
    else { var bp = botao('Pausar', function () { return confirm('Pausar ' + l.nome + '? A agenda sai do ar para os clientes até você ativar de novo.') && mudar(l, 'pausada'); }, 'pausar'); bp.classList.add('perigo');
      ger.appendChild(linhaGer('Situação', 'tirar a agenda do ar', bp)); }
    var cor = formCorrigir(l, null, false);
    ger.appendChild(linhaGer('Dados da loja', 'nome, e-mail de login, WhatsApp e endereço', cor.abrir));
    ger.appendChild(cor);
    ger.appendChild(linhaGer('Senha do painel', 'a antiga para de funcionar', botao('Nova senha', function () {
      if (!confirm('Criar nova senha para ' + l.nome + '? A senha antiga para de funcionar.')) return;
      return api('/api/dono/novaSenha', { id: l.id }).then(function (j) { mostrarSenha(l.nome, j.r.email, j.r.senha, l.slug); });
    }, 'senha')));
    corpo.appendChild(ger);
    det.appendChild(corpo);
    c.appendChild(det);
    return c;
  }
  /* corrigir dados (ex.: e-mail digitado errado no cadastro) */
  function formCorrigir(l, donoNome, comBotao) {
    var f = el('form', 'corrigir hidden'); f.noValidate = true;
    f.appendChild(el('p', 'grupo-tit', 'Corrigir dados'));
    var campos = [['nome', 'Nome da barbearia', l.nome, 'text', 60]];
    if (donoNome != null) campos.push(['donoNome', 'Nome do responsável', donoNome, 'text', 60]);
    campos.push(['email', 'E-mail de login do painel', l.email || '', 'email', 120], ['whatsapp', 'WhatsApp (com DDD)', zapBonito(l.whatsapp).replace('—', ''), 'tel', 20],
      ['bairroCidade', 'Bairro e cidade', l.bairroCidade, 'text', 60], ['endereco', 'Endereço', l.endereco, 'text', 120], ['instagram', 'Instagram', l.instagram ? '@' + l.instagram : '', 'text', 40]);
    var inp = {};
    campos.forEach(function (x) {
      var lb = el('label', '', x[1]), i = el('input'); i.type = x[3]; i.maxLength = x[4]; i.value = x[2] || '';
      if (x[3] === 'email') { i.autocapitalize = 'off'; i.spellcheck = false; }
      lb.appendChild(i); f.appendChild(lb); inp[x[0]] = i;
    });
    var m = el('p', 'msg'); m.setAttribute('role', 'alert'); f.appendChild(m);
    var ok = el('button', 'botao bloco', 'Salvar correções'); ok.type = 'submit'; f.appendChild(ok);
    var cx = el('button', 'link bloco', 'Cancelar'); cx.type = 'button'; f.appendChild(cx);
    var abrir = el('button', comBotao ? 'btn-sec bloco corrigir-abrir' : 'btn-mini', comBotao ? 'Corrigir dados' : 'Corrigir'); abrir.type = 'button'; abrir.setAttribute('data-acao', 'corrigir');
    abrir.addEventListener('click', function () { f.classList.remove('hidden'); abrir.classList.add('hidden'); inp.email.focus(); });
    cx.addEventListener('click', function () { f.classList.add('hidden'); abrir.classList.remove('hidden'); m.textContent = ''; });
    f.addEventListener('submit', function (e) {
      e.preventDefault(); m.textContent = '';
      var em = inp.email.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { m.textContent = 'Digite um e-mail válido.'; return; }
      var c = { id: l.id, nome: inp.nome.value.trim(), email: em, whatsapp: inp.whatsapp.value, bairroCidade: inp.bairroCidade.value, endereco: inp.endereco.value, instagram: inp.instagram.value };
      if (inp.donoNome) c.donoNome = inp.donoNome.value.trim();
      if (em !== (l.email || '') && !confirm('Trocar o e-mail de login para ' + em + '? O antigo para de funcionar.')) return;
      ok.disabled = true;
      api('/api/dono/editarLoja', c).then(carregar).catch(function (err) { m.textContent = msg(err); }).then(function () { ok.disabled = false; });
    });
    if (comBotao) { var w = el('div'); w.appendChild(abrir); w.appendChild(f); return w; }
    f.abrir = abrir; return f;
  }
  // mensalidades (Pix): lista com status e Confirmar pagamento / Desfazer
  var STF = { aberta: 'Em aberto', vencida: 'Vencida', paga: 'Paga' };
  function mensalidades(l) {
    var box = el('div');
    box.appendChild(el('p', 'grupo-tit', 'Mensalidades (Pix)'));
    var fs = l.cobranca.faturas || [], lst = el('div', 'fat');
    if (!fs.length) lst.appendChild(el('p', 'fat-vazio', 'Nenhuma mensalidade ainda.'));
    fs.forEach(function (f) {
      var r = el('div', 'fat-l'); r.setAttribute('data-fatura', f.id);
      var t = el('div', 'fat-txt'), rot = el('span', 'fat-rot');
      rot.appendChild(el('span', '', brl(f.valor) + ' · vence ' + dataBR(f.vencimento)));
      rot.appendChild(el('span', 'tag ' + f.status, STF[f.status] || f.status));
      t.appendChild(rot);
      t.appendChild(el('span', 'fat-sub', f.status === 'paga' && f.pagoEm ? 'confirmada em ' + new Date(f.pagoEm).toLocaleDateString('pt-BR', { timeZone: 'America/Bahia' }) + ' · ' + f.txid
        : (f.bloqueando ? 'agenda em pausa até confirmar · ' : '') + 'txid ' + f.txid));
      r.appendChild(t);
      var ac = el('div', 'fat-acoes');
      if (f.status === 'paga') ac.appendChild(botao('Desfazer', function () {
        if (!confirm('Desfazer a confirmação desta mensalidade de ' + l.nome + '?')) return;
        return api('/api/dono/desfazerPagamento', { id: f.id }).then(carregar);
      }, 'desfazer-pagamento'));
      else { var cb = botao('Confirmar pagamento', function () {
        if (!confirm('Confirmar o pagamento de ' + brl(f.valor) + ' da ' + l.nome + '? Confira o Pix no seu banco (txid ' + f.txid + ').')) return;
        return api('/api/dono/confirmarPagamento', { id: f.id }).then(carregar);
      }, 'confirmar-pagamento'); cb.classList.add('ac'); ac.appendChild(cb); }
      r.appendChild(ac); lst.appendChild(r);
    });
    box.appendChild(lst);
    return box;
  }
  function botao(txt, fn, acao) {
    var b = el('button', 'btn-mini', txt); b.type = 'button'; b.setAttribute('data-acao', acao);
    b.addEventListener('click', function () {
      b.disabled = true;
      Promise.resolve().then(fn).catch(function (e) { alert(msg(e)); }).then(function () { b.disabled = false; });
    });
    return b;
  }
  function mudar(l, situacao, dias) { return api('/api/dono/situacao', { id: l.id, situacao: situacao, diasTeste: dias }).then(carregar); }
  function mostrarSenha(nome, email, senha, slug) {
    var b = $('senhaNova'); b.textContent = '';
    b.appendChild(el('h2', '', 'Acesso de ' + nome));
    b.appendChild(el('p', '', 'Anote e mande para a barbearia. Esta senha aparece só agora.'));
    b.appendChild(el('div', 'dados', 'Painel: ' + location.origin + '/b/' + slug + '/painel.html'));
    b.appendChild(el('div', 'dados', 'E-mail: ' + email));
    b.appendChild(el('div', 'senha', senha));
    var cp = el('button', 'botao bloco', 'Copiar mensagem'); cp.type = 'button';
    cp.addEventListener('click', function () {
      var t = 'Seu painel AEGO Barber: ' + location.origin + '/b/' + slug + '/painel.html\nE-mail: ' + email + '\nSenha: ' + senha + '\nLink para os clientes: ' + location.origin + '/b/' + slug + '/';
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { cp.textContent = 'Copiado!'; }, function () { cp.textContent = 'Copie à mão'; });
    });
    b.appendChild(cp);
    var ok = el('button', 'link bloco', 'Já anotei, fechar'); ok.type = 'button'; ok.addEventListener('click', function () { b.classList.add('hidden'); b.textContent = ''; });
    b.appendChild(ok);
    b.classList.remove('hidden'); b.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- nova loja ---------- */
  var slugManual = false;
  $('abrirNova').addEventListener('click', function () { $('fNova').classList.remove('hidden'); $('abrirNova').classList.add('hidden'); $('nNome').focus(); });
  $('nCancelar').addEventListener('click', function () { $('fNova').reset(); $('fNova').classList.add('hidden'); $('abrirNova').classList.remove('hidden'); slugManual = false; });
  $('nNome').addEventListener('input', function () { if (!slugManual) $('nSlug').value = slugDe(this.value); linkPrev(); });
  $('nSlug').addEventListener('input', function () { slugManual = true; this.value = slugDe(this.value); linkPrev(); });
  function precoPrev() { var p = preco($('nPlano').value, $('nPeriodo').value); $('nPreco').textContent = 'Cobrança: ' + p.texto + ' (≈ ' + brl(p.porMes) + '/mês)'; }
  $('nPlano').addEventListener('change', precoPrev); $('nPeriodo').addEventListener('change', precoPrev); precoPrev();
  function linkPrev() { $('nLink').textContent = $('nSlug').value ? location.origin + '/b/' + $('nSlug').value + '/' : ''; }

  function lerLogo() {
    var f = $('nLogo').files && $('nLogo').files[0];
    if (!f) return Promise.resolve('');
    return new Promise(function (ok, falha) {
      var img = new Image(), url = URL.createObjectURL(f);
      img.onload = function () {
        var k = Math.min(1, 256 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); ok(c.toDataURL('image/png'));
      };
      img.onerror = function () { falha(Object.assign(new Error('logo'), { code: 'invalido', msg: 'logo' })); };
      img.src = url;
    });
  }
  $('fNova').addEventListener('submit', function (e) {
    e.preventDefault();
    $('nMsg').textContent = '';
    var c = { nome: $('nNome').value.trim(), slug: $('nSlug').value, email: $('nEmail').value.trim(), whatsapp: $('nZap').value,
      endereco: $('nEnd').value, bairroCidade: $('nBairro').value, instagram: $('nInsta').value,
      equipe: $('nEquipe').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean),
      plano: $('nPlano').value, periodo: $('nPeriodo').value, situacao: $('nSit').value, diasTeste: $('nDias').value };
    if (c.nome.length < 2) { $('nMsg').textContent = 'Digite o nome da barbearia.'; return; }
    if (!/^[a-z0-9-]{3,40}$/.test(c.slug)) { $('nMsg').textContent = 'O slug precisa de 3 a 40 letras, números ou hífen.'; return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) { $('nMsg').textContent = 'Digite um e-mail válido.'; return; }
    if (!c.equipe.length) c.equipe = ['Barbeiro'];
    $('nCriar').disabled = true;
    lerLogo().then(function (logo) { if (logo) c.logo = logo; return api('/api/dono/criarLoja', c); })
      .then(function (j) {
        $('fNova').reset(); $('fNova').classList.add('hidden'); $('abrirNova').classList.remove('hidden'); slugManual = false;
        mostrarSenha(j.r.loja.nome, j.r.email, j.r.senha, j.r.loja.slug);
        return carregar();
      })
      .catch(function (err) { $('nMsg').textContent = msg(err); })
      .then(function () { $('nCriar').disabled = false; });
  });

  /* ---------- app instalável ---------- */
  var pedido = null, bInst = $('instalar');
  var instalado = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/dono/sw.js', { scope: '/dono/' }).catch(function () {});
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); pedido = e; if (!instalado) bInst.classList.remove('hidden'); });
  window.addEventListener('appinstalled', function () { bInst.classList.add('hidden'); pedido = null; });
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (ios && !instalado) bInst.classList.remove('hidden');
  bInst.addEventListener('click', function () {
    if (pedido) { pedido.prompt(); pedido.userChoice.then(function () { pedido = null; bInst.classList.add('hidden'); }); return; }
    alert(ios ? 'No Safari, toque em Compartilhar e depois em "Adicionar à Tela de Início".' : 'No Chrome, toque nos 3 pontinhos e depois em "Instalar app".');
  });
  function tirarAbertura() { var a = $('abertura'); if (a) { a.classList.add('some'); setTimeout(function () { a.remove(); }, 900); } }

  /* ---------- início ---------- */
  api('/api/auth/eu?area=dono').then(function (j) {
    if (j.usuario) { mostrar(true); return carregar(); } mostrar(false);
  }).catch(function (err) { mostrar(false); $('lMsg').textContent = msg(err); }).then(tirarAbertura);
})();
