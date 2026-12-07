import { Buffer } from "node:buffer";
import type { Env } from "./env";
import { responder, type Entrada } from "./agente";
import { rotaDev } from "./dev";
import { transcrever } from "./transcrever";
import { mesmoNumero } from "./dates";
import {
  assinaturaValida,
  baixarMidia,
  enviarTexto,
  extrairMensagens,
  marcarLidaDigitando,
  type WaMensagem,
} from "./whatsapp";

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);

    // 1) Verificação do webhook (a Meta chama isso uma vez quando você configura)
    if (req.method === "GET" && url.pathname === "/webhook") {
      const ok =
        url.searchParams.get("hub.mode") === "subscribe" &&
        url.searchParams.get("hub.verify_token") === env.WHATSAPP_VERIFY_TOKEN;
      return ok ? new Response(url.searchParams.get("hub.challenge")) : new Response("forbidden", { status: 403 });
    }

    // 2) Mensagens chegando
    if (req.method === "POST" && url.pathname === "/webhook") {
      const corpo = await req.text();
      if (!(await assinaturaValida(env, corpo, req.headers.get("x-hub-signature-256")))) {
        return new Response("assinatura inválida", { status: 401 });
      }
      const payload = JSON.parse(corpo);
      // Status de entrega (enviado/entregue/falhou): registra falhas para diagnóstico
      for (const entry of payload?.entry ?? []) {
        for (const change of entry?.changes ?? []) {
          for (const st of change?.value?.statuses ?? []) {
            if (st.status === "failed") console.error("Entrega falhou:", JSON.stringify(st.errors));
            else console.log(`Status da mensagem: ${st.status}`);
          }
        }
      }
      const mensagens = extrairMensagens(payload, env.WHATSAPP_PHONE_NUMBER_ID);
      // Responde 200 na hora (senão a Meta reenvia) e processa em segundo plano
      ctx.waitUntil(Promise.all(mensagens.map((m) => processar(env, m))));
      return new Response("ok");
    }

    if (url.pathname.startsWith("/dev/")) return rotaDev(req, env, url);

    // Política de privacidade: a Meta exige uma URL pública para publicar o app
    if (url.pathname === "/privacidade") {
      return new Response(PRIVACIDADE, { headers: { "content-type": "text/html; charset=utf-8" } });
    }

    return new Response("Bot de gastos no ar 💸");
  },
} satisfies ExportedHandler<Env>;

async function processar(env: Env, m: WaMensagem) {
  // Só responde ao dono. Qualquer outra pessoa é ignorada em silêncio.
  if (!mesmoNumero(m.from, env.OWNER_NUMBER)) {
    console.warn(`Mensagem ignorada de ${m.from}`);
    return;
  }
  // Ignora reenvios do mesmo webhook
  const nova = await env.DB.prepare("INSERT OR IGNORE INTO mensagens_processadas (wa_id) VALUES (?)").bind(m.id).run();
  if (!nova.meta.changes) return;

  await marcarLidaDigitando(env, m.id);

  // Responde sempre para o número cadastrado (com o 9): o WhatsApp entrega o "from" de
  // celulares brasileiros sem o 9, e a Meta recusa enviar para esse formato.
  const para = env.OWNER_NUMBER.replace(/\D/g, "");

  try {
    const entrada = await montarEntrada(env, m);
    if (!entrada) {
      await enviarTexto(env, para, "Por enquanto eu só entendo texto, áudio e foto 😅 Manda de um desses jeitos!");
      return;
    }
    await enviarTexto(env, para, await responder(env, entrada));
  } catch (e) {
    console.error("Erro processando mensagem", e);
    await enviarTexto(env, para, "Ih, deu um tilt aqui do meu lado 🤕 Tenta de novo daqui a pouquinho?");
  }
}

async function montarEntrada(env: Env, m: WaMensagem): Promise<Entrada | null> {
  if (m.type === "text" && m.text) return { texto: m.text.body };

  if (m.type === "audio" && m.audio) {
    const { bytes } = await baixarMidia(env, m.audio.id);
    const texto = await transcrever(env, bytes);
    if (!texto) return { texto: "[áudio] (não deu pra entender nada no áudio)" };
    return { texto: `[áudio] ${texto}` };
  }

  if (m.type === "image" && m.image) {
    const { bytes, mime } = await baixarMidia(env, m.image.id);
    return {
      texto: m.image.caption ?? "",
      imagem: { base64: Buffer.from(bytes).toString("base64"), mime },
    };
  }

  return null;
}

const PRIVACIDADE = `<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Política de privacidade · Bot de gastos</title>
<body style="font-family:system-ui;max-width:640px;margin:40px auto;padding:0 16px;line-height:1.6">
<h1>Política de privacidade</h1>
<p>Este é um bot de controle de gastos de <strong>uso pessoal</strong>, que atende a uma única pessoa (o dono).</p>
<ul>
<li><strong>Dados coletados:</strong> apenas as mensagens (texto, áudio e fotos) enviadas pelo próprio dono, para registrar e consultar gastos.</li>
<li><strong>Mensagens de outros números</strong> são ignoradas e não são armazenadas.</li>
<li><strong>Processamento:</strong> as mensagens são interpretadas por IA (Anthropic Claude) e áudios são transcritos (Cloudflare Workers AI). Os gastos ficam num banco de dados privado na Cloudflare.</li>
<li><strong>Compartilhamento:</strong> nenhum dado é vendido nem compartilhado com terceiros além dos provedores acima, usados só para o funcionamento do bot.</li>
<li><strong>Exclusão:</strong> o dono pode apagar qualquer registro a qualquer momento pelo próprio bot ou apagando o banco de dados.</li>
</ul>
</body></html>`;
