/* v75 · avaliações no estilo Google: avatar colorido, estrelas amarelas, "há X dias" */
(function () {
  var CORES = ['#1a73e8', '#d93025', '#188038', '#e37400', '#8e24aa', '#00897b', '#c5221f', '#3949ab'];
  function cor(n) { var h = 0; n = n || '?'; for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) | 0; return CORES[Math.abs(h) % CORES.length]; }
  function estrelas(n) { n = Math.round(n || 5); var s = ''; for (var i = 1; i <= 5; i++) s += '<i class="' + (i <= n ? 'on' : '') + '">★</i>'; return '<span class="gs-est" aria-label="' + n + ' de 5 estrelas">' + s + '</span>'; }
  function quando(d) {
    if (!d) return ''; if (typeof d === 'string' && /^há /.test(d)) return d;
    var t = d.toDate ? d.toDate() : new Date(d); if (isNaN(t)) return '';
    var dias = Math.floor((Date.now() - t) / 864e5);
    if (dias < 1) return 'hoje'; if (dias < 2) return 'ontem'; if (dias < 7) return 'há ' + dias + ' dias';
    var sem = Math.floor(dias / 7); if (dias < 30) return 'há ' + sem + (sem > 1 ? ' semanas' : ' semana');
    var m = Math.floor(dias / 30); if (m < 12) return 'há ' + m + (m > 1 ? ' meses' : ' mês');
    var a = Math.floor(dias / 365); return 'há ' + a + (a > 1 ? ' anos' : ' ano');
  }
  var G = '<svg class="gs-g" viewBox="0 0 48 48" aria-label="Google"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>';
  function card(r, comG) {
    var nome = r.autor || r.nome || 'Cliente';
    var av = r.foto ? '<img class="gs-av" src="' + r.foto + '" alt="">' : '<span class="gs-av" style="background:' + cor(nome) + '">' + nome.charAt(0).toUpperCase() + '</span>';
    return '<div class="gs-top">' + av + '<div class="gs-quem"><b></b><small>' + (comG ? 'Avaliação no Google' : 'Cliente verificado') + '</small></div>' + (comG ? G : '') + '</div>' +
      '<div class="gs-linha">' + estrelas(r.nota || r.estrelas) + '<span class="gs-q">' + quando(r.quando || r.data) + '</span></div>' +
      (r.texto ? '<p class="gs-txt"></p>' : '');
  }
  function resumo(nota, total, comG) {
    return '<div class="gs-res"><b class="gs-n">' + Number(nota || 5).toFixed(1).replace('.', ',') + '</b><div>' + estrelas(nota) +
      '<small>' + total + (total === 1 ? ' avaliação' : ' avaliações') + (comG ? ' no Google' : '') + '</small></div>' + (comG ? G : '') + '</div>';
  }
  window.GSTYLE = { card: card, resumo: resumo, G: G };
})();
