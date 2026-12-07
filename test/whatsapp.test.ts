import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { assinaturaValida, extrairMensagens } from "../src/whatsapp";
import type { Env } from "../src/env";

const env = { WHATSAPP_APP_SECRET: "segredo" } as Env;

describe("webhook", () => {
  const corpo = JSON.stringify({
    entry: [{ changes: [{ value: { messages: [{ id: "wamid.1", from: "5511999998888", type: "text", text: { body: "oi" } }] } }] }],
  });

  it("valida a assinatura da Meta", async () => {
    const sig = "sha256=" + createHmac("sha256", "segredo").update(corpo).digest("hex");
    expect(await assinaturaValida(env, corpo, sig)).toBe(true);
    expect(await assinaturaValida(env, corpo + " ", sig)).toBe(false);
    expect(await assinaturaValida(env, corpo, null)).toBe(false);
  });

  it("extrai mensagens do payload", () => {
    expect(extrairMensagens(JSON.parse(corpo))).toHaveLength(1);
    expect(extrairMensagens({ entry: [{ changes: [{ value: { statuses: [{}] } }] }] })).toHaveLength(0);
  });
});
