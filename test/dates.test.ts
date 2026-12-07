import { describe, expect, it } from "vitest";
import { dividirValor, gerarParcelas, hoje, mesmoNumero, mesPrimeiraParcela, somaMeses, sqlSomenteLeitura } from "../src/dates";

describe("somaMeses", () => {
  it("vira o ano", () => {
    expect(somaMeses("2026-11", 3)).toBe("2027-02");
    expect(somaMeses("2026-12", 1)).toBe("2027-01");
    expect(somaMeses("2026-01", 0)).toBe("2026-01");
  });
});

describe("hoje", () => {
  it("usa o fuso de São Paulo", () => {
    // 02:00 UTC do dia 5 ainda é dia 4 em SP
    expect(hoje("America/Sao_Paulo", new Date("2026-12-05T02:00:00Z"))).toBe("2026-12-04");
  });
});

describe("mesPrimeiraParcela", () => {
  const nubank = { dia_fechamento: 3, dia_vencimento: 10 };
  const fechaFimDoMes = { dia_fechamento: 28, dia_vencimento: 5 };

  it("pix/débito cai no mês da compra", () => {
    expect(mesPrimeiraParcela("2026-12-04", "pix", null)).toBe("2026-12");
    expect(mesPrimeiraParcela("2026-12-04", "debito", nubank)).toBe("2026-12");
  });
  it("crédito sem cartão configurado vai para o mês seguinte", () => {
    expect(mesPrimeiraParcela("2026-12-04", "credito", null)).toBe("2027-01");
  });
  it("crédito antes do fechamento: fatura do próprio mês", () => {
    expect(mesPrimeiraParcela("2026-12-02", "credito", nubank)).toBe("2026-12");
  });
  it("crédito no dia do fechamento ou depois: fatura seguinte", () => {
    expect(mesPrimeiraParcela("2026-12-03", "credito", nubank)).toBe("2027-01");
    expect(mesPrimeiraParcela("2026-11-20", "credito", nubank)).toBe("2026-12");
  });
  it("vencimento antes do fechamento no calendário empurra um mês", () => {
    expect(mesPrimeiraParcela("2026-12-10", "credito", fechaFimDoMes)).toBe("2027-01");
    expect(mesPrimeiraParcela("2026-12-29", "credito", fechaFimDoMes)).toBe("2027-02");
  });
});

describe("dividirValor / gerarParcelas", () => {
  it("fecha os centavos", () => {
    const p = dividirValor(100, 3);
    expect(p).toEqual([33.34, 33.33, 33.33]);
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 10);
  });
  it("gera meses consecutivos", () => {
    const p = gerarParcelas(600, 6, "2026-11-20", "credito", { dia_fechamento: 3, dia_vencimento: 10 });
    expect(p.map((x) => x.mes_referencia)).toEqual(["2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05"]);
    expect(p.every((x) => x.valor === 100 && x.total_parcelas === 6)).toBe(true);
  });
});

describe("sqlSomenteLeitura", () => {
  it("aceita SELECT e WITH", () => {
    expect(sqlSomenteLeitura("SELECT * FROM gastos LIMIT 5;")).toBe(true);
    expect(sqlSomenteLeitura("with x as (select 1) select * from x")).toBe(true);
  });
  it("recusa escrita e múltiplas instruções", () => {
    expect(sqlSomenteLeitura("DELETE FROM gastos")).toBe(false);
    expect(sqlSomenteLeitura("SELECT 1; DROP TABLE gastos")).toBe(false);
    expect(sqlSomenteLeitura("WITH x AS (DELETE FROM gastos RETURNING *) SELECT * FROM x")).toBe(false);
  });
});

describe("mesmoNumero", () => {
  it("ignora o nono dígito e formatação", () => {
    expect(mesmoNumero("551199998888", "5511999998888")).toBe(true);
    expect(mesmoNumero("+55 (11) 99999-8888", "5511999998888")).toBe(true);
    expect(mesmoNumero("5511999998888", "5521999998888")).toBe(false);
  });
});
