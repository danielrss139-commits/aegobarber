/* AEGO Barber · tema de Natal da tela inicial
   Liga sozinho de 1/12 a 6/1. ?natal=1 força, ?natal=0 desliga.
   Neve em canvas (leve, pausa com a aba escondida), varal de luzinhas, gorro e bolinhas.
   Respeita "reduzir movimento" (sem neve, luzes paradas). */
(function () {
  'use strict';
  var q = (location.search.match(/[?&]natal=(\d)/) || [])[1];
  var d = new Date(), m = d.getMonth(), dia = d.getDate();
  var epoca = (m === 11) || (m === 0 && dia <= 6);
  if (q === '0' || (!epoca && q !== '1')) return;
  var calmo = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.classList.add('natal');

  function iniciar() {
    /* selo "Boas festas" acima do título */
    var intro = document.querySelector('.intro');
    if (intro) {
      var f = document.createElement('div'); f.className = 'festas vidro';
      f.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1l1.6 3.3 3.6.5-2.6 2.5.6 3.6L8 9.2l-3.2 1.7.6-3.6L2.8 4.8l3.6-.5z" fill="#d8282f"/></svg>Boas festas da AEGO';
      intro.insertBefore(f, intro.firstChild);
    }
    /* bolinhas penduradas na foto */
    var capa = document.querySelector('.capa');
    if (capa) {
      var b = document.createElement('div'); b.className = 'bolas'; b.setAttribute('aria-hidden', 'true');
      [['#d8282f', 34, '0s'], ['#c9a24a', 56, '-.9s'], ['#2f6fd6', 26, '-1.6s']].forEach(function (x) {
        var s = document.createElement('span'); s.className = 'bola';
        s.style.setProperty('--c', x[0]); s.style.setProperty('--h', x[1] + 'px'); s.style.setProperty('--d', x[2]);
        b.appendChild(s);
      });
      capa.appendChild(b);
    }
    varal();
    if (!calmo) neve();
  }

  /* ---------- varal de luzinhas ---------- */
  function varal() {
    var v = document.createElement('div'); v.className = 'varal'; v.setAttribute('aria-hidden', 'true');
    document.body.appendChild(v);
    var cores = ['#ff4d4f', '#ffd166', '#4ade80', '#60a5fa', '#f472b6'];
    function montar() {
      var w = window.innerWidth, passo = w < 500 ? 38 : 48, n = Math.ceil(w / passo) + 1, seg = passo, ond = 9;
      var path = 'M0 6';
      for (var i = 0; i < n; i++) path += ' Q' + (i * seg + seg / 2) + ' ' + (6 + ond * 2) + ' ' + ((i + 1) * seg) + ' 6';
      var html = '<svg class="fio" viewBox="0 0 ' + w + ' 44" preserveAspectRatio="none"><path d="' + path + '" fill="none" stroke="rgba(80,90,110,.55)" stroke-width="1.4"/></svg>';
      for (var j = 0; j < n; j++) {
        var x = j * seg + seg / 2, y = 6 + ond; // ponto mais baixo de cada curva
        html += '<span class="lamp" style="left:' + x + 'px;top:' + (y + 3) + 'px;--c:' + cores[j % cores.length] +
          ';--d:' + (-(j * 0.37) % 1.6).toFixed(2) + 's;--d2:' + (-(j * 0.53) % 3.2).toFixed(2) + 's"></span>';
      }
      v.innerHTML = html;
    }
    montar();
    var t; window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(montar, 150); });
  }

  /* ---------- neve ---------- */
  function neve() {
    var c = document.createElement('canvas'); c.id = 'neve'; c.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(c, document.body.firstChild.nextSibling);
    var x = c.getContext('2d'), W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2), flocos = [], ativo = true, ult = 0;
    function tam() {
      W = window.innerWidth; H = window.innerHeight;
      c.width = W * dpr; c.height = H * dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0);
      var alvo = Math.round(Math.min(110, W * H / 9000));
      while (flocos.length < alvo) flocos.push(novo(true));
      flocos.length = alvo;
    }
    function novo(qualquer) {
      var r = Math.random() * 2.8 + 1.2;
      return { x: Math.random() * W, y: qualquer ? Math.random() * H : -10, r: r, v: 0.35 + r * 0.22, f: Math.random() * 6.28, a: 0.55 + Math.random() * 0.4 };
    }
    function quadro(t) {
      if (!ativo) return;
      var dt = ult ? Math.min(48, t - ult) / 16.7 : 1; ult = t;
      x.clearRect(0, 0, W, H);
      for (var i = 0; i < flocos.length; i++) {
        var p = flocos[i];
        p.f += 0.012 * dt; p.y += p.v * dt; p.x += Math.sin(p.f) * 0.45 * dt;
        if (p.y > H + 10) { flocos[i] = novo(false); continue; }
        // floco branco com contorno azul-acinzentado suave (aparece no fundo claro)
        x.beginPath(); x.arc(p.x, p.y, p.r + 0.9, 0, 6.283);
        x.fillStyle = 'rgba(110,140,195,' + (p.a * 0.45).toFixed(3) + ')'; x.fill();
        x.beginPath(); x.arc(p.x, p.y, p.r, 0, 6.283);
        x.fillStyle = 'rgba(255,255,255,' + p.a.toFixed(3) + ')'; x.fill();
      }
      requestAnimationFrame(quadro);
    }
    tam(); window.addEventListener('resize', tam);
    document.addEventListener('visibilitychange', function () {
      var vis = !document.hidden;
      if (vis && !ativo) { ativo = true; ult = 0; requestAnimationFrame(quadro); } else if (!vis) ativo = false;
    });
    requestAnimationFrame(quadro);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
