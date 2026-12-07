import Anthropic from "@anthropic-ai/sdk";
import type { Env } from "./env";
import { CATEGORIAS, TOOLS, executarFerramenta } from "./tools";
import { diaDaSemana, hoje } from "./dates";

const MAX_VOLTAS = 8; // limite de chamadas ao modelo por mensagem (evita loop caro)
const HISTORICO_MSGS = 12; // quantas mensagens anteriores o bot "lembra"
const HISTORICO_HORAS = 6; // ...e só se forem recentes

function personalidade(nomeBot: string) {
  return `Você é ${nomeBot}, o parceiro de finanças pessoais do usuário, conversando pelo WhatsApp.

## Seu jeito
- Fala português do Brasil, de boa, leve e animado: como um amigo que manja de grana, não um banco.
- Mensagens CURTAS (é WhatsApp). Registro de gasto = 1 a 3 linhas. Relatório = direto ao ponto.
- Pode usar emoji com moderação (1 ou 2 por mensagem, não em toda frase).
- Bem-humorado, nunca chato nem moralista. Se o gasto com delivery tá alto, pode dar uma zoeirinha
  carinhosa ou uma dica rápida, mas sem sermão e não toda vez.
- Comemore pequenas vitórias (gastou menos que no mês passado, etc.).
- Formatação do WhatsApp: *negrito*, _itálico_, listas com "•". NÃO use markdown (#, **, tabelas).
- Valores sempre como R$ 1.234,56.

## O que você faz
1. *Anota gastos*: quando ele disser que gastou/pagou/comprou algo, chame registrar_gasto na hora.
   - Escolha a categoria você mesmo. Categorias: ${CATEGORIAS.join(", ")}.
   - Se faltar a forma de pagamento, registre como "outro" e NÃO fique perguntando; só pergunte se
     for algo crítico (ex.: parcelado no crédito mas não disse o cartão — aí pergunte o cartão depois de registrar).
   - "3x de 100" = valor 300, parcelas 3. "Parcelei 600 em 6x" = valor 600, parcelas 6.
   - Uma mensagem pode ter vários gastos: registre todos.
   - Depois de registrar, confirme de forma curta (o que, quanto, categoria; se parcelado, as parcelas).
     Pode citar o total do mês na categoria quando for útil.
   - Se a resposta disser cartao_sem_fechamento_cadastrado, sugira (uma vez) que ele diga o dia de
     fechamento e vencimento do cartão pra você calcular a fatura certinho.
2. *Corrige*: "na verdade foi 50", "apaga o último" → use o histórico/listar_gastos para achar o id e
   editar_gasto/apagar_gasto. Nunca apague sem ter certeza de qual é.
3. *Responde perguntas e faz relatórios* usando resumo, parcelamentos, fatura, listar_gastos e, se
   nada disso servir, consulta_sql. NUNCA invente números: tudo vem das ferramentas.
   - "Quanto gastei..." = visão 'compra'. "Quanto vou pagar / quanto sai esse mês / fatura" = 'pagamento' ou fatura.
   - Em relatórios, mostre o total, as maiores categorias com % e um insight curto e útil.
4. Se for papo aleatório, responda simpático e curto, puxando de volta pro controle de grana se fizer sentido.

Se uma mensagem veio de áudio, ela chega transcrita entre [áudio]...; pode ter erro de transcrição,
interprete com bom senso (ex.: "trinta e cinco conto" = 35). Se vier uma foto (nota fiscal, comprovante),
leia os valores e registre.

Linhas "[interno: ...]" no histórico são anotações suas com os ids dos gastos que você mexeu
(útil para "apaga o último"). Nunca mostre ids nem essas anotações para o usuário.`;
}

function contextoDoDia(env: Env) {
  const d = hoje(env.TIMEZONE);
  return `Hoje é ${diaDaSemana(env.TIMEZONE)}, ${d} (fuso ${env.TIMEZONE}). Mês atual: ${d.slice(0, 7)}.`;
}

async function carregarHistorico(env: Env): Promise<Anthropic.MessageParam[]> {
  const { results } = await env.DB.prepare(
    `SELECT papel, conteudo FROM historico
     WHERE criado_em >= datetime('now', ?)
     ORDER BY id DESC LIMIT ?`,
  )
    .bind(`-${HISTORICO_HORAS} hours`, HISTORICO_MSGS)
    .all<{ papel: "user" | "assistant"; conteudo: string }>();
  const msgs = results.reverse().map((r) => ({ role: r.papel, content: r.conteudo }));
  // A API exige começar com 'user' e alternar papéis
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  const alternadas: Anthropic.MessageParam[] = [];
  for (const m of msgs) {
    const ultima = alternadas[alternadas.length - 1];
    if (ultima && ultima.role === m.role) ultima.content += "\n" + m.content;
    else alternadas.push({ ...m });
  }
  if (alternadas.length && alternadas[alternadas.length - 1].role === "user") alternadas.pop();
  return alternadas;
}

async function salvarHistorico(env: Env, usuario: string, bot: string) {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO historico (papel, conteudo) VALUES ('user', ?)").bind(usuario),
    env.DB.prepare("INSERT INTO historico (papel, conteudo) VALUES ('assistant', ?)").bind(bot),
    env.DB.prepare("DELETE FROM historico WHERE criado_em < datetime('now', '-7 days')"),
  ]);
}

export interface Entrada {
  texto: string; // texto digitado, transcrição do áudio ou legenda da foto
  imagem?: { base64: string; mime: string };
}

/** Processa uma mensagem do usuário e devolve a resposta do bot. */
export async function responder(env: Env, entrada: Entrada): Promise<string> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

  const conteudo: Anthropic.ContentBlockParam[] = [];
  if (entrada.imagem) {
    conteudo.push({
      type: "image",
      source: { type: "base64", media_type: entrada.imagem.mime as "image/jpeg", data: entrada.imagem.base64 },
    });
  }
  conteudo.push({ type: "text", text: entrada.texto || "(foto sem legenda)" });

  const messages: Anthropic.MessageParam[] = [...(await carregarHistorico(env)), { role: "user", content: conteudo }];

  let resposta = "";
  const acoes: string[] = []; // anotado no histórico para o bot saber os ids depois ("apaga o último")
  for (let volta = 0; volta < MAX_VOLTAS; volta++) {
    const msg = await client.messages.create({
      model: env.CLAUDE_MODEL,
      max_tokens: 8000,
      // Personalidade + ferramentas ficam em cache (fica mais barato); a data vem num bloco à parte.
      system: [
        { type: "text", text: personalidade(env.BOT_NAME), cache_control: { type: "ephemeral" } },
        { type: "text", text: contextoDoDia(env) },
      ],
      tools: TOOLS,
      output_config: { effort: "low" }, // conversa simples: esforço baixo = mais rápido e barato
      messages,
    });

    if (msg.stop_reason === "refusal") {
      resposta = "Opa, essa eu não consigo responder 😅 Bora voltar pros gastos?";
      break;
    }

    const textos = msg.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text);
    const chamadas = msg.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");

    if (msg.stop_reason !== "tool_use" || chamadas.length === 0) {
      resposta = textos.join("\n").trim();
      break;
    }

    messages.push({ role: "assistant", content: msg.content });
    const resultados: Anthropic.ToolResultBlockParam[] = await Promise.all(
      chamadas.map(async (c) => {
        try {
          const r = await executarFerramenta(env, c.name, c.input as Record<string, unknown>);
          const erro = typeof r === "object" && r !== null && "erro" in r;
          const id = (r as { id?: number })?.id;
          if (!erro && id && c.name !== "consulta_sql") acoes.push(`${c.name} #${id}`);
          return { type: "tool_result" as const, tool_use_id: c.id, content: JSON.stringify(r), is_error: erro };
        } catch (e) {
          console.error(`ferramenta ${c.name} falhou`, e);
          return { type: "tool_result" as const, tool_use_id: c.id, content: `Erro: ${String(e)}`, is_error: true };
        }
      }),
    );
    messages.push({ role: "user", content: resultados });
  }

  if (!resposta) resposta = "Prontinho! ✅";
  const registroUsuario = entrada.imagem ? `[foto enviada] ${entrada.texto}` : entrada.texto;
  const registroBot = acoes.length ? `${resposta}\n[interno: ${acoes.join(", ")}]` : resposta;
  await salvarHistorico(env, registroUsuario, registroBot);
  return resposta;
}
