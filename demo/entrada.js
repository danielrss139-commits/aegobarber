/* AEGO Barber · v54 · ENTRADA ANIMADA (site e app, cliente e barbearia)
   Mesma coreografia da abertura do AEGO Patrimônio (repo Patrimonio-, "#intro"):
     0,05–0,77 s  o contorno do escudo AEGO se desenha (stroke-dashoffset 1 → 0)
     0,58–0,96 s  o escudo se preenche (fill-opacity 0 → 1) e o traço some
     0,55–1,17 s  o nome entra com o espaçamento entre letras fechando (1,1em → .46em) e o desfoque sumindo
     0,78–1,53 s  um brilho atravessa a tela (começa e termina fora da tela, também em celular alto)
     0,90–1,40 s  a linha de baixo aparece
     1,25–1,63 s  a tela sai: some e cresce 4% (o miolo encolhe 6%) e a página aparece por baixo
   Troca só as cores e os textos para o tema AEGO Barber: fundo #acaaa6 (= background_color dos manifests, sem salto
   depois do splash do Android), escudo e letras em grafite.
   - 1x por sessão em cada tipo de página (no app instalado: 1x por abertura do app). Toque/tecla pula.
   - "Reduzir movimento": não aparece. ?entrada=1 força (pré-visualização / testes).
   - Script síncrono no <head> (antes de pintar): a página nunca aparece e some de novo.
   - Teto de segurança: se algo falhar, a tela sai sozinha em 2,4 s; nunca prende a página. */
(function (w, d) {
  'use strict';
  var html = d.documentElement;
  var tipo = html.getAttribute('data-intro') || html.getAttribute('data-entrada') || 'site';
  var q = w.location.search.slice(1);
  var forca = /(?:^|&)(?:entrada|splash)=1(?:&|$)/.test(q);
  var reduz = !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var chave = 'aego_entrada_' + tipo;
  try {
    var sempre = html.getAttribute('data-sempre') === '1';   // site-álbum: abertura toda vez que abre
    if (!forca && (reduz || (!sempre && sessionStorage.getItem(chave)))) return;
    sessionStorage.setItem(chave, '1');
    sessionStorage.setItem('bt_intro_' + tipo, '1');   // abertura antiga (comum.js) não roda por cima
  } catch (e) { if (!forca) return; }

  var L = w.LOJA || {};
  var nome = 'AEGO', sub = 'Barber';
  if (tipo === 'cliente') { nome = String(L.nomeLoja || L.nome || 'AEGO').trim().slice(0, 40) || 'AEGO'; sub = 'Agendamento online'; }
  else if (tipo === 'site-loja') { nome = String(L.nomeLoja || L.nome || 'AEGO').trim().slice(0, 40) || 'AEGO'; sub = L.bairroCidade || 'Barbearia'; }
  else if (tipo === 'painel') sub = 'Painel do barbeiro';
  else if (tipo === 'dono') sub = 'Painel do dono';
  var logoLoja = L.logo === 'logo-loja.png';   // barbearia com logo própria (servidor): mostra a dela

  var css = '#aegoEntrada{position:fixed;inset:0;z-index:2147483600;background:#acaaa6;display:grid;place-items:center;overflow:hidden;cursor:pointer;' +
      '-webkit-tap-highlight-color:transparent;transition:opacity .38s ease,transform .38s ease,visibility .38s}' +
    '#aegoEntrada.out{opacity:0;visibility:hidden;transform:scale(1.04);pointer-events:none}' +
    '#aegoEntrada .ia{display:flex;flex-direction:column;align-items:center;max-width:92vw;transition:transform .38s ease}' +
    '#aegoEntrada.out .ia{transform:scale(.94)}' +
    '#aegoEntrada .is{width:96px;height:102px;overflow:visible;display:block}' +
    '#aegoEntrada .ip{fill:#1d1d1f;fill-opacity:0;stroke:#1d1d1f;stroke-width:.7;stroke-dasharray:1;stroke-dashoffset:1;' +
      'animation:aeDraw .72s cubic-bezier(.6,0,.25,1) .05s forwards,aeFill .38s ease .58s forwards}' +
    '#aegoEntrada .il{width:auto;height:104px;max-width:60vw;object-fit:contain;display:block;animation:aeMk .72s cubic-bezier(.2,.8,.2,1) .05s both}' +
    '#aegoEntrada .isw{position:absolute;top:-25%;bottom:-25%;left:0;width:42%;pointer-events:none;' +
      'background:linear-gradient(90deg,transparent,rgba(255,255,255,.24) 50%,transparent);transform:translateX(-210%) skewX(-16deg);' +
      'animation:aeSw .75s cubic-bezier(.4,0,.2,1) .78s both}' +
    '#aegoEntrada .iw{margin-top:26px;font:200 20px/1.2 "Hanken Grotesk",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1d1d1f;' +
      'letter-spacing:.46em;padding-left:.46em;text-transform:uppercase;white-space:nowrap;max-width:92vw;overflow:hidden;text-overflow:ellipsis;' +
      'animation:aeWr .62s cubic-bezier(.2,.8,.2,1) .55s both}' +
    '#aegoEntrada .is2{margin-top:10px;font:500 10px/1.3 "Hanken Grotesk",system-ui,sans-serif;letter-spacing:.32em;padding-left:.32em;' +
      'text-transform:uppercase;color:#4a4844;animation:aeTs .5s ease .9s both}' +
    '@keyframes aeDraw{to{stroke-dashoffset:0}}' +
    '@keyframes aeFill{to{fill-opacity:1;stroke-opacity:0}}' +
    '@keyframes aeMk{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:none}}' +
    '@keyframes aeSw{from{transform:translateX(-210%) skewX(-16deg)}to{transform:translateX(460%) skewX(-16deg)}}' +
    '@keyframes aeWr{from{opacity:0;letter-spacing:1.1em;padding-left:1.1em;filter:blur(6px)}to{opacity:1;letter-spacing:.46em;padding-left:.46em;filter:none}}' +
    '@keyframes aeTs{from{opacity:0}to{opacity:1}}' +
    'html.aego-entrando body{overflow:hidden}';
  var est = d.createElement('style'); est.id = 'aegoEntradaCss'; est.textContent = css;
  (d.head || html).appendChild(est);

  var el = d.createElement('div');
  el.id = 'aegoEntrada'; el.setAttribute('aria-hidden', 'true');
  var marca = logoLoja ? '<img class="il" src="logo-loja.png" alt="" decoding="async">'
    : '<svg class="is" viewBox="-1 -1 142.3 150.3" aria-hidden="true"><path class="ip" pathLength="1" fill-rule="evenodd" d="M70.0 148.3C69.7 148.2 68.9 147.7 67.0 146.6C64.5 144.9 63.4 144.3 61.2 143.1C58.1 141.4 53.7 138.8 48.0 135.3C47.3 134.8 46.1 134.1 45.4 133.7C43.9 132.9 43.8 132.9 43.7 132.5C43.7 132.3 43.8 132.1 44.0 131.8C45.0 130.6 45.9 129.4 46.2 128.9C47.3 127.2 48.7 124.3 49.1 122.8C49.2 122.4 49.4 121.7 49.6 121.3C50.0 119.9 50.4 116.8 50.4 114.7C50.4 112.9 50.1 109.6 49.9 108.5C49.8 107.7 49.6 103.2 49.6 102.2C49.7 101.8 49.8 101.0 49.9 100.5C50.0 99.9 50.2 99.0 50.2 98.5C50.4 97.4 50.7 96.5 51.7 94.5C52.4 92.9 52.8 92.5 53.5 92.8C53.8 93.0 54.0 93.4 54.3 94.5C54.9 96.9 55.9 99.6 56.9 100.8C57.9 102.1 59.2 103.1 60.5 103.3C60.8 103.4 62.0 103.4 63.0 103.5C64.8 103.6 65.2 103.6 66.5 103.9C68.3 104.4 69.0 104.5 69.7 104.3C71.4 103.8 72.4 102.4 73.2 99.3C73.5 98.2 74.6 94.9 75.3 92.6C76.3 89.8 77.8 86.4 78.8 84.9C79.6 83.7 81.2 81.8 82.3 80.8C83.9 79.3 84.3 78.9 84.6 78.2C84.9 77.6 84.9 77.6 84.9 76.2C84.9 75.4 84.8 74.1 84.7 73.2C84.5 70.7 84.3 66.0 84.4 65.6C84.5 65.4 84.6 65.1 84.7 65.0C85.0 64.9 88.4 64.3 90.5 64.0C91.3 64.0 92.3 63.8 92.7 63.7C93.1 63.6 94.1 63.4 95.0 63.3C98.9 62.6 102.6 61.2 106.1 59.1C108.7 57.5 111.3 55.0 111.0 54.3C110.9 53.9 110.7 53.9 108.8 54.8C106.5 55.8 103.0 56.8 101.0 57.0C99.4 57.2 95.3 57.2 93.8 57.0C91.6 56.6 89.6 56.0 87.2 54.9C83.7 53.4 83.0 52.9 78.4 49.5C73.8 46.1 73.2 45.7 71.3 44.5C68.3 42.6 67.1 42.0 65.4 41.5C64.9 41.4 64.0 41.1 63.5 40.9C61.7 40.3 57.2 39.9 51.7 39.7C48.2 39.6 47.5 39.6 44.4 39.3C42.3 39.2 40.8 39.1 39.2 38.9C38.7 38.8 37.5 38.8 36.5 38.7C35.6 38.6 34.2 38.5 33.3 38.4C32.4 38.4 30.4 38.2 28.8 38.1C27.2 37.9 24.3 37.7 22.4 37.5C20.5 37.3 18.4 37.2 17.7 37.1C15.5 37.0 11.4 37.4 9.3 38.0C8.8 38.1 7.7 38.3 7.0 38.5C5.3 38.9 4.0 39.3 2.3 39.9C0.8 40.5 0.6 40.5 0.3 40.1L0.1 39.9L0.1 21.1C0.1 10.7 0.1 1.9 0.1 1.4C0.2 0.8 0.3 0.6 0.5 0.4L0.8 0.1L3.1 0.1C4.4 0.1 35.6 0.0 72.5 0.0C126.7 0.0 139.5 0.0 139.7 0.1C139.8 0.2 140.0 0.4 140.1 0.6C140.3 1.0 140.3 2.2 140.3 37.5C140.3 73.8 140.3 74.0 140.1 76.0C139.7 80.6 139.4 82.5 139.1 83.6C138.9 84.2 138.7 85.1 138.6 85.7C138.5 86.4 138.3 87.4 137.9 88.7C137.5 89.7 137.0 91.3 136.7 92.2C135.5 96.0 134.3 98.7 131.9 102.8C131.0 104.2 128.0 108.7 126.9 110.1C124.5 113.1 121.5 116.2 118.1 118.9C113.8 122.4 113.0 123.0 108.9 125.3C108.0 125.8 106.3 126.8 105.1 127.5C103.9 128.3 102.5 129.1 101.9 129.4C101.3 129.8 100.4 130.3 99.8 130.7C99.2 131.1 98.2 131.7 97.5 132.0C96.9 132.4 96.0 132.9 95.7 133.1C95.3 133.4 94.5 133.8 94.0 134.1C93.5 134.4 92.3 135.1 91.4 135.7C89.2 137.1 89.0 137.2 88.0 137.8C86.5 138.6 85.3 139.3 83.2 140.6C82.2 141.3 80.2 142.5 78.8 143.2C77.5 144.0 75.9 145.0 75.2 145.4C74.5 145.9 73.6 146.5 73.2 146.7C72.9 146.9 72.3 147.3 72.0 147.5C71.0 148.3 70.6 148.4 70.0 148.3ZM116.5 25.2C119.2 25.1 120.2 24.9 121.4 24.3C123.2 23.4 124.3 21.5 124.3 19.4C124.3 17.7 123.8 16.4 122.8 15.5C122.0 14.7 121.5 14.4 120.4 14.2C118.7 13.7 117.6 13.7 113.7 13.7L110.2 13.8L108.8 14.1C107.1 14.6 106.1 15.0 105.5 15.7C104.4 16.8 104.0 17.9 104.0 19.6C104.0 20.8 104.1 21.3 104.5 22.1C105.2 23.5 106.6 24.4 108.4 24.9C110.2 25.3 110.1 25.3 116.5 25.2ZM18.4 25.1C18.9 25.0 19.4 24.5 19.8 24.0C20.1 23.5 20.8 22.7 21.0 22.6C21.5 22.3 22.0 22.3 23.1 22.5C24.0 22.6 24.7 22.6 26.6 22.5C27.9 22.5 29.3 22.5 29.7 22.5C30.8 22.5 31.2 22.7 32.3 24.2C32.9 24.9 33.1 25.0 34.0 25.1C35.0 25.1 35.3 25.0 35.4 24.5C35.4 24.3 35.3 24.1 34.8 23.5C34.2 22.9 33.6 22.1 31.7 19.2C30.4 17.4 27.7 14.2 27.3 14.0C27.1 13.9 26.6 13.9 26.0 13.9C24.8 13.9 24.3 14.1 23.8 14.7C22.1 16.8 19.7 19.9 18.1 21.9C17.6 22.6 17.0 23.4 16.7 23.7C16.2 24.3 16.1 24.8 16.6 25.0C16.9 25.2 17.9 25.2 18.4 25.1ZM62.0 25.0C62.7 24.7 62.8 23.3 62.1 23.1C62.0 23.0 59.2 23.0 55.8 23.0C50.2 22.9 49.7 22.9 49.4 22.8C48.9 22.4 48.8 21.6 49.1 21.0C49.4 20.4 49.4 20.4 55.3 20.4C58.2 20.4 60.8 20.4 61.0 20.3C61.5 20.2 61.8 19.9 61.8 19.3C61.8 18.7 61.5 18.4 60.9 18.2C60.7 18.2 58.1 18.2 55.1 18.2C51.0 18.3 49.6 18.3 49.4 18.2C48.6 17.8 48.7 16.2 49.5 15.9C49.6 15.9 52.1 15.8 55.7 15.9C62.1 15.9 62.1 15.9 62.4 15.4C62.8 14.7 62.3 13.8 61.6 13.8C60.8 13.8 51.4 13.8 49.3 13.9C47.8 13.9 46.8 13.9 46.7 14.0C46.2 14.3 46.2 14.3 46.2 19.4C46.2 22.0 46.2 24.2 46.2 24.4C46.2 24.6 46.7 25.1 47.0 25.1C47.8 25.2 61.8 25.1 62.0 25.0ZM86.9 25.1C89.7 25.0 91.5 24.7 92.2 24.3C92.8 23.9 92.9 23.6 93.0 21.3L93.0 19.3L92.8 19.1C92.7 18.9 92.4 18.8 92.2 18.7C91.6 18.6 84.4 18.7 84.1 18.9C83.6 19.1 83.4 19.9 83.8 20.2C84.2 20.6 84.7 20.6 87.2 20.6C89.2 20.6 89.3 20.6 89.6 20.8C90.1 21.2 90.1 22.1 89.5 22.5C88.8 23.0 86.2 23.3 82.6 23.2C79.6 23.1 78.5 22.8 77.5 21.9C76.8 21.3 76.5 20.6 76.4 19.6C76.3 17.7 77.5 16.3 79.6 15.8C80.6 15.6 83.9 15.5 86.3 15.7C88.6 15.8 88.8 15.9 89.7 16.4C90.2 16.7 90.4 16.8 90.8 16.8C91.9 16.8 92.5 16.5 92.5 15.8C92.5 14.8 91.3 14.1 89.0 13.9C87.7 13.8 81.3 13.8 79.9 13.9C76.4 14.2 74.1 15.8 73.8 18.3C73.6 19.7 73.7 21.1 74.0 21.8C74.8 23.5 75.9 24.3 78.1 24.8C78.9 25.0 79.5 25.0 81.8 25.1C83.2 25.1 84.6 25.1 84.8 25.1C85.1 25.1 86.0 25.1 86.9 25.1ZM111.2 23.1C109.9 23.0 109.2 22.8 108.4 22.3C107.3 21.6 106.8 20.6 106.8 19.5C106.8 17.9 107.7 16.6 109.3 16.0C110.4 15.6 116.9 15.5 118.6 15.9C121.0 16.5 122.2 18.9 121.3 20.9C120.8 22.0 119.9 22.6 118.6 23.0C117.9 23.1 113.1 23.2 111.2 23.1ZM22.9 20.9C22.6 20.8 22.5 20.4 22.7 20.0C22.8 19.6 24.9 16.8 25.2 16.5C25.8 16.1 26.3 16.3 27.0 17.4C27.2 17.7 27.7 18.3 28.0 18.7C29.0 19.9 29.1 20.2 28.6 20.6C28.4 20.8 28.3 20.8 26.5 20.8C25.4 20.8 24.3 20.8 24.0 20.9C23.4 21.0 23.2 21.0 22.9 20.9Z"/></svg>';
  el.innerHTML = '<i class="isw"></i><div class="ia">' + marca + '<div class="iw"></div><div class="is2"></div></div>';
  var iw = el.querySelector('.iw');
  iw.textContent = nome;
  if (nome.length > 12) iw.style.fontSize = (nome.length > 24 ? 13 : nome.length > 18 ? 15 : 17) + 'px';
  el.querySelector('.is2').textContent = sub;
  html.appendChild(el);
  html.classList.add('aego-entrando', 'intro-v54');

  var feito = false, t0 = Date.now();
  function sair() {
    if (feito) return; feito = true;
    html.classList.remove('aego-entrando');
    html.classList.remove('intro');   // libera as entradas da página (html.intro pausa .rise)
    el.classList.add('out');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); if (est.parentNode) est.parentNode.removeChild(est); }, 420);
    try { w.dispatchEvent(new CustomEvent('aego:entrada-fim')); } catch (e) {}
  }
  el.addEventListener('click', sair);
  el.addEventListener('touchstart', sair, { passive: true });
  w.addEventListener('keydown', sair, { once: true });
  // como no Patrimônio: sai aos 1,25 s (a página já carregou por baixo); teto de segurança 2,4 s
  setTimeout(sair, 1250);
  setTimeout(sair, 2400);
  w.__aegoEntrada = { sair: sair, t0: t0, tipo: tipo, nome: nome };
})(window, document);
