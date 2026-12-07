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
    return fetch(caminho, op).then(function (r) { return r.json().catch(function () { return { ok: false, erro: 'rede' }; }); })
      .then(function (j) { if (!j.ok) { var e = new Error(j.erro); e.code = j.erro; e.msg = j.msg; throw e; } return j; });
  }
  var MSG = {
    'auth/invalid-credential': 'E-mail ou senha incorretos.', 'auth/too-many-requests': 'Muitas tentativas. Espere 15 minutos.',
    'slug-em-uso': 'Esse endereço (slug) já está em uso.', 'email-em-uso': 'Esse e-mail já tem acesso a outra loja.',
    'permission-denied': 'Sua sessão expirou. Entre de novo.', rede: 'Sem conexão. Tente de novo.', 'sem-banco': 'Banco de dados ainda não configurado.'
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
  $('sair').addEventListener('click', function () { api('/api/auth/sair', {}).catch(function () {}).then(function () { mostrar(false); }); });

  /* ---------- lista ---------- */
  function carregar() {
    return api('/api/dono/lojas', {}).then(function (j) { render(j.r); }).catch(function (err) {
      if (err.code === 'permission-denied') { mostrar(false); return; }
      $('lista').textContent = msg(err);
    });
  }
  function render(r) {
    var todas = r.lojas || [];
    var pend = todas.filter(function (l) { return l.emAnalise; });
    var lojas = todas.filter(function (l) { return !l.emAnalise; });
    var pb = $('pendentes'); pb.textContent = '';
    if (pend.length) {
      var h = el('h2', 'pend-titulo', 'Cadastros em análise'); h.appendChild(el('span', '', String(pend.length))); pb.appendChild(h);
      pend.sort(function (a, b) { return (a.analise && a.analise.enviadoEm || 0) - (b.analise && b.analise.enviadoEm || 0); });
      pend.forEach(function (l) { pb.appendChild(cartaoPendente(l)); });
    }
    var mensal = 0, potencial = 0, entradas = 0, ativas = 0, testes = 0;
    lojas.forEach(function (l) {
      var p = preco(l.plano, l.periodo);
      if (l.situacaoEfetiva === 'ativa') { mensal += p.porMes; ativas++; entradas += p.entrada; }
      else if (l.situacaoEfetiva === 'teste') { potencial += p.porMes; testes++; }
    });
    var ct = $('contagem'); ct.textContent = '';
    [[ativas, 'ativas'], [pend.length, 'em análise'], [todas.length, 'total']].forEach(function (x) {
      var d = el('div'); d.appendChild(el('b', '', String(x[0]))); d.appendChild(el('span', '', x[1])); ct.appendChild(d);
    });
    var res = $('resumo'); res.textContent = '';
    [[brl(mensal), 'receita mensal estimada (ativas)'], [brl(potencial), 'a mais se os testes virarem clientes'],
      [ativas + ' / ' + lojas.length, 'lojas ativas / total'], [brl(entradas), 'entradas do plano Próprio (ativas)']].forEach(function (x) {
      var d = el('div'); d.appendChild(el('b', '', x[0])); d.appendChild(el('span', '', x[1])); res.appendChild(d);
    });
    var box = $('lista'); box.textContent = '';
    if (!lojas.length) box.appendChild(el('p', 'mini', 'Nenhuma loja ativa ainda. Toque em "+ Nova loja".'));
    lojas.forEach(function (l) { box.appendChild(cartao(l)); });
  }
  var DIAS3 = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  function hm(m) { return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  function textoHorarios(h) {
    if (!h) return '—';
    return [1, 2, 3, 4, 5, 6, 0].filter(function (i) { return h[i]; }).map(function (i) { return DIAS3[i] + ' ' + hm(h[i][0]) + '–' + hm(h[i][1]); }).join(' · ') || 'Fechado';
  }
  function cartaoPendente(l) {
    var a = l.analise || {}, c = el('div', 'cartao loja pendente'); c.setAttribute('data-slug', l.slug); c.setAttribute('data-pendente', '1');
    c.appendChild(el('h3', '', l.nome));
    var t = el('div'); t.appendChild(el('span', 'tag analise', 'Em análise'));
    t.appendChild(el('span', 'tag', l.plano === 'proprio' ? 'Próprio' : 'Básico'));
    t.appendChild(el('span', 'tag', (PRECOS.periodos[l.periodo] || PRECOS.periodos.mensal).nome)); c.appendChild(t);
    var dd = el('div', 'dados');
    [['Responsável', a.donoNome || '—'], ['WhatsApp', l.whatsapp || '—'], ['Bairro · Cidade', l.bairroCidade || '—'], ['Endereço', l.endereco || '—'],
      ['Link pedido', location.origin + '/b/' + l.slug + '/'], ['Cobrança', preco(l.plano, l.periodo).texto], ['Barbeiros', String(a.numBarbeiros || '—')],
      ['Instagram', l.instagram ? '@' + l.instagram : '—'], ['Logo', l.temLogo ? 'enviada' : 'não'], ['Login do painel', l.email || '—'],
      ['Horários', textoHorarios(a.horarios)], ['Enviado em', a.enviadoEm ? new Date(a.enviadoEm).toLocaleString('pt-BR', { timeZone: 'America/Bahia' }) : '—']].forEach(function (x) {
      var linha = el('div'); linha.appendChild(el('b', '', x[0] + ': ')); linha.appendChild(document.createTextNode(x[1])); dd.appendChild(linha);
    });
    var sv = el('div'); sv.appendChild(el('b', '', 'Serviços:'));
    var ul = el('ul', 'pend-svc');
    (a.servicos || []).forEach(function (s) { ul.appendChild(el('li', '', s.nome + ' — ' + brl(s.preco) + ' · ' + s.duracao + ' min')); });
    sv.appendChild(ul); dd.appendChild(sv);
    c.appendChild(dd);
    var ac = el('div', 'acoes');
    if (l.whatsapp) {
      var z = el('a', '', 'WhatsApp'); z.target = '_blank'; z.rel = 'noopener noreferrer';
      z.href = 'https://wa.me/' + l.whatsapp + '?text=' + encodeURIComponent('Olá, ' + (a.donoNome || '').split(' ')[0] + '! Aqui é da AEGO. Recebemos o cadastro da ' + l.nome + '.');
      ac.appendChild(z);
    }
    var ap = botao('Aprovar', function () {
      if (!confirm('Aprovar ' + l.nome + '? O link e o painel passam a funcionar.')) return;
      return api('/api/dono/aprovar', { id: l.id }).then(carregar);
    }, 'aprovar'); ap.classList.add('aprovar'); ac.appendChild(ap);
    var rc = botao('Recusar/Excluir', function () {
      if (!confirm('Recusar e apagar o cadastro da ' + l.nome + '? Isso não pode ser desfeito.')) return;
      return api('/api/dono/recusar', { id: l.id }).then(carregar);
    }, 'recusar'); rc.classList.add('recusar'); ac.appendChild(rc);
    c.appendChild(ac);
    return c;
  }
  function cartao(l) {
    var c = el('div', 'cartao loja'); c.setAttribute('data-slug', l.slug);
    c.appendChild(el('h3', '', l.nome));
    var t = el('div');
    var s = l.situacaoEfetiva;
    t.appendChild(el('span', 'tag ' + s, SIT[s] + (l.situacao === 'teste' && s === 'pausada' ? ' (teste vencido)' : '')));
    t.appendChild(el('span', 'tag', l.plano === 'proprio' ? 'Próprio' : 'Básico'));
    c.appendChild(t);
    var p = preco(l.plano, l.periodo);
    t.appendChild(el('span', 'tag', (PRECOS.periodos[l.periodo] || PRECOS.periodos.mensal).nome));
    var dd = el('div', 'dados');
    [['Link', location.origin + '/b/' + l.slug + '/'], ['Cobrança', p.texto], ['Equivale por mês', brl(p.porMes)],
      ['Teste até', l.situacao === 'teste' ? dataBR(l.testeAte) : '—'], ['Criada em', dataBR(new Date(l.criadaEm).toISOString())],
      ['Agendamentos (30 dias)', String(l.agendamentos30d || 0)], ['Login do painel', l.email || '—'], ['WhatsApp', l.whatsapp || '—']].forEach(function (x) {
      var linha = el('div'); linha.appendChild(el('b', '', x[0] + ': ')); linha.appendChild(document.createTextNode(x[1])); dd.appendChild(linha);
    });
    c.appendChild(dd);
    var ac = el('div', 'acoes');
    var a1 = el('a', '', 'Página do cliente'); a1.href = '/b/' + l.slug + '/'; a1.target = '_blank'; a1.rel = 'noopener'; ac.appendChild(a1);
    var a2 = el('a', '', 'Painel da loja'); a2.href = '/b/' + l.slug + '/painel.html'; a2.target = '_blank'; a2.rel = 'noopener'; ac.appendChild(a2);
    if (s === 'pausada') ac.appendChild(botao('Ativar', function () { return mudar(l, 'ativa'); }, 'ativar'));
    else ac.appendChild(botao('Pausar', function () { return confirm('Pausar ' + l.nome + '? A agenda sai do ar para os clientes.') && mudar(l, 'pausada'); }, 'pausar'));
    if (l.situacao === 'teste' || s === 'pausada') ac.appendChild(botao('Teste +14 dias', function () { return mudar(l, 'teste', 14); }, 'teste'));
    ac.appendChild(botao('Plano: trocar', function () { return api('/api/dono/editarLoja', { id: l.id, plano: l.plano === 'proprio' ? 'basico' : 'proprio' }).then(carregar); }, 'plano'));
    var sel = el('select'); sel.setAttribute('aria-label', 'Período de cobrança'); sel.setAttribute('data-acao', 'periodo');
    PRECOS.ordem.forEach(function (k) { var o = el('option', '', 'Período: ' + PRECOS.periodos[k].nome); o.value = k; if (k === (l.periodo || 'mensal')) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', function () { sel.disabled = true; api('/api/dono/editarLoja', { id: l.id, periodo: sel.value }).then(carregar, function (e) { alert(msg(e)); sel.disabled = false; }); });
    ac.appendChild(sel);
    ac.appendChild(botao('Nova senha', function () {
      if (!confirm('Criar nova senha para ' + l.nome + '? A senha antiga para de funcionar.')) return;
      return api('/api/dono/novaSenha', { id: l.id }).then(function (j) { mostrarSenha(l.nome, j.r.email, j.r.senha, l.slug); });
    }, 'senha'));
    c.appendChild(ac);
    return c;
  }
  function botao(txt, fn, acao) {
    var b = el('button', '', txt); b.type = 'button'; b.setAttribute('data-acao', acao);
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

  /* ---------- início ---------- */
  api('/api/auth/eu?area=dono').then(function (j) {
    if (j.usuario) { mostrar(true); carregar(); } else mostrar(false);
  }).catch(function (err) { mostrar(false); $('lMsg').textContent = msg(err); });
})();
