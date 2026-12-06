# AEGO Barber

Agenda online + painel para barbearias, vendido para várias lojas.

- **Demonstração** (dados só no aparelho, sem servidor): `/demo/` — continua no ar em aegobarber.vercel.app e no Cloudflare.
- **Lojas reais** (multi-loja, servidor): Cloudflare Pages + Functions + banco D1.
  - Página do cliente: `/b/<slug>/` · Painel da loja: `/b/<slug>/painel.html`
  - Painel do dono (AEGO): `/dono/`
  - Planos: `/planos.html` (preços em **`precos.js`**, o único lugar para mudar preço)
  - Ajuda / Termos / Privacidade: `/ajuda.html`, `/termos.html`, `/privacidade.html`

## Como está organizado

| Pasta / arquivo | O que é |
|---|---|
| `demo/` | O app (HTML/CSS/JS sem build). Mesmos arquivos para a demo e para as lojas. |
| `demo/db-demo.js` | Dados da demonstração (localStorage). Ativo quando `loja.config.js` tem `demo: true`. |
| `demo/db-api.js` | Dados das lojas reais pela API. Ativo quando o servidor gera `loja.config.js` com `api: true`. |
| `demo/extras.js` | Botão "Instalar app", ajuda no WhatsApp, links legais, aviso de plano pausado, "Mudar plano" (só Básico). |
| `server/api.js` | API: login, sessões, agenda, caixa, produtos, painel do dono. |
| `server/loja-pagina.js` | Serve `/b/<slug>/...` usando os arquivos de `demo/` com o `loja.config.js` da loja. |
| `functions/` | Rotas do Cloudflare Pages (só importam `server/`). |
| `migrations/` | Tabelas do D1. |
| `scripts/build.sh` | Monta `dist/` (o que vai para o Cloudflare). |
| `scripts/seed.mjs` | Cria o login do dono e lojas de teste (senhas vão só para um arquivo fora do git). |

## Segurança

- Senhas com PBKDF2-SHA256 (100 mil iterações, sal aleatório); nunca guardadas em texto.
- Sessão em cookie `HttpOnly; Secure; SameSite=Strict`; no banco fica só o SHA-256 do token. POST de outra origem é recusado.
- Toda consulta filtra por `loja_id` **tirado da sessão** (uma loja nunca vê dados de outra).
- Limite de login: 5 senhas erradas por e-mail (ou 30 por IP) = 15 minutos bloqueado.
- Agendamento: honeypot, limite por IP (12/h), por telefone (4/dia e no máx. 3 horários futuros), validação de horário, serviço e preço no servidor; horário duplicado impossível (INSERT condicional).
- Senha forte obrigatória (10+ caracteres com maiúscula, minúscula, número e símbolo); o painel do dono gera senhas de 16.
- `_headers` + cabeçalhos nas Functions: CSP, HSTS, nosniff, frame DENY, Referrer-Policy, Permissions-Policy.
- Nenhum segredo no front. Chaves da IA ficam como segredos do Cloudflare (`GEMINI_API_KEY` ou `OPENAI_API_KEY`).

## Publicar (Cloudflare Pages)

Precisa de um token do Cloudflare com: **Account › Cloudflare Pages › Edit** e **Account › D1 › Edit**.

```sh
export CLOUDFLARE_ACCOUNT_ID=701042ba5e6fed72ad15d8144d1f2db3
export CLOUDFLARE_API_TOKEN=...            # nunca no git
npx wrangler d1 create aegobarber          # copie o database_id para wrangler.toml
npx wrangler d1 migrations apply aegobarber --remote
node scripts/seed.mjs /tmp/seed.sql ../aegobarber-v2-credenciais.txt   # só na 1ª vez
npx wrangler d1 execute aegobarber --remote --file /tmp/seed.sql
./scripts/build.sh && npx wrangler pages deploy dist --project-name aegobarber --branch main
npx wrangler pages secret put GEMINI_API_KEY --project-name aegobarber   # opcional (IA dos produtos)
```

## Cópia de segurança diária (backup)

O D1 também tem "Time Travel" (volta o banco a qualquer minuto dos últimos 30 dias:
`npx wrangler d1 time-travel restore aegobarber --timestamp=<data>`). Além disso, faça uma exportação diária:

```sh
npx wrangler d1 export aegobarber --remote --output backup-aegobarber-$(date +%F).sql
```

Rode todo dia (ex.: tarefa agendada no computador ou GitHub Actions com o token em *Secrets*)
e guarde os arquivos fora do repositório (Google Drive, por exemplo). Para restaurar num banco novo:
`npx wrangler d1 execute <banco> --remote --file backup-aegobarber-AAAA-MM-DD.sql`.

## Pagamentos

Ainda manual: o Daniel ativa/pausa lojas no `/dono/`. Loja pausada (ou teste vencido): o cliente vê
"temporariamente indisponível" e o painel mostra "Regularize seu plano". O esboço para o Asaas está em
`functions/api/webhook-pagamento.js`.

## Testes

Local: `./scripts/build.sh && npx wrangler d1 migrations apply aegobarber --local && npx wrangler pages dev dist`.
