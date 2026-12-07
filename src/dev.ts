import type { Env } from "./env";
import { responder } from "./agente";

// Rotas de manutenção, protegidas por DEV_TOKEN:
//   POST /dev/chat                         conversa com o bot sem passar pelo WhatsApp
//   GET  /dev/health/<id>?fields=...       status de um número/conta na Graph API
//   GET  /dev/waba/<waba_id>               apps assinados na conta (POST assina este app)
//   POST /dev/register/<phone_id>          ativa um número novo (corpo = PIN de 6 dígitos)
//   POST /dev/foto/<phone_id>?app=<app_id> troca a foto do perfil (corpo = PNG ou JPEG)
export async function rotaDev(req: Request, env: Env, url: URL): Promise<Response> {
  if (!env.DEV_TOKEN || req.headers.get("authorization") !== `Bearer ${env.DEV_TOKEN}`) {
    return new Response("forbidden", { status: 403 });
  }

  const [, , rota, param = ""] = url.pathname.split("/");
  const id = param.replace(/\D/g, "");
  const graph = (path: string, init: RequestInit = {}) =>
    fetch(`https://graph.facebook.com/${env.GRAPH_API_VERSION}/${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, ...init.headers },
    });
  const json = (body: unknown) => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  let res: Response;
  switch (`${req.method} ${rota}`) {
    case "POST chat":
      return new Response((await responder(env, { texto: await req.text() })) + "\n");

    case "GET health":
      res = await graph(`${id}?fields=${encodeURIComponent(url.searchParams.get("fields") ?? "health_status")}`);
      break;

    case "GET waba":
    case "POST waba":
      res = await graph(`${id}/subscribed_apps`, { method: req.method });
      break;

    case "POST register": {
      const pin = (await req.text()).replace(/\D/g, "");
      if (pin.length !== 6) return new Response("o PIN precisa ter 6 dígitos", { status: 400 });
      res = await graph(`${id}/register`, json({ messaging_product: "whatsapp", pin }));
      break;
    }

    case "POST foto": {
      // Upload em 3 passos: abre a sessão, manda os bytes e aplica o handle no perfil
      const app = (url.searchParams.get("app") ?? "").replace(/\D/g, "");
      const tipo = req.headers.get("content-type") === "image/jpeg" ? "image/jpeg" : "image/png";
      const img = await req.arrayBuffer();
      const sessao = (await (
        await graph(`${app}/uploads?file_length=${img.byteLength}&file_type=${tipo}`, { method: "POST" })
      ).json()) as { id?: string };
      if (!sessao.id) return Response.json(sessao, { status: 502 });
      const up = (await (
        await graph(sessao.id, {
          method: "POST",
          headers: { Authorization: `OAuth ${env.WHATSAPP_TOKEN}`, file_offset: "0" },
          body: img,
        })
      ).json()) as { h?: string };
      if (!up.h) return Response.json(up, { status: 502 });
      res = await graph(`${id}/whatsapp_business_profile`, json({ messaging_product: "whatsapp", profile_picture_handle: up.h }));
      break;
    }

    default:
      return new Response("not found", { status: 404 });
  }

  return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json" } });
}
