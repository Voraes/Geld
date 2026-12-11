<div align="center">

<img src="assets/geld.svg" width="160" alt="Geld">

# Geld

Bot de WhatsApp que eu uso pra controlar meus gastos.

![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-F38020?style=flat-square&logo=cloudflareworkers&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![WhatsApp Cloud API](https://img.shields.io/badge/WhatsApp_Cloud_API-25D366?style=flat-square&logo=whatsapp&logoColor=white)

</div>

Já tentei planilha e uns três apps de finanças diferentes, nunca durou mais de um mês. Como eu
passo o dia no zap mesmo, resolvi fazer um bot pra isso. Mando texto, áudio ou foto da nota e
ele registra. Dá pra perguntar quanto gastei no mês, o que ainda tá parcelado, quanto vem na
fatura, essas coisas.

Uns exemplos do que eu mando pra ele:

```
gastei 45 no ifood
comprei um fone de 600 em 6x no nubank
quanto gastei de mercado esse mês?
o que tenho parcelado ainda?
quanto vem na fatura de janeiro?
na vdd o ifood foi 52
apaga o ultimo
```

Áudio ele transcreve antes, e foto de cupom ele lê o valor. Só responde pro meu número, o resto
ele ignora.

## Como funciona

```
WhatsApp ──► Meta Cloud API ──► Cloudflare Worker ──► Claude
                                    │   │
                                    │   └──► Workers AI / Whisper (áudio)
                                    └──────► D1 (SQLite)
```

A Meta manda a mensagem pro webhook do Worker. Ele valida a assinatura (`X-Hub-Signature-256`),
responde 200 na hora e segue processando com `ctx.waitUntil`. O modelo recebe a mensagem, um
pouco do histórico e um conjunto de tools (`registrar_gasto`, `resumo`, `fatura`,
`parcelamentos`, `consulta_sql` etc.), e o Worker executa no D1 o que ele pedir.

Coisas que deram mais trabalho:

- **Parcelas**: compra parcelada vira uma linha por parcela, cada uma no mês em que cai a fatura.
  Comprou depois do fechamento, vai pra fatura seguinte. Centavo que sobra da divisão fica na
  primeira.
- **"Quanto gastei" vs "quanto vou pagar"**: o primeiro olha a data da compra, o segundo o mês da
  parcela. Parece besteira mas muda muito o número.
- **consulta_sql**: pra pergunta que não encaixa em nenhuma tool. Só aceita um `SELECT`, qualquer
  coisa que escreva no banco é barrada.
- **Webhook duplicado**: a Meta às vezes reenvia a mesma mensagem, então guardo o id e descarto
  repetida.
- **Nono dígito**: o `from` de celular brasileiro chega sem o 9, mas a Meta só aceita enviar pro
  número com o 9. Por isso a resposta vai sempre pro `OWNER_NUMBER`.

## Custo

Praticamente de graça. Workers, D1 e Whisper ficam dentro do plano free da Cloudflare, e a Meta
dá 1.000 respostas grátis por mês. O único custo é a API da Anthropic: com o Haiku, usando
bastante (umas 30 mensagens por dia), fica em torno de US$ 1 por mês.

## Pra rodar o seu

Vai precisar de Node 20+, conta na Cloudflare, chave da API da Anthropic e conta de dev na Meta.

**Cloudflare**

```bash
npm install
npx wrangler login
npx wrangler d1 create gastos
```

Coloca o `database_id` que sair no [`wrangler.jsonc`](wrangler.jsonc) e depois:

```bash
npm run db:remote
npm run deploy
```

**Anthropic**

Gera uma chave em [console.anthropic.com](https://console.anthropic.com) e salva:

```bash
npx wrangler secret put ANTHROPIC_API_KEY
```

**WhatsApp**

Cria um app Business em [developers.facebook.com](https://developers.facebook.com) e adiciona o
produto WhatsApp. Algumas coisas que me fizeram perder tempo:

- O número de teste que a Meta te dá é americano e não consegue mandar mensagem pra número do
  Brasil (erro `130497`). Usei um chip pré-pago, que só precisa receber o SMS uma vez. Ele não
  pode estar em uso no WhatsApp normal.
- Sem forma de pagamento cadastrada a conta fica travada (erro `131031`), mesmo sem você gastar
  nada.
- O token que aparece na tela expira em 24h. Pra ter um permanente, cria um usuário do sistema em
  [business.facebook.com](https://business.facebook.com), dá acesso ao app e à conta do WhatsApp e
  gera o token com `whatsapp_business_messaging` e `whatsapp_business_management`.

Aí salva os segredos:

```bash
npx wrangler secret put WHATSAPP_TOKEN
npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID
npx wrangler secret put WHATSAPP_APP_SECRET
npx wrangler secret put WHATSAPP_VERIFY_TOKEN
npx wrangler secret put OWNER_NUMBER
```

`WHATSAPP_PHONE_NUMBER_ID` é o id do número no painel, não o telefone. `WHATSAPP_VERIFY_TOKEN`
você inventa. `OWNER_NUMBER` é o teu celular com 55 e DDD.

**Webhook**

Em *WhatsApp → Configuração*, aponta o webhook pra `https://<sua-url>/webhook` com o mesmo verify
token e assina o campo `messages`. Também tem que ligar o **Assinar webhooks** da conta na tela de
configuração de produção, senão a Meta não repassa nada (isso aqui me custou um bom tempo).

Depois é bom falar pro bot como são teus cartões, tipo "meu nubank fecha dia 3 e vence dia 10",
senão ele chuta que a primeira parcela cai no mês seguinte.

## Desenvolvimento

```bash
npm test
npm run typecheck
```

Os testes das tools rodam contra um D1 local de verdade. Pra rodar o Worker local, copia o
`.dev.vars.example` pra `.dev.vars`, preenche e roda `npm run db:local` e `npm run dev`.

Se configurar o segredo `DEV_TOKEN`, ficam liberadas umas rotas de manutenção em
[`src/dev.ts`](src/dev.ts). A que eu mais uso é a de conversar com o bot sem passar pelo WhatsApp:

```bash
curl -X POST https://<sua-url>/dev/chat \
  -H "Authorization: Bearer $DEV_TOKEN" \
  --data "gastei 32 no uber hoje"
```

```
src/
  index.ts        webhook, texto / áudio / foto
  agente.ts       prompt e loop de tools
  tools.ts        as tools (registrar, resumo, parcelas, fatura, sql...)
  dates.ts        datas, fatura, divisão de parcelas
  whatsapp.ts     envio, mídia, assinatura
  transcrever.ts  whisper
  dev.ts          rotas de manutenção
migrations/       schema
test/
assets/           ícone (svg + png)
```

Nome do bot, modelo e fuso ficam no `wrangler.jsonc`. O jeito de falar tá em
[`src/agente.ts`](src/agente.ts) e as categorias em [`src/tools.ts`](src/tools.ts).

## Limitações

- Só responde, não manda mensagem por conta própria. Pra isso a Meta exige template aprovado e
  cobra à parte.
- Áudio de vários minutos pode estourar o tempo limite.
- Lembra só das últimas 12 mensagens (até 6h atrás). Dá pra corrigir o último gasto, mas não
  espera que ele lembre de conversa de ontem.
