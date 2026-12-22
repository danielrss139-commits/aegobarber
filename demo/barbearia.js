/* =====================================================================
   AEGO · v80 · Sua barbearia (configurações do site, no painel do barbeiro)
   ---------------------------------------------------------------------
   - Frase da capa, fotos do álbum, endereço, WhatsApp, ano de fundação (vira "X anos de casa")
     e média de clientes atendidos (vira "12.000+ clientes atendidos").
   - Passo a passo igual ao do Google: cada etapa tem "Pular" e dá para "Terminar depois".
   - Enquanto não estiver 100%, o Início mostra o progresso da barbearia toda vez que o barbeiro entra.
   - Em Ajustes fica a seção "Sua barbearia" (cada item abre a etapa dele). O resto do sistema fica em
     "Configurações do sistema".
   Tudo que vem do banco é escapado (esc) ou posto com textContent.
   ===================================================================== */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var P = window.PAINEL;
  if (!P || !window.DB || !window.JC || !DB.barbearia) return;
  var esc = P.esc, toast = P.toast, st = P.st;

  var PASSOS = [
    { k: 'frase', t: 'Frase do site', d: 'A frase grande que aparece na capa do seu site.' },
    { k: 'album', t: 'Fotos do álbum', d: 'Até 6 fotos dos seus cortes. Aparecem no álbum do site.' },
    { k: 'endereco', t: 'Endereço', d: 'Onde fica a barbearia. Vai para o mapa e o "Como chegar".' },
    { k: 'whatsapp', t: 'WhatsApp', d: 'O número que o cliente chama pelo botão do site.' },
    { k: 'ano', t: 'Ano de fundação', d: 'O site mostra quantos anos de casa a barbearia tem.' },
    { k: 'clientes', t: 'Clientes atendidos', d: 'Uma média de quantos clientes você já atendeu.' }
  ];
  var B = null, passo = 0, ocupado = false;
  function anoAtual() { return new Date().getFullYear(); }
  function fmtN(n) { return Number(n).toLocaleString('pt-BR'); }
  function falta(k) { return !(B && B.progresso && B.progresso.itens[k]); }
  function pct() { return B ? Math.round(B.progresso.feitos / B.progresso.total * 100) : 0; }
  function zapBonito(z) {
    z = String(z || '').replace(/\D/g, ''); if (z.indexOf('55') === 0 && z.length >= 12) z = z.slice(2);
    if (z.length === 11) return '(' + z.slice(0, 2) + ') ' + z.slice(2, 7) + '-' + z.slice(7);
    if (z.length === 10) return '(' + z.slice(0, 2) + ') ' + z.slice(2, 6) + '-' + z.slice(6);
    return z;
  }
  function ico(d) { return '<svg viewBox="0 0 20 20" aria-hidden="true">' + d + '</svg>'; }
  var OK = ico('<path d="M4.5 10.5l3.5 3.5 7.5-8"/>'), SETA = ico('<path d="M7.5 4.5L13 10l-5.5 5.5"/>');

  /* ---------- carregar ---------- */
  function carregar() {
    if (!st.autorizado) return Promise.resolve(null);
    return DB.barbearia().then(function (b) { B = b; desenhar(); return b; }, function (e) { console.warn('[barbearia]', e && (e.code || e.message)); return null; });
  }

  /* ---------- Início: cartão de progresso ---------- */
  function cartaoInicio() {
    var v = $('v-inicio'); if (!v) return;
    var c = $('barbCard');
    if (!B || B.progresso.feitos >= B.progresso.total) { if (c) c.remove(); return; }
    if (!c) { c = document.createElement('div'); c.id = 'barbCard'; c.className = 'lg card barb-card'; v.insertBefore(c, v.firstChild); }
    var prox = PASSOS.filter(function (p) { return falta(p.k); });
    c.innerHTML = '<div class="barb-card-h"><div><span class="eyebrow">Sua barbearia</span><h2>Termine de montar seu site</h2></div>' +
      '<b class="barb-pct">' + pct() + '%</b></div>' +
      '<div class="barb-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct() + '"><i style="width:' + pct() + '%"></i></div>' +
      '<p class="small muted barb-falta">Falta: ' + esc(prox.map(function (p) { return p.t.toLowerCase(); }).join(', ')) + '.</p>' +
      '<div class="barb-card-a"><button class="btn btn-primary btn-sm" type="button" data-barb-abrir>Continuar</button></div>';
  }

  /* ---------- Ajustes: seção "Sua barbearia" ---------- */
  function secaoAjustes() {
    var grid = document.querySelector('#v-aj .aj-grid'); if (!grid) return;
    var s = $('secBarb');
    if (!s) { s = document.createElement('div'); s.id = 'secBarb'; s.className = 'sec lg barb-sec'; grid.insertBefore(s, grid.firstChild); }
    if (!B) { s.innerHTML = '<div class="sec-h"><h2>Sua barbearia</h2></div><p class="note">Carregando…</p>'; return; }
    s.innerHTML = '<div class="sec-h"><h2>Sua barbearia</h2><span class="small muted">' + B.progresso.feitos + ' de ' + B.progresso.total + ' prontos</span></div>' +
      '<div class="barb-bar"><i style="width:' + pct() + '%"></i></div>' +
      '<p class="note" style="margin:8px 0 6px">O que aparece no site da barbearia. Toque para editar.</p>' +
      '<div class="barb-lista">' + PASSOS.map(function (p, i) {
        return '<button class="barb-item' + (falta(p.k) ? '' : ' is-ok') + '" type="button" data-barb-passo="' + i + '">' +
          '<span class="barb-chk">' + (falta(p.k) ? '' : OK) + '</span><span class="barb-it"><b>' + esc(p.t) + '</b><small>' + esc(resumo(p.k)) + '</small></span>' + SETA + '</button>';
      }).join('') + '</div>';
  }
  function resumo(k) {
    if (!B) return '';
    if (k === 'frase') return B.frase || 'Não preenchido';
    if (k === 'album') return B.album.length ? B.album.length + (B.album.length === 1 ? ' foto' : ' fotos') : 'Nenhuma foto';
    if (k === 'endereco') return B.endereco ? B.endereco + (B.bairroCidade ? ' · ' + B.bairroCidade : '') : 'Não preenchido';
    if (k === 'whatsapp') return B.whatsapp ? zapBonito(B.whatsapp) : 'Não preenchido';
    if (k === 'ano') return B.anoFundacao ? 'Desde ' + B.anoFundacao + ' · ' + Math.max(1, anoAtual() - B.anoFundacao) + ' anos de casa' : 'Não preenchido';
    if (k === 'clientes') return B.clientes ? fmtN(B.clientes) + '+ clientes' : 'Não preenchido';
    return '';
  }
  function folhaAberta() { return $('shBarb').classList.contains('is-on'); }
  // v80.1: com a folha aberta, só o álbum é redesenhado (redesenhar os campos apagava o que o barbeiro estava digitando)
  function desenhar() { cartaoInicio(); if (st.view === 'aj') secaoAjustes(); if (folhaAberta() && PASSOS[passo].k === 'album') corpo(); }

  /* ---------- folha passo a passo ---------- */
  function abrir(i) {
    if (!B) return carregar().then(function (b) { if (b) abrir(i); });
    passo = i != null ? i : Math.max(0, PASSOS.findIndex(function (p) { return falta(p.k); }));
    corpo(); P.abrirFolha('shBarb');
  }
  function corpo() {
    var p = PASSOS[passo], h = '';
    $('barbPasso').textContent = 'Etapa ' + (passo + 1) + ' de ' + PASSOS.length;
    $('barbT').textContent = p.t; $('barbD').textContent = p.d;
    $('barbPontos').innerHTML = PASSOS.map(function (x, i) { return '<button type="button" class="' + (i === passo ? 'is-on' : '') + (falta(x.k) ? '' : ' is-ok') + '" data-barb-ir="' + i + '" aria-label="' + esc(x.t) + '"></button>'; }).join('');
    if (p.k === 'frase') h = campo('Frase', '<input class="input" id="bFrase" maxlength="90" placeholder="Cada corte conta uma história" value="' + esc(B.frase) + '">');
    if (p.k === 'endereco') h = campo('Rua e número', '<input class="input" id="bEnd" maxlength="120" placeholder="Rua das Flores, 120 · Loja 3" value="' + esc(B.endereco) + '">') +
      campo('Bairro · cidade', '<input class="input" id="bBairro" maxlength="60" placeholder="Pituba · Salvador" value="' + esc(B.bairroCidade) + '">');
    if (p.k === 'whatsapp') h = campo('WhatsApp com DDD', '<input class="input" id="bZap" type="tel" inputmode="tel" maxlength="20" placeholder="(71) 98888-7777" value="' + esc(zapBonito(B.whatsapp)) + '">');
    if (p.k === 'ano') h = campo('Ano em que a barbearia abriu', '<input class="input" id="bAno" inputmode="numeric" maxlength="4" placeholder="' + (anoAtual() - 8) + '" value="' + esc(B.anoFundacao) + '">') + '<p class="barb-prev" id="bPrev"></p>';
    if (p.k === 'clientes') h = campo('Média de clientes já atendidos', '<input class="input" id="bCli" inputmode="numeric" maxlength="9" placeholder="12000" value="' + esc(B.clientes) + '">') + '<p class="barb-prev" id="bPrev"></p>';
    if (p.k === 'album') {
      h = '<div class="barb-album">' + B.album.map(function (a) {
        return '<figure data-n="' + a.n + '"><img src="' + esc(a.foto) + '" alt=""><button class="barb-rm" type="button" data-barb-rm="' + a.n + '" aria-label="Remover foto">×</button></figure>';
      }).join('') + (B.album.length < (B.albumMax || 6) ? '<button class="barb-add" type="button" data-barb-add>' + ico('<path d="M10 4v12M4 10h12"/>') + '<span>Adicionar</span></button>' : '') + '</div>' +
        '<p class="note">' + B.album.length + ' de ' + (B.albumMax || 6) + ' fotos. As fotos ficam leves sozinhas.</p>';
    }
    $('barbCorpo').innerHTML = h;
    var ult = passo === PASSOS.length - 1;
    $('barbSalvar').textContent = p.k === 'album' ? (ult ? 'Concluir' : 'Continuar') : (ult ? 'Salvar e concluir' : 'Salvar e continuar');
    $('barbPular').classList.toggle('hidden', ult);
    previa();
  }
  function campo(l, inp) { return '<label class="field"><span class="field-label">' + l + '</span>' + inp + '</label>'; }
  function previa() {
    var pv = $('bPrev'); if (!pv) return;
    if ($('bAno')) { var a = parseInt($('bAno').value, 10); pv.textContent = a >= 1900 && a <= anoAtual() ? 'No site: ' + Math.max(1, anoAtual() - a) + ' anos de casa' : ''; }
    if ($('bCli')) { var n = parseInt($('bCli').value.replace(/\D/g, ''), 10); pv.textContent = n > 0 ? 'No site: ' + fmtN(n) + (n >= 1000 ? '+' : '') + ' clientes atendidos' : ''; }
  }
  function lerPasso() {
    var k = PASSOS[passo].k;
    if (k === 'frase') return { frase: $('bFrase').value.trim() };
    if (k === 'endereco') return { endereco: $('bEnd').value.trim(), bairroCidade: $('bBairro').value.trim() };
    if (k === 'whatsapp') {
      var z = $('bZap').value.replace(/\D/g, '');
      if (z && !(z.length === 10 || z.length === 11 || ((z.length === 12 || z.length === 13) && z.indexOf('55') === 0))) throw new Error('Confira o número com DDD.');
      return { whatsapp: z };
    }
    if (k === 'ano') {
      var a = $('bAno').value.trim();
      if (a && !(+a >= 1900 && +a <= anoAtual())) throw new Error('Coloque um ano entre 1900 e ' + anoAtual() + '.');
      return { anoFundacao: a ? +a : '' };
    }
    if (k === 'clientes') { var n = $('bCli').value.replace(/\D/g, ''); return { clientes: n ? +n : '' }; }
    return null;
  }
  function avancar() {
    if (passo >= PASSOS.length - 1) {
      P.fecharFolhas();
      toast(B.progresso.feitos >= B.progresso.total ? 'Sua barbearia está 100% pronta no site!' : 'Salvo. Você termina o resto quando quiser.');
      return;
    }
    passo++; corpo();
  }
  function salvarPasso() {
    if (ocupado) return;
    var c;
    try { c = lerPasso(); } catch (e) { return toast(e.message); }
    if (!c) return avancar();
    ocupado = true; $('barbSalvar').disabled = true;
    DB.salvarBarbearia(c).then(function (b) { B = b; cartaoInicio(); if (st.view === 'aj') secaoAjustes(); avancar(); }, function (e) { toast(JC.msgErro(e)); })
      .then(function () { ocupado = false; $('barbSalvar').disabled = false; });
  }

  /* ---------- fotos do álbum: até 1280 px, webp leve ---------- */
  function reduzir(arq) {
    return new Promise(function (ok, falha) {
      var url = URL.createObjectURL(arq), img = new Image();
      img.onload = function () {
        var M = 1280, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, M / Math.max(w, h));
        var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        var q = .82, d;
        do { d = c.toDataURL('image/webp', q); if (d.indexOf('data:image/webp') !== 0) d = c.toDataURL('image/jpeg', q); q -= .12; } while (d.length > 400000 && q > .3);
        d.length <= 400000 ? ok(d) : falha(new Error('grande'));
      };
      img.onerror = function () { URL.revokeObjectURL(url); falha(new Error('img')); };
      img.src = url;
    });
  }
  function enviarFotos(arqs) {
    var livres = (B.albumMax || 6) - B.album.length;
    arqs = arqs.filter(function (a) { return /^image\//.test(a.type); }).slice(0, livres);
    if (!arqs.length) return;
    ocupado = true; toast('Enviando ' + arqs.length + (arqs.length === 1 ? ' foto…' : ' fotos…'));
    arqs.reduce(function (p, a) {
      return p.then(function () { return reduzir(a); }).then(function (d) { return DB.salvarFotoAlbum(d); }).then(function (b) { B = b; desenhar(); });
    }, Promise.resolve()).then(function () { toast('Fotos salvas no álbum'); }, function (e) { toast(e && e.message === 'img' ? 'Não deu para usar essa foto. Tente outra.' : JC.msgErro(e)); })
      .then(function () { ocupado = false; });
  }

  /* ---------- eventos ---------- */
  document.addEventListener('click', function (e) {
    var t;
    if (e.target.closest('[data-barb-abrir]')) return abrir();
    if ((t = e.target.closest('[data-barb-passo]'))) return abrir(+t.dataset.barbPasso);
    if ((t = e.target.closest('[data-barb-ir]'))) { passo = +t.dataset.barbIr; return corpo(); }
    if (e.target.closest('[data-barb-add]')) { if (!ocupado) { $('barbArq').value = ''; $('barbArq').click(); } return; }
    if ((t = e.target.closest('[data-barb-rm]'))) {
      if (ocupado || !confirm('Remover esta foto do álbum?')) return;
      ocupado = true;
      DB.removerFotoAlbum(+t.dataset.barbRm).then(function (b) { B = b; desenhar(); }, function (er) { toast(JC.msgErro(er)); }).then(function () { ocupado = false; });
    }
  });
  $('barbSalvar').addEventListener('click', salvarPasso);
  $('barbPular').addEventListener('click', function () { avancar(); });
  $('barbDepois').addEventListener('click', function () { P.fecharFolhas(); toast('Tudo bem. O progresso fica no Início para você terminar depois.'); });
  $('barbCorpo').addEventListener('input', previa);
  $('barbCorpo').addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); salvarPasso(); } });
  $('barbArq').addEventListener('change', function () { enviarFotos([].slice.call(this.files || [])); });

  /* ---------- liga no ciclo do painel ---------- */
  var antes = P.sempre, ultimaView = null, carregou = false;
  P.sempre = function () {
    if (antes) antes.apply(this, arguments);
    if (!st.autorizado) { carregou = false; B = null; var c = $('barbCard'); if (c) c.remove(); return; }
    if (!carregou) { carregou = true; carregar(); }
    else if (st.view !== ultimaView) desenhar();
    if (st.view === 'aj' && !$('secBarb')) secaoAjustes();
    ultimaView = st.view;
  };
  // outra aba/aparelho mudou algo: recarrega
  if (DB.aoMudar) DB.aoMudar(function () { if (st.autorizado && carregou && !ocupado && !folhaAberta()) carregar(); });
})();
