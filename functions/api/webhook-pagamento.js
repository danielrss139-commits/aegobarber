/* AEGO Barber · webhook de pagamento (ESBOÇO — Asaas ainda NÃO integrado)
   Quando ligar o Asaas:
   1. No painel do Asaas, crie o webhook apontando para https://aegobarber.pages.dev/api/webhook-pagamento
      e defina um "token de autenticação".
   2. Guarde esse token como segredo no Cloudflare:  wrangler pages secret put ASAAS_WEBHOOK_TOKEN --project-name aegobarber
   3. Ligue cada cobrança à loja (ex.: externalReference = id da loja) e aqui:
        PAYMENT_CONFIRMED / PAYMENT_RECEIVED -> UPDATE lojas SET situacao='ativa'
        PAYMENT_OVERDUE (após a tolerância)  -> UPDATE lojas SET situacao='pausada'
   Enquanto isso, o Daniel ativa/pausa as lojas à mão no painel do dono (/dono/). */
export async function onRequestPost({ request, env }) {
  const h = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  const token = env.ASAAS_WEBHOOK_TOKEN;
  if (!token || request.headers.get('asaas-access-token') !== token) {
    return new Response(JSON.stringify({ ok: false, erro: 'nao-configurado' }), { status: 401, headers: h });
  }
  // TODO: tratar o evento (ver comentário acima). Por enquanto só confirma o recebimento.
  return new Response(JSON.stringify({ ok: true, recebido: true }), { headers: h });
}
