<div align="center">

<img src="assets/geld.png" width="160" alt="Geld">

# Geld

**Controle de gastos pelo WhatsApp, conversando.**

Manda um "gastei 45 no ifood" (ou um áudio, ou a foto da nota) e o Geld anota, organiza
por categoria, acompanha as parcelas do cartão e te responde quando você quer saber pra onde foi o dinheiro.

![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-F38020?style=flat-square&logo=cloudflareworkers&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![WhatsApp Cloud API](https://img.shields.io/badge/WhatsApp_Cloud_API-25D366?style=flat-square&logo=whatsapp&logoColor=white)
![Custo](https://img.shields.io/badge/custo-~US%241%2Fm%C3%AAs-1b5c50?style=flat-square)

</div>

---

## Por que

Planilha eu nunca mantive, e app de finanças sempre virava mais uma coisa pra abrir. O WhatsApp eu
abro o dia inteiro. Então o Geld mora lá: é só mandar mensagem do jeito que eu falaria com alguém.

## O que ele faz

| Você manda | O Geld faz |
|---|---|
| `gastei 45 no ifood` | Anota R$ 45,00 em *Alimentação fora* |
| 🎤 *"paguei 120 de luz no pix e 30 de uber ontem"* | Transcreve o áudio e anota os dois gastos |
| 📷 foto do cupom do mercado | Lê o valor e registra |
| `comprei um fone de 600 em 6x no nubank` | Cria as 6 parcelas, cada uma na fatura certa |
| `quanto gastei de mercado esse mês?` | Soma e responde |
| `me dá um relatório de novembro` | Total, maiores categorias com % e um comentário |
| `o que tenho parcelado?` / `quanto vem na fatura de janeiro?` | Lista parcelas e fecha a fatura do mês |
| `na verdade o ifood foi 52` / `apaga o último` | Corrige ou remove o lançamento |

Ele entende linguagem solta ("trinta e cinco conto", "ontem", "3x de 100"), conhece o dia de
fechamento e vencimento de cada cartão e só responde ao meu número. Mensagem de qualquer outra
pessoa é ignorada.

## Como funciona

```
 WhatsApp ──► Meta Cloud API ──► Cloudflare Worker ──► Claude (entende e chama as ferramentas)
                                     │   │
                                     │   └──► Workers AI / Whisper (áudio → texto)
                                     └──────► D1 / SQLite (gastos, parcelas, cartões)
```

1. A Meta entrega a mensagem no webhook do Worker, que confere a assinatura `X-Hub-Signature-256`
   e responde `200` na hora. O processamento continua em segundo plano (`ctx.waitUntil`).
2. Áudio é baixado e transcrito pelo Whisper no Workers AI. Foto vai direto pro modelo.
3. O modelo recebe a mensagem, um pouco de histórico recente e um conjunto de ferramentas
   (`registrar_gasto`, `resumo`, `fatura`, `parcelamentos`, `consulta_sql`...). Ele decide o que
   chamar; o Worker executa no banco e devolve o resultado até sair a resposta final.
4. A resposta volta pelo WhatsApp, com a formatação do próprio WhatsApp.

Alguns detalhes:

- **Parcelas e fatura.** Uma compra parcelada vira N linhas em `parcelas`, cada uma com o mês em
  que de fato pesa no bolso. Compra feita depois do fechamento entra na fatura seguinte; os
  centavos que sobram da divisão vão na primeira parcela.
- **Relatórios de dois jeitos.** "Quanto gastei" olha a data da compra; "quanto vou pagar" olha o
  mês da parcela.
- **Números nunca inventados.** Todo valor da resposta sai de uma consulta. Pra perguntas fora do
  padrão existe `consulta_sql`, que aceita só um `SELECT` (qualquer coisa que escreva é recusada).
- **Sem duplicidade.** A Meta às vezes reenvia o mesmo webhook; o id de cada mensagem fica
  registrado e repetição é descartada.

## Custo

| Peça | Serviço | Custo |
|---|---|---|
| Servidor | Cloudflare Workers (plano grátis) | R$ 0 |
| Banco | Cloudflare D1 (grátis até 5 GB) | R$ 0 |
| Áudio | Workers AI, Whisper (cota grátis diária) | R$ 0 |
| WhatsApp | Cloud API: 1.000 respostas grátis por mês | R$ 0 |
| Modelo | Claude Haiku 5.5 | ~US$ 1/mês |

Com uso pesado (umas 30 mensagens por dia) fica em torno de **US$ 1 por mês**.

## Rodando o seu

Precisa de Node.js 20+, conta na Cloudflare, uma chave da API da Anthropic e uma conta de
desenvolvedor na Meta. Leva uns 30 a 40 minutos na primeira vez.

### 1. Cloudflare

```bash
npm install
npx wrangler login
npx wrangler d1 create gastos
```

Troque o `database_id` no [`wrangler.jsonc`](wrangler.jsonc) pelo que o último comando devolver.
Depois crie as tabelas e publique:

```bash
npm run db:remote
npm run deploy
```

Guarde a URL do Worker (`https://wpp-bot-gastos.<seu-usuario>.workers.dev`).

### 2. Anthropic

Crie uma chave em [console.anthropic.com](https://console.anthropic.com) (vale colocar um limite
mensal de gasto) e salve no Worker:

```bash
npx wrangler secret put ANTHROPIC_API_KEY
```

### 3. WhatsApp

1. Em [developers.facebook.com](https://developers.facebook.com), crie um app do tipo **Business**
   com o produto **WhatsApp**.
2. Adicione um **número brasileiro** em *WhatsApp → Configuração da API → Adicionar número*. Pode
   ser um chip pré-pago: ele só precisa receber o SMS de verificação uma vez e não pode estar em
   uso no WhatsApp normal.
   > O número de teste que a Meta oferece é americano e hoje é bloqueado para mandar mensagem a
   > números do Brasil (erro `130497`), então ele não serve.
3. Cadastre uma forma de pagamento na conta do WhatsApp. Sem isso a conta fica travada (erro
   `131031`), mesmo que você nunca chegue a pagar nada.
4. Gere um **token permanente**: em [business.facebook.com](https://business.facebook.com) →
   *Usuários do sistema*, crie um usuário admin, atribua o app e a conta do WhatsApp e gere um
   token sem validade com `whatsapp_business_messaging` e `whatsapp_business_management`.
5. Salve os segredos (cada comando pede o valor):

```bash
npx wrangler secret put WHATSAPP_TOKEN            # token permanente
npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID  # id do número (não é o telefone)
npx wrangler secret put WHATSAPP_APP_SECRET       # Configurações do app → Básico
npx wrangler secret put WHATSAPP_VERIFY_TOKEN     # uma frase qualquer, você inventa
npx wrangler secret put OWNER_NUMBER              # seu celular: 55 + DDD + número
```

### 4. Webhook

1. Em *WhatsApp → Configuração → Webhook*, use `https://<sua-url>/webhook` e o mesmo
   `WHATSAPP_VERIFY_TOKEN`. Assine o campo **messages**.
2. Na tela de configuração de produção, ligue **Assinar webhooks** na conta do número. Sem isso
   a Meta não repassa as mensagens daquela conta.
3. Manda um "oi" pro número.

Depois vale contar ao bot como são seus cartões ("meu nubank fecha dia 3 e vence dia 10"), pra
que as parcelas caiam na fatura certa.

## Desenvolvimento

```bash
npm test            # vitest, com um D1 local de verdade
npm run typecheck
```

Pra rodar local, copie `.dev.vars.example` para `.dev.vars`, preencha e rode `npm run db:local` e
`npm run dev`.

Com o segredo `DEV_TOKEN` configurado ficam liberadas algumas rotas de manutenção (ver
[`src/dev.ts`](src/dev.ts)). A mais útil é conversar com o bot sem passar pelo WhatsApp:

```bash
curl -X POST https://<sua-url>/dev/chat \
  -H "Authorization: Bearer $DEV_TOKEN" \
  --data "gastei 32 no uber hoje"
```

### Estrutura

```
src/
  index.ts        webhook, filtro do dono, texto / áudio / foto
  agente.ts       personalidade e loop de ferramentas com o modelo
  tools.ts        ferramentas: registrar, editar, resumo, parcelas, fatura, SQL
  dates.ts        datas, fechamento de fatura, divisão de parcelas
  whatsapp.ts     envio, mídia e verificação de assinatura
  transcrever.ts  áudio → texto
  dev.ts          rotas de manutenção
migrations/       esquema do banco
test/             testes
assets/           ícone (geld.py gera o geld.svg)
```

### Personalizando

- **Nome:** `BOT_NAME` no `wrangler.jsonc`.
- **Jeito de falar:** a função `personalidade` em [`src/agente.ts`](src/agente.ts).
- **Categorias:** `CATEGORIAS` em [`src/tools.ts`](src/tools.ts).
- **Modelo:** `CLAUDE_MODEL`. O Haiku dá conta; o Sonnet responde com mais capricho, mas custa
  bem mais.

## Seus dados

Tudo fica no seu D1. Pra olhar ou fazer backup:

```bash
npx wrangler d1 execute gastos --remote --command "SELECT * FROM gastos ORDER BY data DESC LIMIT 20"
npx wrangler d1 export gastos --remote --output backup.sql
```

## Limitações

- Ele só responde. Mensagem espontânea (tipo um resumo semanal automático) exige template
  aprovado pela Meta e é cobrada à parte.
- Áudios de vários minutos podem passar do tempo limite; recado normal vai tranquilo.
- A memória da conversa é curta (últimas 12 mensagens, até 6 horas), o suficiente pra entender
  correções como "na verdade foi 50".
