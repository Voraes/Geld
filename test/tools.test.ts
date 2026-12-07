// Testa as ferramentas contra um D1 local de verdade (sem chamar Claude nem WhatsApp).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getPlatformProxy } from "wrangler";
import { executarFerramenta } from "../src/tools";
import { hoje, somaMeses } from "../src/dates";
import type { Env } from "../src/env";

let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
let env: Env;
const dir = mkdtempSync(join(tmpdir(), "gastos-test-"));
const run = (nome: string, input: Record<string, unknown> = {}) => executarFerramenta(env, nome, input) as Promise<any>;

beforeAll(async () => {
  proxy = await getPlatformProxy<Env>({
    configPath: new URL("./wrangler.test.jsonc", import.meta.url).pathname,
    persist: { path: dir },
  });
  env = { ...proxy.env, TIMEZONE: "America/Sao_Paulo" } as Env;
  const sql = readFileSync(new URL("../migrations/0001_init.sql", import.meta.url).pathname, "utf8")
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n");
  for (const stmt of sql.split(";").map((s) => s.trim()).filter(Boolean)) {
    await env.DB.prepare(stmt).run();
  }
}, 60_000);

afterAll(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

describe("ferramentas", () => {
  const mes = hoje("America/Sao_Paulo").slice(0, 7);

  it("registra gasto à vista e soma no mês", async () => {
    const r = await run("registrar_gasto", {
      descricao: "Mercado",
      valor: 250.5,
      categoria: "Supermercado",
      forma_pagamento: "pix",
    });
    expect(r.ok).toBe(true);
    expect(r.paga_em).toBe(mes);
    expect(r.total_da_categoria_no_mes).toBe(250.5);
  });

  it("registra parcelado no crédito e aparece em parcelamentos e fatura", async () => {
    await run("salvar_cartao", { nome: "Nubank", dia_fechamento: 3, dia_vencimento: 10 });
    const r = await run("registrar_gasto", {
      descricao: "Fone",
      valor: 600,
      categoria: "Compras",
      forma_pagamento: "credito",
      cartao: "nubank",
      parcelas: 6,
      data: `${mes}-20`,
    });
    expect(r.parcelas).toBe("6x de ~R$ 100.00");
    expect(r.primeira_em).toBe(somaMeses(mes, 1));

    const p = await run("parcelamentos");
    expect(p.compras_parceladas_ativas).toHaveLength(1);
    expect(p.total_que_falta_pagar).toBe(600);

    const f = await run("fatura", { mes: somaMeses(mes, 1) });
    expect(f.total_por_cartao.Nubank).toBe(100);
  });

  it("resumo por categoria nas duas visões", async () => {
    const compra = await run("resumo", { de: `${mes}-01`, ate: `${mes}-31`, agrupar_por: "categoria", visao: "compra" });
    expect(compra.total).toBe(850.5);
    const pag = await run("resumo", { de: `${mes}-01`, ate: `${mes}-31`, agrupar_por: "categoria", visao: "pagamento" });
    expect(pag.total).toBe(250.5); // o fone só começa a pesar mês que vem
  });

  it("edita e apaga", async () => {
    const lista = await run("listar_gastos", { busca: "mercado" });
    const id = lista.gastos[0].id;
    const e = await run("editar_gasto", { id, valor: 200 });
    expect(e.valor_total).toBe(200);
    expect((await run("apagar_gasto", { id })).ok).toBe(true);
    expect((await run("listar_gastos", { busca: "mercado" })).quantidade).toBe(0);
  });

  it("consulta_sql só lê", async () => {
    expect((await run("consulta_sql", { sql: "SELECT COUNT(*) AS n FROM gastos" })).linhas[0].n).toBe(1);
    expect((await run("consulta_sql", { sql: "DELETE FROM gastos" })).erro).toBeDefined();
  });
});
