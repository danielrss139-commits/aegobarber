/* =====================================================================
   Camada de dados das BARBEARIAS CADASTRADAS (loja.config.js -> api: true)
   ---------------------------------------------------------------------
   Mesma API do db-demo.js / db-firebase.js (window.DB, funções com Promise),
   mas tudo vai para o servidor (/api, Cloudflare Pages Functions + D1).
   - Login no servidor (senha com hash), sessão em cookie httpOnly: este arquivo nunca vê token nem senha guardada.
   - A loja de cada chamada do painel vem da SESSÃO no servidor; o slug enviado só confere se é o painel certo.
   - aoMudar: consulta leve a cada 15 s (só com a aba visível) e avisa quando algo mudou.
   Nas páginas de demonstração (demo: true) este arquivo não faz nada.
   ===================================================================== */
(function (root) {
  'use strict';
  if (!(root.JC && root.JC.loja && root.JC.loja.api)) return;
  var SLUG = root.JC.loja.slug;

  /* ---------- utilidades (iguais às do db-firebase.js) ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function hoje() { return iso(new Date()); }
  function parseISO(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDias(s, n) { var d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); }
  function hhmm(min) { return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }
  function horaCurta(min) { var h = Math.floor(min / 60), m = min % 60; return h + 'h' + (m ? pad(m) : ''); }
  function toMin(s) { var p = String(s).split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
  var DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  var DIAS3 = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  var MESES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function brl(v) { return 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function brlCurto(v) { var n = Number(v || 0); return n % 1 ? brl(n) : 'R$ ' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function soDigitos(s) { return String(s || '').replace(/\D/g, ''); }
  function sobrepoe(a1, a2, b1, b2) { return a1 < b2 && b1 < a2; }
  function blocos(inicio, fim) { var out = []; for (var m = Math.floor(inicio / 15) * 15; m < fim; m += 15) out.push(m); return out; }
  function slotId(data, minuto) { return data + '_' + minuto; }
  function horariosLivres(data, duracao, cfg, faixas, agoraMin) {
    if (!cfg) return [];
    var exp = cfg.horarios[parseISO(data).getDay()];
    if (!exp || (cfg.folgas || []).indexOf(data) >= 0) return [];
    var passo = cfg.intervalo || 30, out = [];
    for (var t = exp[0]; t + duracao <= exp[1]; t += passo) {
      var fim = t + duracao;
      if (cfg.almoco && sobrepoe(t, fim, cfg.almoco[0], cfg.almoco[1])) continue;
      if (agoraMin != null && t <= agoraMin) continue;
      if (faixas.every(function (f) { return !sobrepoe(t, fim, f[0], f[1]); })) out.push(t);
    }
    return out;
  }
  function diaFechado(data, cfg) { return !cfg || !cfg.horarios[parseISO(data).getDay()] || (cfg.folgas || []).indexOf(data) >= 0; }

  /* ---------- rede ---------- */
  function erro(code, msg) { var e = new Error(msg || code); e.code = code; return e; }
  function pedir(metodo, caminho, corpo) {
    var op = { method: metodo, credentials: 'same-origin', headers: { 'X-Loja': SLUG, 'Accept': 'application/json' } };
    if (corpo !== undefined) { op.headers['Content-Type'] = 'application/json'; op.body = JSON.stringify(corpo); }
    return fetch(caminho, op).then(function (r) {
      return r.json().catch(function () { return { ok: false, erro: 'rede' }; }).then(function (j) {
        if (!j || !j.ok) {
          var c = (j && j.erro) || 'rede';
          if (c === 'pausada') avisarPausa();
          throw erro(c, (j && j.msg) || c);
        }
        return j;
      });
    }, function (e) { throw erro('rede', e && e.message); });
  }
  function pub(fn, q) { return pedir('GET', '/api/l/' + encodeURIComponent(SLUG) + '/' + fn + (q || '')).then(function (j) { return j.r; }); }
  function painel(fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    return pedir('POST', '/api/painel/' + fn, { args: args }).then(function (j) { emitir(); return j.r; }, function (e) {
      if (e.code === 'permission-denied') { sessao = null; avisarAuth(); }
      throw e;
    });
  }
  function leitura(fn) {   // leitura do painel: não dispara aoMudar
    var args = Array.prototype.slice.call(arguments, 1);
    return pedir('POST', '/api/painel/' + fn, { args: args }).then(function (j) { return j.r; });
  }
  function avisarPausa() { try { root.dispatchEvent(new CustomEvent('aego:pausada')); } catch (e) {} }

  /* ---------- avisos (aoMudar / aoMudarAuth) ---------- */
  var ouvintes = [], ouvintesAuth = [], emitT, versao = null, sessao = null, timer = null;
  function emitir() { clearTimeout(emitT); emitT = setTimeout(function () { ouvintes.forEach(function (f) { try { f(); } catch (e) { console.error(e); } }); }, 80); }
  function avisarAuth() { ouvintesAuth.forEach(function (f) { try { f(sessao); } catch (e) { console.error(e); } }); }
  function vigiar() {
    if (timer) return;
    timer = setInterval(function () {
      if (document.hidden) return;
      pub('versao').then(function (v) {
        if (versao != null && v !== versao) emitir();
        versao = v;
      }, function () {});
    }, 15000);
  }
  function lerSessao() {
    return pedir('GET', '/api/auth/eu?area=loja&slug=' + encodeURIComponent(SLUG)).then(function (j) {
      var u = j.usuario;
      sessao = u ? { uid: u.email, email: u.email, barbeiro: !!u.barbeiro } : null;
      return sessao;
    });
  }
  // /versao devolve {v, situacao}; guarda só o número
  var pubOrig = pub;
  pub = function (fn, q) {
    if (fn !== 'versao') return pubOrig(fn, q);
    return pedir('GET', '/api/l/' + encodeURIComponent(SLUG) + '/versao').then(function (j) {
      if (j.situacao === 'pausada') avisarPausa();
      return j.v;
    });
  };

  var DB = {
    util: { iso: iso, hoje: hoje, parseISO: parseISO, addDias: addDias, hhmm: hhmm, horaCurta: horaCurta, toMin: toMin, brl: brl, brlCurto: brlCurto,
      DIAS: DIAS, DIAS3: DIAS3, MESES3: MESES3, soDigitos: soDigitos, horariosLivres: horariosLivres, diaFechado: diaFechado, uid: uid, blocos: blocos, slotId: slotId },

    iniciar: function (opts) {
      vigiar();
      var p = pub('versao').then(function (v) { versao = v; }, function () {});
      if (opts && opts.painel) {
        return p.then(function () {
          return lerSessao().then(function () { setTimeout(avisarAuth, 0); }, function (e) {
            sessao = { uid: '', email: '', barbeiro: null, erro: e.code }; setTimeout(avisarAuth, 0);
          });
        });
      }
      return p;
    },
    restaurarExemplo: function () { return Promise.reject(erro('indisponivel', 'Sem dados de exemplo em loja real.')); },
    aoMudar: function (fn) { ouvintes.push(fn); return function () { ouvintes = ouvintes.filter(function (f) { return f !== fn; }); }; },
    aoMudarAuth: function (fn) { ouvintesAuth.push(fn); return function () { ouvintesAuth = ouvintesAuth.filter(function (f) { return f !== fn; }); }; },

    entrar: function (email, senha) {
      return pedir('POST', '/api/auth/entrar', { email: String(email || '').trim(), senha: String(senha || ''), area: 'loja', slug: SLUG })
        .then(function (j) {
          sessao = { uid: j.usuario.email, email: j.usuario.email, barbeiro: true };
          setTimeout(avisarAuth, 0);
          return sessao;
        });
    },
    // sem e-mail automático: a nova senha é pedida ao suporte AEGO (o painel mostra o botão do WhatsApp)
    redefinirSenha: function () { return Promise.reject(erro('suporte', 'suporte')); },
    sair: function () {
      return pedir('POST', '/api/auth/sair', {}).catch(function () {}).then(function () { sessao = null; setTimeout(avisarAuth, 0); });
    },
    usuario: function () { return lerSessao(); },

    servicos: function () { return pub('servicos').then(function (l) { return (l || []).map(function (s) { return Object.assign({ ativo: true, ordem: 0 }, s); }).sort(function (a, b) { return a.ordem - b.ordem; }); }); },
    salvarServicos: function (lista) { return painel('salvarServicos', lista); },
    config: function () { return pub('config'); },
    salvarConfig: function (cfg) { var c = JSON.parse(JSON.stringify(cfg)); delete c.existe; return painel('salvarConfig', c); },
    primeiraConfiguracao: function () { return leitura('primeiraConfiguracao'); },
    // v80 · Sua barbearia (site): frase, álbum, endereço, WhatsApp, ano de fundação, clientes atendidos
    barbearia: function () { return leitura('barbearia'); },
    salvarBarbearia: function (c) { return leitura('salvarBarbearia', c); },
    salvarFotoAlbum: function (foto, legenda, n) { return leitura('salvarFotoAlbum', foto, legenda == null ? null : legenda, n == null ? null : n); },
    removerFotoAlbum: function (n) { return leitura('removerFotoAlbum', n); },
    ocupados: function (data) { return pub('ocupados', '?data=' + encodeURIComponent(data)); },

    agendamentos: function (data) { return leitura('agendamentos', data || null); },
    criarAgendamento: function (x) {
      x = x || {};
      if (x.origem === 'painel') return painel('criarAgendamento', x);
      var corpo = { nome: x.nome, telefone: x.telefone || x.whatsapp, servicoId: x.servicoId, servicoIds: x.servicoIds || null,
        data: x.data, inicio: x.inicio, barbeiroId: x.barbeiroId || null, hp: x.hp || '' };
      return pedir('POST', '/api/l/' + encodeURIComponent(SLUG) + '/agendar', corpo).then(function (j) { emitir(); return j.r; });
    },
    atualizarAgendamento: function (id, patch) { return painel('atualizarAgendamento', id, patch); },
    marcarAtendido: function (id) { return painel('marcarAtendido', id); },
    desfazerStatus: function (id) { return painel('desfazerStatus', id); },
    removerAgendamento: function (id) { return painel('removerAgendamento', id); },

    cortes: function (de, ate) { return leitura('cortes', de, ate); },
    saidas: function (de, ate) { return leitura('saidas', de, ate); },
    addCorte: function (x) { return painel('addCorte', x); },
    addSaida: function (x) { return painel('addSaida', x); },
    removerLancamento: function (tipo, id) { return painel('removerLancamento', tipo, id); },

    produtos: function () {
      // no painel (logado) a lista inclui os inativos; para o cliente só os ativos
      return (sessao && sessao.barbeiro ? leitura('produtos') : pub('produtos')).then(function (l) { return (l || []).slice().sort(function (a, b) { return (a.ordem || 0) - (b.ordem || 0); }); });
    },
    salvarProduto: function (x) { return painel('salvarProduto', x); },
    removerProduto: function (id) { return painel('removerProduto', id); },
    venderProduto: function (id, qtd, forma) { return painel('venderProduto', id, qtd, forma); },

    /* ---------- avaliações reais (só cliente com conta e atendido) ---------- */
    avaliacoes: function () { return pub('avaliacoes'); },
    avaliar: function (estrelas, texto) { return pedir('POST', '/api/l/' + encodeURIComponent(SLUG) + '/avaliar', { estrelas: estrelas, texto: texto || '' }).then(function (j) { return j.r; }); },
    avaliacoesPainel: function () { return leitura('avaliacoes'); },
    ocultarAvaliacao: function (id, oculta) { return painel('ocultarAvaliacao', id, !!oculta); },
    /* ---------- conta do cliente (cookie próprio, separado do login do painel) ---------- */
    cliente: {
      config: function () { return pedir('GET', '/api/cliente/config').then(function (j) { return j.r; }); },
      eu: function () { return pedir('GET', '/api/cliente/eu').then(function (j) { return j.r; }); },
      cadastrar: function (x) {
        return pedir('POST', '/api/cliente/cadastro', { nome: x.nome, email: x.email, telefone: x.telefone || '', senha: x.senha, hp: x.hp || '' }).then(function (j) { return j.r; });
      },
      entrar: function (email, senha) { return pedir('POST', '/api/cliente/login', { email: email, senha: senha }).then(function (j) { return j.r; }); },
      sair: function () { return pedir('POST', '/api/cliente/sair', {}).then(function () { return null; }, function () { return null; }); },
      agendamentos: function () { return pedir('GET', '/api/cliente/agendamentos').then(function (j) { return j.r; }); },
      cancelar: function (id) { return pedir('POST', '/api/cliente/agendamentos/' + encodeURIComponent(id) + '/cancelar', {}).then(function (j) { emitir(); return j.r; }); },
      // Entrar com Apple: só quando o servidor tem APPLE_CLIENT_ID e APPLE_REDIRECT_URI (config().apple)
      apple: function () { location.href = '/api/cliente/apple/iniciar?slug=' + encodeURIComponent(SLUG); return new Promise(function () {}); },
      // Continuar com Google: redireciona (OpenID Connect) — ou, com GOOGLE_GIS=1, recebe o id_token do botão do Google
      google: function () { location.href = '/api/cliente/google/iniciar?slug=' + encodeURIComponent(SLUG); return new Promise(function () {}); },
      googleCredencial: function (cred) { return pedir('POST', '/api/cliente/google', { credential: String(cred || '') }).then(function (j) { return j.r; }); },
      /* área do cliente */
      perfil: function (x) { return pedir('POST', '/api/cliente/perfil', { nome: x.nome, telefone: x.telefone || '', email: x.email, senhaAtual: x.senhaAtual || '' }).then(function (j) { return j.r; }); },
      senha: function (atual, nova) { return pedir('POST', '/api/cliente/senha', { atual: atual || '', nova: nova }).then(function (j) { return j.r; }); },
      foto: function (dataUrl) { return pedir('POST', '/api/cliente/foto', { foto: dataUrl || '' }).then(function (j) { return j.r; }); },
      excluir: function (senha) { return pedir('POST', '/api/cliente/excluir', { confirmar: true, senha: senha || '' }).then(function () { return null; }); }
    }
  };
  root.DB = DB;
})(window);
