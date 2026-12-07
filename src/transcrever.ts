import { Buffer } from "node:buffer";
import type { Env } from "./env";

/** Transcreve áudio com Whisper no Workers AI (dentro da cota grátis da Cloudflare). */
export async function transcrever(env: Env, audio: ArrayBuffer): Promise<string> {
  const resultado = (await env.AI.run("@cf/openai/whisper-large-v3-turbo" as any, {
    audio: Buffer.from(audio).toString("base64"),
    language: "pt",
    vad_filter: true,
  } as any)) as { text?: string };
  return (resultado.text ?? "").trim();
}
