/* v62 · site-álbum da barbearia. Lê tudo do loja.config.js (window.LOJA):
   site.historia {titulo, texto, foto}, site.anos, site.clientes, site.album [{foto, legenda}],
   site.promo {dia:'ter', desconto:10}, site.combos (true), equipe, google {url, nota, total, avaliacoes:[{autor, foto, nota, texto, quando}]}.
   O que faltar usa os exemplos da demonstração. */
(function () {
  'use strict';
  var L = window.LOJA || {}, S = L.site || {}, $ = function (i) { return document.getElementById(i); };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var real = function (n) { return 'R$ ' + Number(n).toFixed(2).replace('.', ','); };
  var nome = L.nomeLoja || 'Sua Barbearia';
  document.title = nome;
  document.querySelectorAll('[data-loja]').forEach(function (el) {
    var k = el.getAttribute('data-loja');
    if (k === 'logo') { if (L.logo) el.src = L.logo; return; }
    var v = { nome: nome, slogan: L.slogan, bairro: L.bairroCidade, endereco: L.endereco }[k];
    if (v) el.textContent = v;
  });
  if (S.capa) $('heroImg').src = S.capa;
  if (S.frase) $('heroFrase').textContent = S.frase;
  $('ano').textContent = new Date().getFullYear();

  /* demonstração: o que o barbeiro salvou no painel da demo (fica no aparelho) */
  if (L.demo) { try { var bd = JSON.parse(localStorage.getItem('bt_demo_barbearia') || 'null'); if (bd) {
    if (bd.frase) { S.frase = bd.frase; $('heroFrase').textContent = bd.frase; }
    if (bd.anoFundacao) S.anos = Math.max(1, new Date().getFullYear() - bd.anoFundacao);
    if (bd.clientes) S.clientes = bd.clientes;
    if (bd.album && bd.album.length) S.album = bd.album.map(function (a) { return { foto: a.foto, legenda: a.legenda }; });
    if (bd.endereco) L.endereco = bd.endereco; if (bd.bairroCidade) L.bairroCidade = bd.bairroCidade; if (bd.whatsapp) L.whatsapp = bd.whatsapp;
    document.querySelectorAll('[data-loja="endereco"]').forEach(function (el) { if (L.endereco) el.textContent = L.endereco; });
    document.querySelectorAll('[data-loja="bairro"]').forEach(function (el) { if (L.bairroCidade) el.textContent = L.bairroCidade; });
  } } catch (e) {} }

  /* números (v80: loja real sem ano/clientes preenchidos não mostra número inventado) */
  var REAL = !!L.api;
  if (REAL && !S.anos) $('nAnos').parentNode.classList.add('hidden'); else $('nAnos').setAttribute('data-conta', S.anos || 8);
  if (REAL && !S.clientes) $('nClientes').parentNode.classList.add('hidden'); else $('nClientes').setAttribute('data-conta', S.clientes || 12000);
  if (S.anos === 1) $('nAnos').nextElementSibling.textContent = 'ano de casa';
  var G = L.google || {};
  $('nNota').textContent = String(G.nota || 4.9).replace('.', ',');

  /* história */
  var H = S.historia || {};
  $('histTit').textContent = H.titulo || 'Mais que um corte';
  $('histTx').textContent = H.texto || 'A ' + nome + ' nasceu para ser o lugar onde você chega, senta e sai outro. Atendimento sem pressa, toalha quente, navalha afiada e uma conversa boa.\n\nCada corte é feito com o mesmo cuidado do primeiro dia.';
  if (H.foto) $('histImg').src = H.foto;

  /* álbum */
  if (REAL && !(S.album && S.album.length) && !(L.galeria && L.galeria.length)) { $('album').classList.add('hidden'); }
  var album = (S.album && S.album.length ? S.album : (L.galeria && L.galeria.length ? L.galeria : [
    ['album/t2.webp', 'Na régua'], ['album/t1.webp', 'Acabamento'], ['album/t4.webp', 'Low fade'], ['album/t3.webp', 'Desenho e barba']
  ].map(function (f) { return { foto: 'img/' + f[0], legenda: f[1] }; }))).map(function (a) { return typeof a === 'string' ? { foto: a } : a; });
  $('albumGrid').innerHTML = album.map(function (a, i) {
    return '<figure data-i="' + i + '" style="--k:' + (i % 3) + '"><span class="alb-n">' + (i < 9 ? '0' : '') + (i + 1) + '</span><img src="' + esc(a.foto) + '" alt="' + esc(a.legenda || 'Trabalho da casa') + '" loading="lazy" decoding="async">' +
      (a.legenda ? '<figcaption>' + esc(a.legenda) + '</figcaption>' : '') + '</figure>';
  }).join('');
  var atual = 0, lb = $('lb');
  function abrir(i) { atual = (i + album.length) % album.length; $('lbImg').src = album[atual].foto; lb.classList.remove('hidden'); }
  $('albumGrid').addEventListener('click', function (e) { var f = e.target.closest('figure'); if (f) abrir(+f.dataset.i); });
  $('lbX').onclick = function () { lb.classList.add('hidden'); };
  $('lbP').onclick = function () { abrir(atual - 1); };
  $('lbN').onclick = function () { abrir(atual + 1); };
  lb.addEventListener('click', function (e) { if (e.target === lb) lb.classList.add('hidden'); });
  var tx0 = 0;
  lb.addEventListener('touchstart', function (e) { tx0 = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', function (e) { var d = e.changedTouches[0].clientX - tx0; if (Math.abs(d) > 50) abrir(atual + (d < 0 ? 1 : -1)); });
  document.addEventListener('keydown', function (e) { if (lb.classList.contains('hidden')) return; if (e.key === 'Escape') lb.classList.add('hidden'); if (e.key === 'ArrowRight') abrir(atual + 1); if (e.key === 'ArrowLeft') abrir(atual - 1); });

  /* preços: promoção do dia e economia dos combos */
  var svc = L.servicos || [], DIAS = { dom: 'domingo', seg: 'segunda', ter: 'terça', qua: 'quarta', qui: 'quinta', sex: 'sexta', sab: 'sábado' };
  var P = S.promo || { dia: 'ter', desconto: 10 };
  var hojeK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'][new Date().getDay()];
  if (P && P.dia && P.desconto) { $('promo').textContent = 'Toda ' + DIAS[P.dia] + ': ' + P.desconto + '% off em todos os serviços' + (hojeK === P.dia ? ' (é hoje!)' : '.'); $('promo').classList.remove('hidden'); }
  function precoDe(n) { var s = svc.filter(function (x) { return x.nome.toLowerCase() === n.trim().toLowerCase(); })[0]; return s ? s.preco : 0; }
  $('precos').innerHTML = svc.map(function (s, i) {
    var eco = 0;
    if (S.combos !== false && s.nome.indexOf('+') > 0) { var soma = s.nome.split('+').reduce(function (t, p) { return t + precoDe(p); }, 0); if (soma > s.preco) eco = soma - s.preco; }
    var promo = P && P.desconto && hojeK === P.dia ? s.preco * (1 - P.desconto / 100) : 0;
    return '<div class="st-preco" style="--k:' + (i % 2) + '">' + (s.foto ? '<img src="' + esc(s.foto) + '" alt="" loading="lazy">' : '') +
      '<div><b>' + esc(s.nome) + '</b><small>' + esc(s.descricao || '') + (s.minutos ? ' · ' + s.minutos + ' min' : '') + '</small>' + (eco ? '<span class="eco">economize ' + real(eco) + '</span>' : '') + '</div>' +
      '<span class="v">' + (promo ? '<s>' + real(s.preco) + '</s>' + real(promo) : real(s.preco)) + '</span></div>';
  }).join('');

  /* equipe */
  var eq = (L.equipe && L.equipe.length ? L.equipe : [{ nome: 'Léo', foto: 'img/equipe/b1.webp' }, { nome: 'Caio', foto: 'img/equipe/b2.webp' }, { nome: 'Davi', foto: 'img/equipe/b3.webp' }]);
  $('equipeGrid').innerHTML = eq.map(function (b, i) { return '<div class="st-eq" style="--k:' + i + '"><img src="' + esc(b.foto) + '" alt="' + esc(b.nome) + '" loading="lazy"><p>' + esc(b.nome) + '</p>' + (b.funcao ? '<small>' + esc(b.funcao) + '</small>' : '') + '</div>'; }).join('');

  /* avaliações do Google (preenchidas pela barbearia ou pela busca automática do Google) */
  var estrelas = function (n) { n = Math.round(n || 5); return '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n); };
  var revs = G.avaliacoes && G.avaliacoes.length ? G.avaliacoes : [
    { autor: 'Rafael S.', nota: 5, quando: 'há 2 semanas', texto: 'Melhor degradê que já fiz. Ambiente top e atendimento pontual.' },
    { autor: 'Bruno M.', nota: 5, quando: 'há 1 mês', texto: 'Barba na toalha quente impecável. Agendei pelo site em um minuto.' },
    { autor: 'Thiago L.', nota: 5, quando: 'há 3 semanas', texto: 'Levo meu filho sempre, paciência total com criança.' }
  ];
  var GS = window.GSTYLE;
  $('gNota').innerHTML = GS.resumo(G.nota || 4.9, G.total || 120, true);
  $('revs').innerHTML = revs.map(function (r, i) { return '<article class="st-rev gs-card" style="--k:' + i + '">' + GS.card(r, true) + '</article>'; }).join('');
  Array.prototype.forEach.call($('revs').querySelectorAll('.gs-card'), function (el, i) {
    el.querySelector('b').textContent = revs[i].autor || 'Cliente'; var p = el.querySelector('.gs-txt'); if (p) p.textContent = revs[i].texto || '';
  });
  var busca = encodeURIComponent(L.mapa || (nome + ' ' + (L.endereco || '') + ' ' + (L.bairroCidade || '')).replace(/·/g, '-'));
  $('gLink').href = G.url || 'https://www.google.com/maps/search/?api=1&query=' + busca;

  /* mapa ao vivo, rota, horários, contatos */
  var lugar = L.mapa || ((L.endereco || '') + ', ' + (L.bairroCidade || '')).replace(/·/g, '-');
  if (L.coords) {   // mapa ao vivo (OpenStreetMap aceita ser embutido; o do Google bloqueia sem chave)
    var la = L.coords[0], lo = L.coords[1], dd = 0.004;
    $('mapa').src = 'https://www.openstreetmap.org/export/embed.html?bbox=' + (lo - dd) + '%2C' + (la - dd) + '%2C' + (lo + dd) + '%2C' + (la + dd) + '&layer=mapnik&marker=' + la + '%2C' + lo;
  } else $('mapa').src = 'https://maps.google.com/maps?q=' + encodeURIComponent(lugar) + '&t=m&z=16&ie=UTF8&iwloc=&output=embed';
  $('rota').href = 'https://www.google.com/maps/dir/?api=1&destination=' + busca;
  if (L.instagram) $('insta').href = 'https://instagram.com/' + L.instagram; else $('insta').classList.add('hidden');
  if (L.whatsapp) $('zap').href = 'https://wa.me/' + L.whatsapp + '?text=' + encodeURIComponent('Olá! Vim pelo site da ' + nome + '.'); else $('zap').classList.add('hidden');
  var h = L.horario || {};
  // rodapé: mesmos contatos da página
  $('fimRota').href = $('rota').href;
  if (L.whatsapp) $('fimZap').href = $('zap').href; else $('fimZap').classList.add('hidden');
  if (L.instagram) $('fimInsta').href = $('insta').href; else $('fimInsta').classList.add('hidden');
  $('fimHoje').textContent = h[hojeK] ? 'Hoje: ' + h[hojeK][0] + ' às ' + h[hojeK][1] : 'Hoje: fechado';
  $('horarios').innerHTML = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'].map(function (k) {
    var c = k === hojeK ? ' class="hoje"' : '';
    return '<span' + c + '>' + DIAS[k][0].toUpperCase() + DIAS[k].slice(1) + '</span><span' + c + '>' + (h[k] ? h[k][0] + ' às ' + h[k][1] : 'Fechado') + '</span>';
  }).join('');

  /* topo muda de cor ao rolar + leve profundidade na capa */
  // v81: topo some ao descer e volta ao subir; barra de progresso; botão de voltar ao topo
  var nav = $('nav'), bg = document.querySelector('.st-hero-bg'), reduz = matchMedia('(prefers-reduced-motion: reduce)').matches, tic = false, yAnt = 0, prog = $('prog'), sobe = $('sobe');
  function rolou() {
    var y = scrollY, alto = document.documentElement.scrollHeight - innerHeight;
    nav.classList.toggle('sol', y > innerHeight * 0.7);
    if (Math.abs(y - yAnt) > 6) { nav.classList.toggle('some', y > yAnt && y > innerHeight * 0.9); yAnt = y; }
    prog.style.transform = 'scaleX(' + (alto > 0 ? Math.min(1, y / alto) : 0) + ')';
    sobe.classList.toggle('on', y > innerHeight * 1.5);
    if (!reduz && y < innerHeight) bg.style.transform = 'translateY(' + y * 0.35 + 'px)';
    tic = false;
  }
  addEventListener('scroll', function () { if (tic) return; tic = true; requestAnimationFrame(rolou); }, { passive: true });
  rolou();
  sobe.addEventListener('click', function () { scrollTo({ top: 0, behavior: reduz ? 'auto' : 'smooth' }); });
  // logo e links internos: rolagem suave que desconta o topo fixo
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href^="#"]'); if (!a) return;
    var id = a.getAttribute('href').slice(1), alvo = id === 'topo' ? null : document.getElementById(id);
    if (id && id !== 'topo' && !alvo) return;
    e.preventDefault();
    scrollTo({ top: alvo ? alvo.getBoundingClientRect().top + scrollY - 64 : 0, behavior: reduz ? 'auto' : 'smooth' });
    if (history.replaceState) history.replaceState(null, '', id === 'topo' ? location.pathname + location.search : '#' + id);
  });

  /* animações ao rolar + números contando */
  function conta(el) {
    var alvo = +el.getAttribute('data-conta'), t0 = performance.now();
    (function f(t) { var p = Math.min(1, (t - t0) / 1600), v = Math.round(alvo * (1 - Math.pow(1 - p, 3))); el.textContent = v.toLocaleString('pt-BR') + (alvo >= 1000 && p === 1 ? '+' : ''); if (p < 1) requestAnimationFrame(f); })(t0);
  }
  var alvos = document.querySelectorAll('.a-up,.a-left,.a-right,.a-zoom,.st-album figure,.st-preco,.st-eq,.st-rev,.st-fim,[data-conta]');
  if (!('IntersectionObserver' in window) || reduz) { alvos.forEach(function (e) { e.classList.add('vis'); }); document.querySelectorAll('[data-conta]').forEach(function (e) { e.textContent = (+e.getAttribute('data-conta')).toLocaleString('pt-BR'); }); return; }
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (!e.isIntersecting) return; var el = e.target; el.classList.add('vis'); if (el.hasAttribute('data-conta')) conta(el); io.unobserve(el); });
  }, { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });
  alvos.forEach(function (e) { io.observe(e); });
})();

/* v70 · letras animadas: entram uma a uma na capa e nos títulos ao rolar (roda mesmo com "reduzir animações" do celular) */
(function () {
  var sel = '.st-h1,.st-slogan,.st-h2,.st-kicker';
  var els = [].slice.call(document.querySelectorAll(sel));
  function quebra(el) {
    if (el.dataset.letras) return; el.dataset.letras = '1';
    var txt = el.textContent, i = 0; el.setAttribute('aria-label', txt); el.textContent = '';
    txt.split(/(\s+)/).forEach(function (w) {
      if (/^\s+$/.test(w)) { var sp = document.createElement('span'); sp.className = 'lt-sp'; sp.textContent = '\u00a0'; el.appendChild(sp); return; }
      var pal = document.createElement('span'); pal.className = 'lt-w'; pal.setAttribute('aria-hidden', 'true');
      w.split('').forEach(function (c) { var s = document.createElement('span'); s.className = 'lt'; s.textContent = c; s.style.setProperty('--n', i++); pal.appendChild(s); });
      el.appendChild(pal);
    });
    el.classList.add('lt-on');
  }
  function vai() {
    els.forEach(quebra);
    var hero = document.querySelector('.st-hero');
    setTimeout(function () { (hero ? hero.querySelectorAll('.lt-on') : []).forEach(function (e) { e.classList.add('lt-vis'); }); }, 1000);
    if (!('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('lt-vis'); }); return; }
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('lt-vis'); io.unobserve(e.target); } }); }, { threshold: 0.3 });
    els.forEach(function (e) { if (!hero || !hero.contains(e)) io.observe(e); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(vai, 60); }); else setTimeout(vai, 60);
})();
