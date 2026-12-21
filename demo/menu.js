/* v77 · menu de 3 traços no topo (instalar app, conhecer a barbearia, ajuda) */
(function (d) {
  function vai() {
    if (!d.body.classList.contains('pg-cliente')) return;
    var inst = d.getElementById('axInstalar'), sobre = d.querySelector('.hz-sobre');
    var bt = d.createElement('button'); bt.type = 'button'; bt.className = 'mn-bt'; bt.setAttribute('aria-label', 'Menu'); bt.setAttribute('aria-expanded', 'false');
    bt.innerHTML = '<i></i><i></i><i></i>';
    var mn = d.createElement('nav'); mn.className = 'mn-box'; mn.setAttribute('aria-label', 'Menu');
    var L = (window.JC && window.JC.loja) || {}, nome = L.nome || 'barbearia';
    var lugar = encodeURIComponent((L.mapa || ((L.endereco || '') + ', ' + (L.bairroCidade || '')) || nome).replace(/·/g, '-'));
    var zapLoja = String(L.whatsapp || '').replace(/\D/g, ''); if (zapLoja && zapLoja.indexOf('55') !== 0) zapLoja = '55' + zapLoja;
    var itens = [
      ['Conheça a barbearia', 'site.html'],
      ['Avaliar', '#avaliacoes', function (e) { e.preventDefault(); fecha(); var s = d.getElementById('avaliacoes'); if (s) s.scrollIntoView({ behavior: 'smooth' }); }],
      ['Abrir no mapa', 'https://www.google.com/maps/search/?api=1&query=' + lugar, null, true],
      zapLoja ? ['Falar com a barbearia', 'https://wa.me/' + zapLoja, null, true] : null,
      inst ? ['Instalar app', '#', function (e) { e.preventDefault(); fecha(); inst.click(); }] : null,
      ['Ajuda', '/ajuda.html'],
      ['Falar com o desenvolvedor', 'https://wa.me/' + (L.suporteZap || '5571983901535') + '?text=' + encodeURIComponent('Olá, AEGO! Vim pela agenda da ' + nome + '.'), null, true]
    ];
    itens.forEach(function (x) {
      if (!x) return; var a = d.createElement('a'); a.href = x[1]; a.textContent = x[0]; if (x[2]) a.addEventListener('click', x[2]); if (x[3]) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } mn.appendChild(a);
    });
    function fecha() { mn.classList.remove('on'); bt.classList.remove('on'); bt.setAttribute('aria-expanded', 'false'); }
    bt.addEventListener('click', function (e) { e.stopPropagation(); var on = !mn.classList.contains('on'); mn.classList.toggle('on', on); bt.classList.toggle('on', on); bt.setAttribute('aria-expanded', on); });
    d.addEventListener('click', function (e) { if (!mn.contains(e.target)) fecha(); });
    var capa = d.querySelector('.hz-capa') || d.body; capa.appendChild(bt); capa.appendChild(mn);
    if (inst) inst.classList.add('mn-oculto'); if (sobre) sobre.classList.add('mn-oculto');
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', vai); else setTimeout(vai, 0);
})(document);
