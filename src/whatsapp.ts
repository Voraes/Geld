import type { Env } from "./env";

const graph = (env: Env, path: string) => `https://graph.facebook.com/${env.GRAPH_API_VERSION}/${path}`;

async function graphPost(env: Env, path: string, body: unknown) {
  const res = await fetch(graph(env, path), {
    method: "POST",
    headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) console.error(`WhatsApp ${path} -> ${res.status}: ${await res.text()}`);
  else if ((body as { type?: string }).type) console.log(`WhatsApp aceitou: ${await res.text()}`);
  return res.ok;
}

/** Envia texto. O WhatsApp limita a 4096 caracteres por mensagem, então quebra se precisar. */
export async function enviarTexto(env: Env, para: string, texto: string) {
  const partes: string[] = [];
  let resto = texto.trim();
  while (resto.length > 4000) {
    const corte = resto.lastIndexOf("\n", 4000) > 1000 ? resto.lastIndexOf("\n", 4000) : 4000;
    partes.push(resto.slice(0, corte));
    resto = resto.slice(corte).trim();
  }
  partes.push(resto);
  for (const body of partes) {
    await graphPost(env, `${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      messaging_product: "whatsapp",
      to: para,
      type: "text",
      text: { body, preview_url: false },
    });
  }
}

/** Marca como lida e mostra "digitando..." enquanto o bot pensa (falha aqui não importa). */
export async function marcarLidaDigitando(env: Env, messageId: string) {
  await graphPost(env, `${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    messaging_product: "whatsapp",
    status: "read",
    message_id: messageId,
    typing_indicator: { type: "text" },
  }).catch(() => {});
}

/** Baixa uma mídia (áudio/imagem) recebida. */
export async function baixarMidia(env: Env, mediaId: string): Promise<{ bytes: ArrayBuffer; mime: string }> {
  const auth = { Authorization: `Bearer ${env.WHATSAPP_TOKEN}` };
  const meta = await fetch(graph(env, mediaId), { headers: auth });
  if (!meta.ok) throw new Error(`media meta ${meta.status}`);
  const { url, mime_type } = (await meta.json()) as { url: string; mime_type: string };
  const arquivo = await fetch(url, { headers: auth });
  if (!arquivo.ok) throw new Error(`media download ${arquivo.status}`);
  return { bytes: await arquivo.arrayBuffer(), mime: mime_type };
}

/** Confere a assinatura X-Hub-Signature-256 que a Meta manda em todo webhook. */
export async function assinaturaValida(env: Env, corpo: string, assinatura: string | null): Promise<boolean> {
  if (!assinatura?.startsWith("sha256=")) return false;
  const chave = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.WHATSAPP_APP_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(corpo)));
  const esperado = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  const recebido = assinatura.slice(7);
  if (recebido.length !== esperado.length) return false;
  let diff = 0;
  for (let i = 0; i < esperado.length; i++) diff |= esperado.charCodeAt(i) ^ recebido.charCodeAt(i);
  return diff === 0;
}

// Tipos mínimos do payload do webhook
export interface WaMensagem {
  id: string;
  from: string;
  type: string;
  text?: { body: string };
  audio?: { id: string };
  image?: { id: string; caption?: string };
}

// Se phoneNumberId vier, só aceita mensagens recebidas nesse número (ignora números antigos/de teste)
export function extrairMensagens(payload: any, phoneNumberId?: string): WaMensagem[] {
  const msgs: WaMensagem[] = [];
  for (const entry of payload?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const destino = change?.value?.metadata?.phone_number_id;
      if (phoneNumberId && destino && destino !== phoneNumberId) continue;
      for (const m of change?.value?.messages ?? []) msgs.push(m);
    }
  }
  return msgs;
}
