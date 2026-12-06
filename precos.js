/* AEGO Barber · TABELA DE PREÇOS (único lugar para mudar preços)
   Usada pela página de planos, pelo painel do dono (receita estimada) e pelo servidor.
   valor = preço cobrado em cada período. entrada = taxa única do plano.
   porMes = quantas cobranças daquele período cabem num mês (para estimar a receita mensal). */
(function (g) {
  g.AEGO_PRECOS = {
    periodos: {
      semanal:   { nome: 'Semanal',   sufixo: '/semana',    porMes: 52 / 12 },
      quinzenal: { nome: 'Quinzenal', sufixo: '/quinzena',  porMes: 26 / 12 },
      mensal:    { nome: 'Mensal',    sufixo: '/mês',       porMes: 1 },
      anual:     { nome: 'Anual',     sufixo: '/ano',       porMes: 1 / 12, selo: '2 meses grátis', destaque: 'Mais econômico' }
    },
    ordem: ['semanal', 'quinzenal', 'mensal', 'anual'],
    planos: {
      basico:  { nome: 'Básico',  entrada: 0,   valores: { semanal: 7.49, quinzenal: 12.90, mensal: 24.90, anual: 249.00 } },
      proprio: { nome: 'Próprio', entrada: 247, valores: { semanal: 9.90, quinzenal: 18.90, mensal: 34.99, anual: 349.90 } }
    },
    whatsapp: '5571983901535'
  };
})(typeof window !== 'undefined' ? window : globalThis);
