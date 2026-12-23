/* =====================================================================
   AEGO · v81 · Equipe: quantos clientes cada barbeiro agendou e quanto faturou
   (não é salário nem comissão: só o que cada um atendeu no período).
   - Agendados: tudo que não foi cancelado. Atendidos: status "atendido".
   - Faturou: soma do preço dos atendidos. Ticket médio = faturou / atendidos.
   - Agendamento sem barbeiro (loja de 1 barbeiro ou antigo) conta para o único barbeiro;
     com 2+ barbeiros aparece em "Sem barbeiro".
   ===================================================================== */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var P = window.PAINEL;
  if (!P || !window.DB || !window.JC || !$('v-equipe')) return;
  var esc = P.esc, st = P.st, U = window.BTUtil || (window.JC && JC.U) || null;
  var per = 'mes';

  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function hojeISO() { return iso(new Date()); }
  function desde() {
    var d = new Date();
    if (per === 'hoje') return iso(d);
    if (per === '7') { d.setDate(d.getDate() - 6); return iso(d); }
    if (per === '90') { d.setDate(d.getDate() - 89); return iso(d); }
    return iso(new Date(d.getFullYear(), d.getMonth(), 1));
  }
  function brl(v) { return 'R$ ' + (Math.round(v * 100) / 100).toLocaleString('pt-BR', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function rotulo() { return { hoje: 'hoje', 7: 'nos últimos 7 dias', mes: 'neste mês', 90: 'nos últimos 90 dias' }[per]; }

  function calcular(ags, cfg) {
    var eq = JC.equipeDe(cfg), por = {}, um = eq.length === 1 ? eq[0] : null, de = desde(), ate = hojeISO();
    eq.forEach(function (b) { por[b.id] = { b: b, ag: 0, at: 0, fat: 0, futuros: 0 }; });
    ags.forEach(function (a) {
      if (a.status === 'cancelado') return;
      var futuro = a.data > ate;
      if (!futuro && (a.data < de || a.data > ate)) return;
      var id = a.barbeiroId && por[a.barbeiroId] ? a.barbeiroId : (um ? um.id : '_sem');
      if (!por[id]) por[id] = { b: { id: '_sem', nome: a.barbeiroNome || 'Sem barbeiro' }, ag: 0, at: 0, fat: 0, futuros: 0, sem: true };
      var r = por[id];
      if (futuro) { r.futuros++; return; }
      r.ag++;
      if (a.status === 'atendido') { r.at++; r.fat += Number(a.preco) || 0; }
    });
    var lista = Object.keys(por).map(function (k) { return por[k]; })
      .filter(function (r) { return !r.sem || r.ag || r.futuros; })
      .sort(function (x, y) { return (x.sem - y.sem) || (y.fat - x.fat) || (y.ag - x.ag); });
    return lista;
  }

  function foto(b) {
    if (b.foto) return '<img src="' + esc(b.foto) + '" alt="" loading="lazy">';
    return '<span>' + esc(JC.iniciais ? JC.iniciais(b.nome) : String(b.nome || '?').charAt(0)) + '</span>';
  }

  function render(animar) {
    $('eqsLista').innerHTML = '<p class="note">Carregando…</p>';
    Promise.all([DB.agendamentos(), DB.config()]).then(function (r) {
      var lista = calcular(r[0] || [], r[1]);
      var tot = lista.reduce(function (s, x) { s.ag += x.ag; s.at += x.at; s.fat += x.fat; return s; }, { ag: 0, at: 0, fat: 0 });
      var max = Math.max.apply(null, lista.map(function (x) { return x.fat; }).concat([1]));
      $('eqsTot').innerHTML =
        '<div class="lg eqs-k"><span class="eyebrow">Clientes agendados</span><b class="num">' + tot.ag + '</b></div>' +
        '<div class="lg eqs-k"><span class="eyebrow">Atendidos</span><b class="num">' + tot.at + '</b></div>' +
        '<div class="lg eqs-k"><span class="eyebrow">Faturou a equipe</span><b class="num">' + brl(tot.fat) + '</b></div>';
      if (!lista.length) {
        $('eqsLista').innerHTML = '<div class="empty">Cadastre os barbeiros em Personalização para ver o resultado de cada um.</div>';
        $('eqsNota').textContent = ''; return;
      }
      $('eqsLista').innerHTML = lista.map(function (x, i) {
        var tk = x.at ? brl(x.fat / x.at) : '—', pc = tot.fat ? Math.round(x.fat / tot.fat * 100) : 0;
        return '<article class="lg eqs-c' + (x.sem ? ' is-sem' : '') + '" style="--k:' + i + '">' +
          '<div class="eqs-h"><div class="eqs-f">' + foto(x.b) + '</div><div class="eqs-n"><b>' + esc(x.b.nome) + '</b><small>' +
          (x.sem ? 'Agendamentos sem barbeiro escolhido' : (i === 0 && x.fat > 0 && lista.length > 1 ? 'Quem mais faturou ' + rotulo() : (x.b.funcao || 'Barbeiro'))) + '</small></div>' +
          '<div class="eqs-v"><b class="num">' + brl(x.fat) + '</b><small>' + pc + '% do total</small></div></div>' +
          '<div class="eqs-bar"><i style="width:' + Math.round(x.fat / max * 100) + '%"></i></div>' +
          '<dl class="eqs-d"><div><dt>Agendados</dt><dd class="num">' + x.ag + '</dd></div><div><dt>Atendidos</dt><dd class="num">' + x.at + '</dd></div>' +
          '<div><dt>Ticket médio</dt><dd class="num">' + tk + '</dd></div><div><dt>Próximos</dt><dd class="num">' + x.futuros + '</dd></div></dl></article>';
      }).join('');
      $('eqsNota').textContent = 'Faturamento = serviços marcados como atendidos ' + rotulo() + '. Não inclui produtos nem comissão.';
      if (animar && !P.reduz()) document.querySelectorAll('#eqsLista .eqs-c').forEach(function (c, i) {
        c.animate([{ opacity: 0, transform: 'translate3d(0,10px,0)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: i * 50, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
      });
    }).catch(function (e) { $('eqsLista').innerHTML = '<div class="empty">Não deu para carregar agora. Tente de novo em instantes.</div>'; if (P.falhaLeitura) P.falhaLeitura(e); });
  }
  P.views.equipe = render;

  $('eqPer').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ep]'); if (!b) return;
    per = b.dataset.ep;
    this.querySelectorAll('.chip').forEach(function (c) { var on = c === b; c.classList.toggle('is-on', on); c.setAttribute('aria-checked', on); });
    render(true);
  });
})();
